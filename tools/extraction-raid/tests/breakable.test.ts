import { LOOT_MIX } from '../src/sim/lootConfig'; LOOT_MIX.mapMaterialsOnly = false; // the old gear-everywhere loot (v1.220.0: materials only)
// Breakable crates + barrels (v1.122.0, Dainis): weapons + armour are only inside them. Yellow = 2 hits, red = 3.
// Axe, fists (no weapon) and the player's arrows / stones all count as one hit; the last hit removes the collision and
// drops everything around it. Every breakable must stand free and be reachable on foot.
import { buildRaidMap } from '../src/sim/mapData';
import { World, type BreakableState } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
import { rollItem } from '../src/sim/itemGen';
import { isFree } from '../src/sim/physics';
import { breakableGeo } from '../src/render/toon/BreakableView';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
const rng = { s: 11, next() { this.s = (this.s * 16807) % 2147483647; return this.s / 2147483647; } };

// ---- placement: free standing, nothing overlapping, a spot to stand next to it, connected to the rest of the map
{
  const w = new World(map, 3);
  const home = map.spawns[0].pos;
  let bad: string[] = [];
  for (const b of w.breakables) {
    const bx = b.box;
    const hit = map.boxes.filter((q) => q !== bx && q.kind !== 'floor' && q.kind !== 'hidden' && q.max.y > bx.min.y + 0.02 && q.min.y < bx.max.y - 0.02
      && q.max.x > bx.min.x + 0.01 && q.min.x < bx.max.x - 0.01 && q.max.z > bx.min.z + 0.01 && q.min.z < bx.max.z - 0.01);
    if (hit.length) bad.push(`#${b.id} overlaps ${hit.map((q) => q.kind).join(',')}`);
    let stand = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, r = 1.15;
      const s = { x: b.pos.x + Math.cos(a) * r, y: b.pos.y + 0.05, z: b.pos.z + Math.sin(a) * r };
      const Z = map.zones as any, inside = (r: any) => r && s.x > r.min.x && s.x < r.max.x && s.z > r.min.z && s.z < r.max.z;
      // storage + boss chamber are reached by dropping in, not by walking from a spawn
      if (isFree(s, 0.3, 1.75, map.boxes) && (b.pos.y > 0.5 || inside(Z.restricted) || inside(Z.chamber) || w.ai.nav.connected(home, s))) stand++;
    }
    if (!stand) bad.push(`#${b.id} at ${b.pos.x.toFixed(1)},${b.pos.z.toFixed(1)} has no free reachable spot next to it`);
  }
  ok(bad.length === 0, `${w.breakables.length} crates/barrels stand free and can be reached${bad.length ? ': ' + bad.join(' · ') : ''}`);
  const depotN = w.breakables.filter((b) => [map.depot, map.depot2].some((d) => b.pos.x > d.yard[0] && b.pos.x < d.yard[2] && b.pos.z > d.yard[1] && b.pos.z < d.yard[3])).length;
  ok(depotN === 10, `Warehouse 1 + 2: 5 breakables each (${depotN})`);
}

// ---- hitting them
const setup = (pick: (b: BreakableState) => boolean) => {
  const w = new World(map, 5); w.ai.enemies = []; (w.ai as any).update = () => {};
  const p = w.addPlayer(1, 4)!;
  const b = w.breakables.find((x) => x.pos.y === 0 && pick(x))!;
  // stand on the free side, 1.15 m away
  let best = null as null | { x: number; z: number };
  for (let k = 0; k < 16 && !best; k++) {
    const a = (k / 16) * Math.PI * 2, s = { x: b.pos.x + Math.cos(a) * 1.15, y: 0.02, z: b.pos.z + Math.sin(a) * 1.15 };
    if (isFree(s, 0.3, 1.75, map.boxes)) best = s;
  }
  p.pos = { x: best!.x, y: 0, z: best!.z }; p.vel = { x: 0, y: 0, z: 0 };
  return { w, p, b };
};
let seq = 1;
const aim = (w: World, p: any, b: BreakableState, dist?: number) => {
  const dx = b.pos.x - p.pos.x, dz = b.pos.z - p.pos.z, h = Math.hypot(dx, dz), e = w.eyePos(p);
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(e.y - (b.pos.y + 0.45), dist ?? h) };
};
const step = (w: World, p: any, b: BreakableState, n: number, buttons = 0, weapon = 0) => {
  for (let i = 0; i < n; i++) { const a = aim(w, p, b); w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: a.yaw, pitch: a.pitch, buttons, weapon }]])); }
};
const swing = (w: World, p: any, b: BreakableState, weapon = 2) => { step(w, p, b, 1, Btn.Fire, weapon); step(w, p, b, Math.round(1.2 / SIM_DT), 0, weapon); };

{ // axe on a yellow crate: 2 hits
  const { w, p, b } = setup((x) => x.tone === 'yellow');
  p.inv.equip.melee = rollItem('axe', 'common', rng); p.active = 2;
  step(w, p, b, 3);
  const it = w.findInteractable(p);
  ok(it?.type === 'breakable' && /2 hits to break/.test(it.label), `prompt on a yellow one: "${it?.label}"`);
  const n0 = b.items.length, l0 = w.loot.length;
  ok(!isFree({ x: b.pos.x, y: 0.05, z: b.pos.z }, 0.2, 1.7, w.grid.near(b.pos.x - 1, b.pos.z - 1, b.pos.x + 1, b.pos.z + 1)), 'solid before it breaks');
  swing(w, p, b);
  ok(b.hits === 1 && !b.broken, 'axe hit 1: cracked, still standing');
  swing(w, p, b);
  ok(b.broken && w.loot.length === l0 + n0 && b.items.length === 0, `axe hit 2: smashed open, ${n0} item(s) fell out`);
  ok(isFree({ x: b.pos.x, y: 0.05, z: b.pos.z }, 0.2, 1.7, w.grid.near(b.pos.x - 1, b.pos.z - 1, b.pos.x + 1, b.pos.z + 1)), 'its collision is gone (you can walk through)');
  const ev = w.drainEvents().map((e) => e.type);
  ok(ev.filter((e) => e === 'breakableHit').length === 2 && ev.includes('breakableBroken'), 'events: 2 hits + broken');
}
{ // fists on a red one: 3 punches, nothing in hand
  const { w, p, b } = setup((x) => x.tone === 'red');
  p.inv.equip.melee = null; p.inv.equip.primary = null; p.inv.equip.secondary = null;
  step(w, p, b, 3);
  ok(w.activeWeapon(p) === null, 'no weapon in hand');
  swing(w, p, b, 0); swing(w, p, b, 0);
  ok(b.hits === 2 && !b.broken, 'red: 2 punches = still standing');
  swing(w, p, b, 0);
  ok(b.broken, 'red: the 3rd punch breaks it');
}
{ // stones from 6 m: each stone = one hit, the stones fall out with the loot
  const { w, p, b } = setup((x) => x.tone === 'yellow');
  const gun = rollItem('stone_shooter', 'common', rng); gun.stats!.fireDelay = 0.7;
  p.inv.equip.primary = gun; p.active = 0; w.addItem(p, 'stones', 10);
  // back off to ~5 m on the same line
  const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, L = Math.hypot(dx, dz);
  const far = { x: b.pos.x + (dx / L) * 5, y: 0, z: b.pos.z + (dz / L) * 5 };
  if (isFree({ ...far, y: 0.05 }, 0.3, 1.75, map.boxes)) p.pos = far;
  step(w, p, b, 3, 0, 0);
  for (let i = 0; i < 3 && !b.broken; i++) { step(w, p, b, 1, Btn.Fire, 0); step(w, p, b, Math.round(1 / SIM_DT), 0, 0); }
  ok(b.broken, `stones break it too (${b.hits} hits)`);
  ok(w.loot.filter((l) => l.def === 'stones' && Math.hypot(l.pos.x - b.pos.x, l.pos.z - b.pos.z) < 1).reduce((a, l) => a + l.qty, 0) >= 2, 'the stones that hit it lie with the loot');
}

// ---- looks: yellow and red paint, crates + barrels, nothing NaN, on the ground
for (const kind of ['crate', 'barrel'] as const) for (const tone of ['yellow', 'red'] as const) {
  const k = breakableGeo({ kind, tone }, 2);
  let tris = 0, nan = false, minY = 9;
  for (const b of k.bufs.values()) { tris += b.i.length / 3; for (let i = 0; i < b.p.length; i++) if (!Number.isFinite(b.p[i])) nan = true; for (let i = 1; i < b.p.length; i += 3) minY = Math.min(minY, b.p[i]); }
  ok(tris > 50 && tris < 3000 && !nan && Math.abs(minY) < 0.04, `${tone} ${kind}: ${tris} triangles, stands on the floor (min y ${minY.toFixed(3)})`);
}
