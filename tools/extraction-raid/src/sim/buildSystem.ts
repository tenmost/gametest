// The World's building state (Dec 2026): placed pieces, their collision in the World's box grid, the hammer's target
// (the same rule on the client = ghost preview and on the host = the real placement), damage, take-down + collapse,
// doors. Pure simulation: no rendering.
import { DEFENCE, BENCH_MAKE, benchRepairCost, SALVAGE, SALVAGE_NOISE, PIECE_NAME, BENCH_RANGE, FURN, costOf, furnBox, isFurn, type FurnKind, BUILD, COMBAT_LOCK, COST, MATS, PIECES, REFUND, REPAIR, TAKE_DOWN_TIME, buildTime, repairCost, type BuildMat, type EdgeDir, type Piece, type PieceKind, type PieceWire,
  buildable, cellOf, cellX, cellZ, edgeCells, edgeLine, edgeOk, fromWire, hpOf, isEdge, levelY, pieceBoxes, pieceCentre, slotKey, supported, toWire } from './building';
import type { Box } from './mapData';
import { V3, copy, forward, segBox, v3 } from './math';
import type { World, PlayerState } from './World';
import { ITEMS, type ItemStack } from './items';
import { durabilityOf } from './armor';
import * as Inv from './inventory';
import { LOCK_PLACES, MAT_TOOL, TOOLS, TOOL_NAME, TOOL_WEAR, lockCentre, recipeKey, type ToolId } from './locks';

/** What the hammer is set to: piece index in PIECES, material 0 wood / 1 metal, extra rotation 0..3. */
export type BuildSel = [number, number, number];
export interface BuildTarget {
  ok: boolean; reason: string;
  /** the piece that would be placed (place mode) */
  piece?: Piece;
  /** the existing piece aimed at (take-down mode) */
  target?: number;
  /** a hurt piece the hammer would repair (v1.209.0) */
  repair?: number;
  /** a wreck / pallet the hammer would pull apart (v1.212.0) */
  salvage?: number;
  /** v1.219.0: a locked place's barrier the hammer would break / pry / cut open */
  lock?: number;
}
export interface SalvageSpot { id: number; kind: string; x: number; z: number; r: number; left: number }
const MAT_ITEM = (m: BuildMat) => MATS.find((x) => x.m === m)!.item;
export const matWord = (m: BuildMat) => (m === 'metal' ? 'metal sheets' : m === 'brick' ? 'bricks' : 'planks');
export const itemWord = (item: string) => (item === 'metal_sheet' ? 'metal sheets' : item === 'bricks' ? 'bricks' : item === 'scrap' ? 'scrap parts' : 'planks'); // v1.221.0: scrap was called 'planks'

export function rayHit(w: World, e: V3, f: V3, R: number) {
  const d = v3(f.x * R, f.y * R, f.z * R);
  let best = 2, box: Box | null = null;
  for (const b of w.grid.near(Math.min(e.x, e.x + d.x), Math.min(e.z, e.z + d.z), Math.max(e.x, e.x + d.x), Math.max(e.z, e.z + d.z))) {
    if (b.kind === 'foliage' || b.kind === 'tape') continue;
    if (e.x > b.min.x && e.x < b.max.x && e.y > b.min.y && e.y < b.max.y && e.z > b.min.z && e.z < b.max.z) continue; // starting inside
    const t = segBox(e, d, b.min, b.max);
    if (t >= 0 && t < best) { best = t; box = b; }
  }
  if (!box) return null;
  const P = v3(e.x + d.x * best, e.y + d.y * best, e.z + d.z * best), b = box as Box, eps = 1e-3;
  const n = v3(0, 0, 0);
  if (Math.abs(P.y - b.max.y) < eps) n.y = 1; else if (Math.abs(P.y - b.min.y) < eps) n.y = -1;
  else if (Math.abs(P.x - b.max.x) < eps) n.x = 1; else if (Math.abs(P.x - b.min.x) < eps) n.x = -1;
  else if (Math.abs(P.z - b.max.z) < eps) n.z = 1; else n.z = -1;
  return { P, n, box: b, dist: best * R };
}

export class BuildSystem {
  pieces = new Map<number, Piece>();
  private slots = new Map<string, Piece>();
  private boxesOf = new Map<number, Box[]>();
  owner = new Map<Box, number>();
  /** bumped on every change (online: the host sends the list again; renderer: rebuilds the meshes) */
  rev = 0;
  private nextId = 1;
  /** v1.212.0: things on the map the hammer can pull apart (per raid) */
  salvage: SalvageSpot[] = [];

  constructor(private w: World) {
    const m = w.map as any, add = (kind: string, x: number, z: number, r: number) => this.salvage.push({ id: this.salvage.length + 1, kind, x, z, r, left: SALVAGE[kind].uses });
    for (const v of [...(m.district?.vehicles ?? []), ...(m.garage?.vehicles ?? [])]) {
      if (v.kind === 'car' || v.kind === 'pickup') add('car', v.x, v.z, 2.4);
      else if (v.kind === 'van' || v.kind === 'lorry') add('truck', v.x, v.z, v.kind === 'lorry' ? 4.6 : 3.6);
    }
    for (const c of m.clutter?.cover ?? []) {
      if (c.kind === 'pallets') add('pallets', c.x, c.z, 1.4);
      else if (c.kind === 'crate') add('crate', c.x, c.z, 1.2);
      else if (c.kind === 'drum' || c.kind === 'drumSide') add('drum', c.x, c.z, 0.9);
    }
  }
  /** The salvage spot a hammer hit point belongs to. */
  salvageAt(x: number, z: number) {
    let best: SalvageSpot | null = null, bd = Infinity;
    for (const s of this.salvage) { const d = Math.hypot(s.x - x, s.z - z); if (d < s.r && d < bd) { bd = d; best = s; } }
    return best;
  }

  // ---------------------------------------------------------------- state
  private addPiece(p: Piece) {
    this.pieces.set(p.id, p); this.slots.set(slotKey(p), p);
    this.nextId = Math.max(this.nextId, p.id + 1);
    this.setBoxes(p);
  }
  private setBoxes(p: Piece) {
    const old = this.boxesOf.get(p.id) ?? [];
    for (const b of old) { this.w.grid.remove(b); this.owner.delete(b); }
    const bs = pieceBoxes(p);
    for (const b of bs) { this.w.grid.add(b); this.owner.set(b, p.id); }
    this.boxesOf.set(p.id, bs);
    this.navAt([...old, ...bs]);
  }
  private drop(p: Piece) {
    const old = this.boxesOf.get(p.id) ?? [];
    for (const b of old) { this.w.grid.remove(b); this.owner.delete(b); }
    this.boxesOf.delete(p.id); this.pieces.delete(p.id); this.slots.delete(slotKey(p));
    this.navAt(old);
  }
  /** v1.214.0: tell the enemies' walk grid this area changed. */
  private navAt(bs: Box[]) {
    if (!bs.length || !this.w.ai) return;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const b of bs) { x0 = Math.min(x0, b.min.x); z0 = Math.min(z0, b.min.z); x1 = Math.max(x1, b.max.x); z1 = Math.max(z1, b.max.z); }
    this.w.ai.buildChanged(x0, z0, x1, z1);
  }
  /** Online guest: replace everything with the host's list. */
  applyWire(list: PieceWire[]) {
    const keep = new Set<number>();
    for (const wv of list) {
      const p = fromWire(wv);
      if (!p) continue;
      keep.add(p.id);
      const old = this.pieces.get(p.id);
      if (old && old.k === p.k && slotKey(old) === slotKey(p) && old.r === p.r) {
        const doorChanged = old.open !== p.open;
        old.hp = p.hp; old.max = p.max; old.open = p.open; old.m = p.m; if (isFurn(old.k)) { old.items = p.items; old.own = p.own; }
        if (doorChanged) this.setBoxes(old);
      } else { if (old) this.drop(old); const clash = this.slots.get(slotKey(p)); if (clash) this.drop(clash); this.addPiece(p); }
    }
    for (const p of [...this.pieces.values()]) if (!keep.has(p.id)) this.drop(p);
    this.rev++;
  }
  wire(): PieceWire[] { return [...this.pieces.values()].map(toWire); }
  at(key: string) { return this.slots.get(key) ?? null; }
  pieceOfBox(b: Box) { const id = this.owner.get(b); return id === undefined ? null : this.pieces.get(id) ?? null; }

  // ---------------------------------------------------------------- the hammer's target
  target(p: PlayerState, sel: BuildSel): BuildTarget {
    const e = this.w.eyePos(p), f = forward(p.yaw, p.pitch);
    const spec = PIECES[sel[0]] ?? PIECES[1];
    const hit = rayHit(this.w, e, f, BUILD.reach);
    const lk = hit ? this.w.lockBox.get(hit.box) : undefined;
    if (lk && !this.w.isOpen(lk)) { const why = this.w.lockBlock(p, lk); return { ok: !why, reason: why, lock: lk.id }; }
    if (spec.k === 'remove') {
      const pc = hit ? this.pieceOfBox(hit.box) : null;
      if (!pc) return { ok: false, reason: 'Aim at something you built' };
      return { ok: true, reason: '', target: pc.id };
    }
    // aiming at something built that is hurt = repair it (works in a fight too)
    const aimed = hit ? this.pieceOfBox(hit.box) : null;
    // aiming at a wreck / pallet / crate / drum (not the ground) = pull it apart for materials
    if (hit && !aimed && hit.box.kind === 'prop') {
      const sv = this.salvageAt(hit.P.x, hit.P.z);
      if (sv) return sv.left > 0 ? { ok: true, reason: '', salvage: sv.id } : { ok: false, reason: 'Nothing useful left on it', salvage: sv.id };
    }
    if (aimed && aimed.hp < aimed.max) {
      const needT = isFurn(aimed.k) ? null : this.toolGate(p, aimed.m);
      if (needT) return { ok: false, reason: needT, repair: aimed.id };
      const item = isFurn(aimed.k) ? FURN[aimed.k].recipe[0][0] : MAT_ITEM(aimed.m), need = repairCost(aimed.k), have = this.matCount(p, item);
      if (have < need) return { ok: false, reason: `Repair needs ${need} ${itemWord(item)} (you have ${have})`, repair: aimed.id };
      return { ok: true, reason: '', repair: aimed.id };
    }
    const k = spec.k as PieceKind, m: BuildMat = (MATS[sel[1]] ?? MATS[0]).m;
    const C = BUILD.cell, H = BUILD.storey, F = BUILD.found;
    // the aimed point: where the look hits something, else 4.5 m in front of you
    const P = hit ? hit.P : v3(e.x + f.x * 4.5, e.y + f.y * 4.5, e.z + f.z * 4.5);
    const up = !!hit && hit.n.y > 0.5, side = !!hit && Math.abs(hit.n.y) < 0.5;
    const lookStep = (): [number, number] => (Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z)]);
    let cand: Piece | null = null;
    const mk = (o: Partial<Piece> & { i: number; j: number; l: number }): Piece => ({ id: 0, k, m, hp: hpOf(k, m), max: hpOf(k, m), ...o });

    if (isFurn(k)) {
      const fs = FURN[k], yaw = ((Math.round(p.yaw / (Math.PI / 2)) % 4) + 4) % 4, r = (yaw + sel[2]) & 3;
      // on top of the same kind of box = stack it
      if (aimed && aimed.k === k && up && (aimed.s ?? 0) + 1 < fs.stack) cand = mk({ i: aimed.i, j: aimed.j, l: aimed.l, q: aimed.q, s: (aimed.s ?? 0) + 1, r: aimed.r ?? r });
      else {
        const Q = up ? P : v3(P.x - f.x * 0.3, P.y, P.z - f.z * 0.3);
        const l = Math.max(0, Math.floor((Q.y - F + 0.2) / H)), [i, j] = cellOf(Q.x, Q.z);
        const q = (Q.x - cellX(i) >= C / 2 ? 1 : 0) + (Q.z - cellZ(j) >= C / 2 ? 2 : 0);
        cand = mk({ i, j, l, q, s: 0, r });
        if (fs.ground && l === 0 && !this.slots.has(`C:${i}:${j}:0`)) cand.gnd = true; // v1.219.0 defences on bare ground
      }
      cand.items = fs.slots ? Array(fs.slots).fill(null) : undefined;
    } else if (k === 'found') {
      let [i, j] = cellOf(P.x, P.z);
      if (this.slots.has(`C:${i}:${j}:0`)) { const [si, sj] = lookStep(); i += si; j += sj; }
      cand = mk({ i, j, l: 0 });
    } else if (k === 'floor' || k === 'ramp') {
      let Q = P, l: number;
      if (side) { Q = v3(P.x - f.x * 0.35, P.y, P.z - f.z * 0.35); l = Math.floor((P.y - F) / H) + (k === 'floor' ? 1 : 0); }
      else l = Math.round((P.y - F) / H);
      if (k === 'floor') l = Math.max(1, l);
      let [i, j] = cellOf(Q.x, Q.z);
      const key = (ii: number, jj: number) => (k === 'floor' ? `C:${ii}:${jj}:${l}` : `R:${ii}:${jj}:${l}`);
      if (this.slots.has(key(i, j)) || (k === 'floor' && up && this.slots.has(`C:${i}:${j}:${l}`))) { const [si, sj] = lookStep(); i += si; j += sj; }
      const yaw = ((Math.round(p.yaw / (Math.PI / 2)) % 4) + 4) % 4;
      cand = mk({ i, j, l: Math.max(0, l), ...(k === 'ramp' ? { r: (yaw + sel[2]) & 3 } : {}) });
    } else { // edge pieces + the door
      const Q = up ? P : v3(P.x - f.x * 0.15, P.y, P.z - f.z * 0.15);
      let l = Math.max(0, Math.floor((Q.y - F + 0.15) / H));
      const [ci, cj] = cellOf(Q.x, Q.z);
      const fx = (Q.x - cellX(ci)) / C, fz = (Q.z - cellZ(cj)) / C;
      // nearest of the cell's four edges
      const opts: [number, EdgeDir, number, number][] = [[fz, 'x', ci, cj], [1 - fz, 'x', ci, cj + 1], [fx, 'z', ci, cj], [1 - fx, 'z', ci + 1, cj]];
      opts.sort((a, b) => a[0] - b[0]);
      let [, d, i, j] = opts[0];
      if (k === 'door') {
        // the doorway your look passes closest to (within reach)
        let best: Piece | null = null, bd = 1.3;
        for (const pc of this.pieces.values()) if (pc.k === 'doorway') {
          const c = pieceCentre(pc), cy = levelY(pc.l) + BUILD.door.h / 2;
          const t = Math.max(0, Math.min(BUILD.reach, (c.x - e.x) * f.x + (cy - e.y) * f.y + (c.z - e.z) * f.z));
          const dd = Math.hypot(e.x + f.x * t - c.x, e.y + f.y * t - cy, e.z + f.z * t - c.z);
          if (dd < bd) { bd = dd; best = pc; }
        }
        if (!best) return { ok: false, reason: 'Aim at a doorway' };
        cand = mk({ i: best.i, j: best.j, l: best.l, d: best.d });
      } else {
        if (this.slots.has(`E:${d}:${i}:${j}:${l}`)) l += 1; // aiming at a wall: build on top of it
        cand = mk({ i, j, l, d });
      }
      void d; void i; void j;
    }
    if (!cand) return { ok: false, reason: '' };
    return this.check(p, cand);
  }

  /** Is this placement allowed for this player right now? */
  check(p: PlayerState | null, c: Piece): BuildTarget {
    const fail = (reason: string): BuildTarget => ({ ok: false, reason, piece: c });
    if (isEdge(c.k) ? !edgeOk(c.d!, c.i, c.j) : !buildable(c.i, c.j)) return fail('Only in the build area');
    if (c.l > BUILD.maxLevel || c.l < 0) return fail('Too high');
    if (p && !isFurn(c.k)) { const why = this.toolGate(p, c.m); if (why) return fail(why); } // v1.219.0
    if (isFurn(c.k) && FURN[c.k].bench && !this.benchNear(pieceCentre(c))) return fail('Build a workbench nearby first');
    if (p && isFurn(c.k) && FURN[c.k].needs && !p.perma?.includes(FURN[c.k].needs!)) return fail(`Learn the ${FURN[c.k].name.toLowerCase()} recipe in the story first`);
    const key = slotKey(c);
    if (this.slots.has(key)) return fail('Something is already there');
    if (c.k === 'floor' && this.slots.has(`R:${c.i}:${c.j}:${c.l - 1}`)) return fail('A ramp is in the way');
    if (c.k === 'ramp' && this.slots.has(`C:${c.i}:${c.j}:${c.l + 1}`)) return fail('No room above for a ramp');
    if (c.k === 'door' && this.slots.get(`E:${c.d}:${c.i}:${c.j}:${c.l}`)?.k !== 'doorway') return fail('A door goes into a doorway');
    // support: try it with the new piece in place
    const test = [...this.pieces.values(), { ...c, id: -1 }];
    if (!supported(test).has(-1)) return fail(c.k === 'found' ? 'Not here' : c.k === 'floor' ? 'Needs a wall under its edge' : 'Needs a foundation or floor under it');
    if (p) {
      const ctr = pieceCentre(c), e = this.w.eyePos(p);
      if (Math.hypot(ctr.x - e.x, ctr.y - e.y, ctr.z - e.z) > BUILD.reach + 1.5) return fail('Too far away');
    }
    // nothing in the way: no person inside, no tree / rock / car (only the ground and other pieces may touch it)
    for (const b of pieceBoxes(c)) {
      for (const o of this.w.grid.near(b.min.x, b.min.z, b.max.x, b.max.z)) {
        if (o.kind === 'floor' || o.kind === 'foliage') continue;
        if (o.kind === 'build') { // walls etc. may touch a structure piece; furniture may not stand inside a wall / other furniture
          if (!isFurn(c.k)) continue;
          const op = this.pieceOfBox(o);
          if (op && (op.k === 'found' || op.k === 'floor' || (isFurn(op.k) && op.i === c.i && op.j === c.j && op.l === c.l && op.q === c.q))) continue;
        }
        if (b.max.x > o.min.x + 0.01 && b.min.x < o.max.x - 0.01 && b.max.y > o.min.y + 0.01 && b.min.y < o.max.y - 0.01 && b.max.z > o.min.z + 0.01 && b.min.z < o.max.z - 0.01) return fail('Something is in the way');
      }
      const inside = (x: number, y: number, z: number, r: number, h: number) => x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z && y + h > b.min.y && y < b.max.y;
      for (const q of this.w.players.values()) if (q.status === 'alive' && inside(q.pos.x, q.pos.y, q.pos.z, 0.3, this.w.height(q))) return fail(q === p ? 'You are standing in the way' : 'Someone is standing there');
      for (const en of this.w.ai?.enemies ?? []) if (en.state !== 'dead' && inside(en.pos.x, en.pos.y, en.pos.z, 0.38 * en.type.scale, 1.8 * en.type.scale)) return fail('Someone is standing there');
    }
    if (p) {
      for (const [item, need] of costOf(c.k, c.m)) {
        const have = this.matCount(p, item);
        if (have < need) return fail(`Needs ${need} ${itemWord(item)} (you have ${have})`);
      }
      const lock = this.combatLock(p);
      if (lock > 0) return fail(`Can't build while fighting (${Math.ceil(lock)} s)`);
    }
    return { ok: true, reason: '', piece: c };
  }

  // ---------------------------------------------------------------- actions (host / solo only)
  /** Seconds until this player may build NEW pieces (0 = free): hurt recently, or an enemy is hunting them nearby. */
  combatLock(p: PlayerState) {
    let left = Math.max(0, (p.hurtAt ?? -99) + COMBAT_LOCK.hurt - this.w.elapsed);
    for (const e of this.w.ai?.enemies ?? []) {
      if (e.state !== 'chase' || e.target !== p.id) continue;
      if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < COMBAT_LOCK.range) { left = Math.max(left, 3); break; }
    }
    return left;
  }
  /** What one held hammer job is: a key (same key = keep going) and how long it takes. */
  /** v1.219.0: bricks need the crowbar, metal the metal cutter (made at a workbench, never lost, but they wear). */
  toolGate(p: PlayerState, m: BuildMat): string {
    const tool = MAT_TOOL[m];
    if (!tool) return '';
    if (!p.perma?.includes(tool)) return `Building with ${matWord(m)} needs a ${TOOL_NAME[tool]}`;
    if ((p.tools?.[tool] ?? 0) <= 0) return `Your ${TOOL_NAME[tool]} is worn out. Repair it at a workbench`;
    return '';
  }
  /** Use up some of a tool's durability. */
  wear(p: PlayerState, tool: ToolId | null, n: number) {
    if (!tool || !p.tools || p.tools[tool] === undefined) return;
    const was = p.tools[tool];
    p.tools[tool] = Math.max(0, was - n);
    if (was > 0 && p.tools[tool] === 0) this.w.pushEvent({ type: 'toolWorn', player: p.id, tool });
  }
  private job(t: BuildTarget): { key: string; dur: number } | null {
    if (t.lock !== undefined) { const l = this.lockOf(t.lock); return t.ok && l ? { key: 'L' + t.lock, dur: LOCK_PLACES[l.place].time } : null; }
    if (t.salvage !== undefined) return t.ok ? { key: 'V' + t.salvage, dur: SALVAGE[this.salvage[t.salvage - 1].kind].time } : null;
    if (t.repair !== undefined) return t.ok ? { key: 'P' + t.repair, dur: REPAIR.time } : null;
    if (t.target !== undefined) return { key: 'T' + t.target, dur: TAKE_DOWN_TIME };
    if (t.ok && t.piece) return { key: slotKey(t.piece) + ':' + t.piece.m + ':' + (t.piece.r ?? ''), dur: buildTime(t.piece.k, t.piece.m) };
    return null;
  }
  /** v1.209.0: the hammer is HELD on a spot: the piece goes up when the time is full. Let go, look away, move or get
   *  hit = it starts again. Called every tick while the hammer is out. */
  work(p: PlayerState, sel: BuildSel, held: boolean, pressed: boolean, dt: number) {
    const stop = () => { p.buildT = 0; p.buildDur = 0; p.buildKey = ''; };
    if (!held) { stop(); return; }
    const t = this.target(p, sel), j = this.job(t);
    if (!j) { if (pressed && t.reason) this.w.pushEvent({ type: 'invFail', player: p.id, reason: t.reason }); stop(); return; }
    if (j.key !== p.buildKey) { p.buildKey = j.key; p.buildT = 0; p.buildDur = j.dur; p.knockT = 0; }
    p.buildT = (p.buildT ?? 0) + dt;
    p.knockT = (p.knockT ?? 0) - dt;
    if (p.knockT <= 0) { // a knock with the hammer every ~0.45 s (animation + sound)
      p.knockT = 0.45; p.meleeCd = 0.35;
      const sv = t.salvage !== undefined ? this.salvage[t.salvage - 1] : null;
      const lkc = t.lock !== undefined ? this.lockOf(t.lock) : null;
      const c = lkc ? lockCentre(lkc) : sv ? v3(sv.x, p.pos.y + 1, sv.z) : t.piece ? pieceCentre(t.piece) : this.pieces.get(t.repair ?? t.target ?? -1) ? pieceCentre(this.pieces.get(t.repair ?? t.target!)!) : p.pos;
      if (sv) this.w.noise(c, SALVAGE_NOISE * 0.5, p.id);
      this.w.pushEvent({ type: 'knock', player: p.id, x: c.x, y: c.y, z: c.z });
    }
    if (p.buildT < (p.buildDur ?? 0)) return;
    if (t.lock !== undefined) { const l = this.lockOf(t.lock); if (l) { this.wear(p, LOCK_PLACES[l.place].tool, TOOL_WEAR.lock); this.w.openPlace(l.place, p.id); this.w.noise(lockCentre(l), 30, p.id); } }
    else if (t.salvage !== undefined) this.salvageIt(p, t.salvage);
    else if (t.repair !== undefined) this.repair(p, t.repair);
    else if (t.target !== undefined) this.takeDown(p, t.target);
    else this.place(p, t);
    stop();
  }
  /** Place a checked piece (pays the materials). */
  place(p: PlayerState, t: BuildTarget) {
    if (!t.ok || !t.piece) { if (t.reason) this.w.pushEvent({ type: 'invFail', player: p.id, reason: t.reason }); return; }
    if (!this.pay(p, costOf(t.piece.k, t.piece.m))) return;
    const pc: Piece = { ...t.piece, id: this.nextId++ };
    if (!isFurn(pc.k)) this.wear(p, MAT_TOOL[pc.m], TOOL_WEAR.build);
    if (pc.k === 'bed') { for (const b of this.beds()) b.own = (b.own ?? []).filter((x) => x !== p.id); pc.own = [p.id]; } // your newest mat is your bed
    this.addPiece(pc); this.rev++;
    this.w.pushEvent({ type: 'built', player: p.id, piece: pc.id, kind: pc.k, mat: pc.m });
    this.w.noise(pieceCentre(pc), 14, p.id);
  }
  /** Old one-click placement (tests): aim + place at once, no time, no combat lock. */
  placeNow(p: PlayerState, sel: BuildSel) {
    const t = this.target(p, sel);
    if (t.repair !== undefined) { this.repair(p, t.repair); return; }
    if (t.target !== undefined) { this.takeDown(p, t.target); return; }
    this.place(p, t);
  }
  // ---------------------------------------------------------------- v1.219.0 defences (host / solo only)
  private trapT = 0;
  /** Spike traps slow + hurt enemies standing on them (and wear down); sentries shoot at enemies they can see. */
  stepDefences(dt: number) {
    if (!this.w.ai || !this.pieces.size) return;
    const owner = (pc: Piece) => { const pid = (pc.own ?? []).find((id) => this.w.players.get(id)?.status === 'alive'); return pid ?? [...this.w.players.values()].find((q) => q.status === 'alive')?.id; };
    const enemies = this.w.ai.enemies.filter((e) => e.state !== 'dead');
    this.trapT -= dt;
    const tick = this.trapT <= 0; if (tick) this.trapT = DEFENCE.spikes.tick;
    for (const pc of [...this.pieces.values()]) {
      if (pc.k === 'spikes') {
        const f = furnBox(pc);
        for (const e of enemies) {
          if (Math.abs(e.pos.x - f.cx) > f.hw + 0.3 || Math.abs(e.pos.z - f.cz) > f.hd + 0.3 || e.pos.y > f.y0 + 1) continue;
          e.spikeT = 0.35;
          if (!tick) continue;
          const pid = owner(pc);
          this.w.ai.damage(e, pid !== undefined ? this.w.players.get(pid) : undefined, DEFENCE.spikes.dmg, 'legs', 'melee', 0);
          this.damage(pc.id, DEFENCE.spikes.wear, -1);
          if (!this.pieces.has(pc.id)) break;
        }
      } else if (pc.k === 'sentry') {
        pc.cool = (pc.cool ?? 0) - dt;
        if (pc.cool > 0) continue;
        const f = furnBox(pc), eye = v3(f.cx, f.y0 + f.h + 0.15, f.cz);
        let best: (typeof enemies)[0] | null = null, bd: number = DEFENCE.sentry.range;
        for (const e of enemies) {
          const d = Math.hypot(e.pos.x - eye.x, e.pos.z - eye.z);
          if (d >= bd) continue;
          const aim = v3(e.pos.x, e.pos.y + 1.1 * e.type.scale, e.pos.z);
          if (!this.w.ai.los(eye, aim)) continue;
          bd = d; best = e;
        }
        if (!best) { pc.cool = 0.4; continue; }
        const pid = owner(pc);
        if (pid === undefined) { pc.cool = 1; continue; }
        pc.cool = DEFENCE.sentry.every;
        const aim = v3(best.pos.x + best.vel.x * (bd / DEFENCE.sentry.speed), best.pos.y + 1.1 * best.type.scale, best.pos.z + best.vel.z * (bd / DEFENCE.sentry.speed));
        const dx = aim.x - eye.x, dy = aim.y - eye.y, dz = aim.z - eye.z, L = Math.hypot(dx, dy, dz) || 1, s = DEFENCE.sentry.speed;
        const start = v3(eye.x + dx / L * 0.7, eye.y + dy / L * 0.7, eye.z + dz / L * 0.7);
        pc.aim = Math.atan2(dx, dz);
        this.w.spawnArrow(pid, start, v3(dx / L * s, dy / L * s + 0.6, dz / L * s), DEFENCE.sentry.dmg, 'rounds_hp', { origin: copy(start), gravity: 0.3, sentry: true } as any);
        this.w.pushEvent({ type: 'sentryShot', piece: pc.id, x: eye.x, y: eye.y, z: eye.z });
      }
    }
  }
  lockOf(id: number) { return (this.w.map.locks ?? []).find((l) => l.id === id) ?? null; }
  /** Pull something apart: materials into the backpack (the rest on the floor). */
  salvageIt(p: PlayerState, id: number) {
    const sv = this.salvage[id - 1];
    if (!sv || sv.left <= 0) return;
    sv.left--;
    const [item, n] = SALVAGE[sv.kind].give, got = this.w.addItem(p, item, n);
    if (got < n) this.w.dropItemAt(item, n - got, p.pos);
    this.w.noise(v3(sv.x, p.pos.y, sv.z), SALVAGE_NOISE, p.id);
    this.w.pushEvent({ type: 'salvaged', player: p.id, kind: sv.kind, item, qty: n, left: sv.left });
  }
  /** Repair: +REPAIR.share of full health for repairCost materials. */
  repair(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc || pc.hp >= pc.max) return;
    if (!this.pay(p, [[isFurn(pc.k) ? FURN[pc.k].recipe[0][0] : MAT_ITEM(pc.m), repairCost(pc.k)]])) return;
    if (!isFurn(pc.k)) this.wear(p, MAT_TOOL[pc.m], TOOL_WEAR.build);
    pc.hp = Math.min(pc.max, pc.hp + pc.max * REPAIR.share);
    this.rev++;
    this.w.pushEvent({ type: 'buildHit', piece: pc.id, hp: pc.hp, max: pc.max, by: p.id, fix: true });
  }
  /** Take down your own building with the hammer: half the materials back, and whatever stood on it comes down too. */
  takeDown(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc) return;
    const c = pieceCentre(pc), e = this.w.eyePos(p);
    if (Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z) > BUILD.reach + 2) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Too far away' }); return; }
    for (const [item, n] of costOf(pc.k, pc.m)) {
      const back = Math.floor(n * REFUND * (pc.hp / pc.max));
      if (back <= 0) continue;
      const got = this.w.addItem(p, item, back);
      if (got < back) this.w.dropItemAt(item, back - got, c);
    }
    this.destroy(pc, p.id, 'removed');
  }
  /** A piece takes damage (melee, shots). At 0 it breaks; pieces it held up collapse. */
  damage(id: number, dmg: number, by: number) {
    const pc = this.pieces.get(id);
    if (!pc || dmg <= 0) return;
    pc.hp = Math.max(0, pc.hp - dmg);
    this.rev++;
    this.w.pushEvent({ type: 'buildHit', piece: pc.id, hp: pc.hp, max: pc.max, by });
    if (pc.hp === 0) this.destroy(pc, by, 'broken');
  }
  private destroy(pc: Piece, by: number, how: 'broken' | 'removed') {
    const c = pieceCentre(pc);
    this.spill(pc);
    this.drop(pc);
    this.w.pushEvent({ type: 'buildGone', piece: pc.id, kind: pc.k, mat: pc.m, x: c.x, y: c.y, z: c.z, how, by });
    // collapse: everything that no longer leads down to a foundation falls
    const ok = supported(this.pieces.values());
    const fall = [...this.pieces.values()].filter((q) => !ok.has(q.id));
    for (const q of fall) { const qc = pieceCentre(q); this.spill(q); this.drop(q); this.w.pushEvent({ type: 'buildGone', piece: q.id, kind: q.k, mat: q.m, x: qc.x, y: qc.y, z: qc.z, how: 'collapsed', by }); }
    this.rev++;
  }
  // ---------------------------------------------------------------- furniture + storage (v1.210.0)
  private spill(pc: Piece) {
    if (!pc.items) return;
    const c = pieceCentre(pc);
    pc.items.forEach((st, k) => { if (st) this.w.dropStackAt(st, v3(c.x + ((k % 3) - 1) * 0.35, c.y, c.z + (Math.floor(k / 3) - 1) * 0.35)); });
    pc.items = [];
  }
  benchNear(at: V3) {
    for (const pc of this.pieces.values()) if (pc.k === 'bench') { const c = pieceCentre(pc); if (Math.hypot(c.x - at.x, c.z - at.z) <= BENCH_RANGE && Math.abs(c.y - at.y) < 8) return pc; }
    return null;
  }
  /** Material boxes the hammer can take from (near the player). */
  private matBoxes(p: PlayerState) {
    return [...this.pieces.values()].filter((pc) => pc.k === 'matbox' && pc.items && Math.hypot(pieceCentre(pc).x - p.pos.x, pieceCentre(pc).z - p.pos.z) <= BENCH_RANGE);
  }
  /** Backpack + nearby material boxes. */
  matCount(p: PlayerState, item: string) {
    let n = this.w.count(p, item);
    for (const b of this.matBoxes(p)) for (const st of b.items!) if (st?.def === item) n += st.qty;
    return n;
  }
  /** Take materials: backpack first, then the nearby material boxes. */
  pay(p: PlayerState, list: [string, number][]) {
    for (const [item, n] of list) if (this.matCount(p, item) < n) return false;
    let boxes = false;
    for (const [item, n] of list) {
      let left = n;
      const inBag = Math.min(left, this.w.count(p, item));
      if (inBag > 0 && this.w.removeItem(p, item, inBag)) left -= inBag;
      for (const b of this.matBoxes(p)) for (let i = 0; i < b.items!.length && left > 0; i++) {
        const st = b.items![i];
        if (st?.def !== item) continue;
        const take = Math.min(left, st.qty); st.qty -= take; left -= take; boxes = true;
        if (!st.qty) b.items![i] = null;
      }
    }
    if (boxes) this.rev++;
    return true;
  }
  /** Can this box hold this item? */
  accepts(pc: Piece, def: string) { return isFurn(pc.k) && FURN[pc.k].holds.includes(ITEMS[def]?.category); }
  private nearBox(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc || !pc.items) return null;
    const c = pieceCentre(pc);
    return Math.hypot(c.x - p.pos.x, c.z - p.pos.z) <= 3.2 && Math.abs(c.y - p.pos.y) < 3 ? pc : null;
  }
  boxPut(p: PlayerState, id: number, from: Inv.SlotRef) {
    const pc = this.nearBox(p, id), st = Inv.validRef(from, p.inv) ? Inv.get(p.inv, from) : null;
    if (!pc || !st) return false;
    if (!this.accepts(pc, st.def)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: `That doesn't go in the ${PIECE_NAME[pc.k].toLowerCase()}` }); return false; }
    const items = pc.items!, max = ITEMS[st.def].maxStack;
    let left = st.qty;
    if (!st.uid) for (const o of items) if (o && o.def === st.def && !o.uid && o.qty < max && left > 0) { const t = Math.min(left, max - o.qty); o.qty += t; left -= t; }
    if (left > 0) { const i = items.indexOf(null); if (i < 0) { if (left === st.qty) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'The box is full' }); return false; } } else { items[i] = { ...st, qty: left }; left = 0; } }
    if (left > 0) st.qty = left; else Inv.take(p.inv, from);
    this.rev++;
    return true;
  }
  boxTake(p: PlayerState, id: number, i: number) {
    const pc = this.nearBox(p, id), st = pc?.items?.[i];
    if (!pc || !st) return false;
    const got = st.uid ? this.w.addStack(p, st) : this.w.addItem(p, st.def, st.qty, st.dur);
    if (!got) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Backpack is full' }); return false; }
    st.qty -= got;
    if (st.qty <= 0 || st.uid) pc.items![i] = null;
    this.rev++;
    return true;
  }
  /** E on a door: open / close (it won't close on someone standing in it). */
  toggleDoor(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc || pc.k !== 'door') return;
    if (pc.open) {
      const b = pieceBoxes({ ...pc, open: false })[0];
      const blocked = [...this.w.players.values()].some((q) => q.status === 'alive' && q.pos.x + 0.3 > b.min.x && q.pos.x - 0.3 < b.max.x && q.pos.z + 0.3 > b.min.z && q.pos.z - 0.3 < b.max.z && q.pos.y < b.max.y && q.pos.y + 1.8 > b.min.y)
        || (this.w.ai?.enemies ?? []).some((en) => en.state !== 'dead' && en.pos.x + 0.4 > b.min.x && en.pos.x - 0.4 < b.max.x && en.pos.z + 0.4 > b.min.z && en.pos.z - 0.4 < b.max.z);
      if (blocked) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Someone is in the doorway' }); return; }
    }
    pc.open = !pc.open;
    this.setBoxes(pc); this.rev++;
    this.w.pushEvent({ type: 'doorToggled', player: p.id, piece: pc.id, open: !!pc.open });
  }
  /** Workbenches (E opens the bench window). */
  benches() { return [...this.pieces.values()].filter((pc) => pc.k === 'bench'); }
  /** Standing at this workbench? */
  atBench(p: PlayerState, id: number) { const pc = this.pieces.get(id); if (!pc || pc.k !== 'bench') return null; const c = pieceCentre(pc); return Math.hypot(c.x - p.pos.x, c.z - p.pos.z) <= 3.2 && Math.abs(c.y - p.pos.y) < 3 ? pc : null; }
  /** Rarity tier 0..4 of a gear stack (for the repair price). */
  static tier(st: ItemStack) { return Math.max(0, ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(st.rarity ?? 'common')); }
  /** v1.219.0: repair a permanent tool back to full. */
  benchRepairTool(p: PlayerState, id: number, tool: ToolId) {
    if (!this.atBench(p, id) || !TOOLS[tool] || !p.perma?.includes(tool)) return false;
    if ((p.tools?.[tool] ?? 0) >= TOOLS[tool].dur) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Nothing to repair' }); return false; }
    if (!this.pay(p, TOOLS[tool].repair)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Not enough materials' }); return false; }
    (p.tools ??= {})[tool] = TOOLS[tool].dur;
    this.w.pushEvent({ type: 'toolRepaired', player: p.id, tool });
    return true;
  }
  benchRepair(p: PlayerState, id: number, from: Inv.SlotRef) {
    if (!this.atBench(p, id)) return false;
    const st = Inv.validRef(from, p.inv) ? Inv.get(p.inv, from) : null, du = st ? durabilityOf(st) : null;
    if (!st || !du || du.cur >= du.max) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Nothing to repair' }); return false; }
    const cost = benchRepairCost(BuildSystem.tier(st));
    if (!this.pay(p, cost)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Not enough materials' }); return false; }
    st.dur = du.max;
    this.w.pushEvent({ type: 'repaired', player: p.id, def: st.def } as any);
    return true;
  }
  benchMake(p: PlayerState, id: number, recipe: string) {
    const tool = (TOOLS as Record<string, (typeof TOOLS)[ToolId]>)[recipe] ? recipe as ToolId : null;
    if (tool) { // v1.219.0: a permanent tool from a learnt recipe
      if (!this.atBench(p, id)) return false;
      if (!p.perma?.includes(recipeKey(tool))) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'You have not learnt this recipe yet' }); return false; }
      if (p.perma.includes(tool)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: `You already have a ${TOOL_NAME[tool]}` }); return false; }
      if (!this.pay(p, TOOLS[tool].recipe)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Not enough materials' }); return false; }
      p.perma.push(tool); (p.tools ??= {})[tool] = TOOLS[tool].dur;
      this.w.pushEvent({ type: 'toolMade', player: p.id, tool });
      return true;
    }
    const r = BENCH_MAKE.find((x) => x.id === recipe);
    if (!r || !this.atBench(p, id)) return false;
    if (!this.pay(p, r.cost)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Not enough materials' }); return false; }
    const got = this.w.addItem(p, r.give[0], r.give[1]);
    if (got < r.give[1]) this.w.dropItemAt(r.give[0], r.give[1] - got, p.pos);
    this.w.pushEvent({ type: 'pickup', player: p.id, def: r.give[0], qty: r.give[1] });
    return true;
  }
  /** Sleeping mats. */
  beds() { return [...this.pieces.values()].filter((pc) => pc.k === 'bed'); }
  /** This player's mat (respawn point), if any. */
  bedOf(pid: number) { return this.beds().find((b) => b.own?.includes(pid)) ?? null; }
  /** E on a mat: it becomes your bed (only one at a time). Everyone named on a mat may sleep there. */
  claimBed(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc || pc.k !== 'bed') return;
    if (pc.own?.includes(p.id)) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'This is already your bed' }); return; }
    for (const b of this.beds()) b.own = (b.own ?? []).filter((x) => x !== p.id);
    pc.own = [...(pc.own ?? []), p.id]; this.rev++;
    this.w.pushEvent({ type: 'bedSet', player: p.id, piece: pc.id });
  }
  /** Storage furniture (E opens it). */
  storages() { return [...this.pieces.values()].filter((pc) => !!pc.items && isFurn(pc.k) && FURN[pc.k].slots > 0); }
  storageTop(pc: Piece) { const f = furnBox(pc); return v3(f.cx, f.y0 + f.h * 0.6, f.cz); }
  /** Doors near a point (for the E prompt). */
  doors() { return [...this.pieces.values()].filter((pc) => pc.k === 'door'); }
  /** Midpoint of a door (prompt position). */
  doorPos(pc: Piece) { const L = edgeLine(pc.d!, pc.i, pc.j); return v3(L.x + L.ux * BUILD.cell / 2, levelY(pc.l) + 1.1, L.z + L.uz * BUILD.cell / 2); }
}
export { edgeCells };
