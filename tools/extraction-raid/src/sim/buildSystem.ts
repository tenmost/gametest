// The World's building state (Dec 2026): placed pieces, their collision in the World's box grid, the hammer's target
// (the same rule on the client = ghost preview and on the host = the real placement), damage, take-down + collapse,
// doors. Pure simulation: no rendering.
import { BUILD, COST, MATS, PIECES, REFUND, type BuildMat, type EdgeDir, type Piece, type PieceKind, type PieceWire,
  buildable, cellOf, cellX, cellZ, edgeCells, edgeLine, edgeOk, fromWire, hpOf, isEdge, levelY, pieceBoxes, pieceCentre, slotKey, supported, toWire } from './building';
import type { Box } from './mapData';
import { V3, forward, segBox, v3 } from './math';
import type { World, PlayerState } from './World';

/** What the hammer is set to: piece index in PIECES, material 0 wood / 1 metal, extra rotation 0..3. */
export type BuildSel = [number, number, number];
export interface BuildTarget {
  ok: boolean; reason: string;
  /** the piece that would be placed (place mode) */
  piece?: Piece;
  /** the existing piece aimed at (take-down mode) */
  target?: number;
}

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

  constructor(private w: World) {}

  // ---------------------------------------------------------------- state
  private addPiece(p: Piece) {
    this.pieces.set(p.id, p); this.slots.set(slotKey(p), p);
    this.nextId = Math.max(this.nextId, p.id + 1);
    this.setBoxes(p);
  }
  private setBoxes(p: Piece) {
    for (const b of this.boxesOf.get(p.id) ?? []) { this.w.grid.remove(b); this.owner.delete(b); }
    const bs = pieceBoxes(p);
    for (const b of bs) { this.w.grid.add(b); this.owner.set(b, p.id); }
    this.boxesOf.set(p.id, bs);
  }
  private drop(p: Piece) {
    for (const b of this.boxesOf.get(p.id) ?? []) { this.w.grid.remove(b); this.owner.delete(b); }
    this.boxesOf.delete(p.id); this.pieces.delete(p.id); this.slots.delete(slotKey(p));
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
        old.hp = p.hp; old.max = p.max; old.open = p.open; old.m = p.m;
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
    if (spec.k === 'remove') {
      const pc = hit ? this.pieceOfBox(hit.box) : null;
      if (!pc) return { ok: false, reason: 'Aim at something you built' };
      return { ok: true, reason: '', target: pc.id };
    }
    const k = spec.k as PieceKind, m: BuildMat = sel[1] ? 'metal' : 'wood';
    const C = BUILD.cell, H = BUILD.storey, F = BUILD.found;
    // the aimed point: where the look hits something, else 4.5 m in front of you
    const P = hit ? hit.P : v3(e.x + f.x * 4.5, e.y + f.y * 4.5, e.z + f.z * 4.5);
    const up = !!hit && hit.n.y > 0.5, side = !!hit && Math.abs(hit.n.y) < 0.5;
    const lookStep = (): [number, number] => (Math.abs(f.x) > Math.abs(f.z) ? [Math.sign(f.x), 0] : [0, Math.sign(f.z)]);
    let cand: Piece | null = null;
    const mk = (o: Partial<Piece> & { i: number; j: number; l: number }): Piece => ({ id: 0, k, m, hp: hpOf(k, m), max: hpOf(k, m), ...o });

    if (k === 'found') {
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
        if (o.kind === 'build' || o.kind === 'floor' || o.kind === 'foliage') continue;
        if (b.max.x > o.min.x + 0.01 && b.min.x < o.max.x - 0.01 && b.max.y > o.min.y + 0.01 && b.min.y < o.max.y - 0.01 && b.max.z > o.min.z + 0.01 && b.min.z < o.max.z - 0.01) return fail('Something is in the way');
      }
      const inside = (x: number, y: number, z: number, r: number, h: number) => x + r > b.min.x && x - r < b.max.x && z + r > b.min.z && z - r < b.max.z && y + h > b.min.y && y < b.max.y;
      for (const q of this.w.players.values()) if (q.status === 'alive' && inside(q.pos.x, q.pos.y, q.pos.z, 0.3, this.w.height(q))) return fail(q === p ? 'You are standing in the way' : 'Someone is standing there');
      for (const en of this.w.ai?.enemies ?? []) if (en.state !== 'dead' && inside(en.pos.x, en.pos.y, en.pos.z, 0.38 * en.type.scale, 1.8 * en.type.scale)) return fail('Someone is standing there');
    }
    if (p) {
      const item = MATS.find((x) => x.m === c.m)!.item, have = this.w.count(p, item), need = COST[c.k];
      if (have < need) return fail(`Needs ${need} ${c.m === 'metal' ? 'metal sheets' : 'planks'} (you have ${have})`);
    }
    return { ok: true, reason: '', piece: c };
  }

  // ---------------------------------------------------------------- actions (host / solo only)
  place(p: PlayerState, sel: BuildSel) {
    const t = this.target(p, sel);
    if (t.target !== undefined) { this.takeDown(p, t.target); return; }
    if (!t.ok || !t.piece) { if (t.reason) this.w.pushEvent({ type: 'invFail', player: p.id, reason: t.reason }); return; }
    const item = MATS.find((x) => x.m === t.piece!.m)!.item;
    if (!this.w.removeItem(p, item, COST[t.piece.k])) return;
    const pc: Piece = { ...t.piece, id: this.nextId++ };
    this.addPiece(pc); this.rev++;
    this.w.pushEvent({ type: 'built', player: p.id, piece: pc.id, kind: pc.k, mat: pc.m });
    this.w.noise(pieceCentre(pc), 14, p.id);
  }
  /** Take down your own building with the hammer: half the materials back, and whatever stood on it comes down too. */
  takeDown(p: PlayerState, id: number) {
    const pc = this.pieces.get(id);
    if (!pc) return;
    const c = pieceCentre(pc), e = this.w.eyePos(p);
    if (Math.hypot(c.x - e.x, c.y - e.y, c.z - e.z) > BUILD.reach + 2) { this.w.pushEvent({ type: 'invFail', player: p.id, reason: 'Too far away' }); return; }
    const back = Math.floor(COST[pc.k] * REFUND * (pc.hp / pc.max));
    if (back > 0) {
      const item = MATS.find((x) => x.m === pc.m)!.item, got = this.w.addItem(p, item, back);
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
    this.drop(pc);
    this.w.pushEvent({ type: 'buildGone', piece: pc.id, kind: pc.k, mat: pc.m, x: c.x, y: c.y, z: c.z, how, by });
    // collapse: everything that no longer leads down to a foundation falls
    const ok = supported(this.pieces.values());
    const fall = [...this.pieces.values()].filter((q) => !ok.has(q.id));
    for (const q of fall) { const qc = pieceCentre(q); this.drop(q); this.w.pushEvent({ type: 'buildGone', piece: q.id, kind: q.k, mat: q.m, x: qc.x, y: qc.y, z: qc.z, how: 'collapsed', by }); }
    this.rev++;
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
  /** Doors near a point (for the E prompt). */
  doors() { return [...this.pieces.values()].filter((pc) => pc.k === 'door'); }
  /** Midpoint of a door (prompt position). */
  doorPos(pc: Piece) { const L = edgeLine(pc.d!, pc.i, pc.j); return v3(L.x + L.ux * BUILD.cell / 2, levelY(pc.l) + 1.1, L.z + L.uz * BUILD.cell / 2); }
}
export { edgeCells };
