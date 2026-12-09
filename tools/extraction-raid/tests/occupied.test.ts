// v1.204.0: occupied territory (sim/occupied.ts) — every planned piece placed, doors + lanes still open, barricades
// really block, sandbags are cover, AI can still walk in, nothing sits on loot / anchors.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { THING } from '../src/sim/occupied';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), O = map.occupied!;
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
const walk = (from: [number, number, number], to: [number, number], secs: number, jump = false) => {
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
  p.pos = v3(from[0], from[1], from[2]); p.prevPos = { ...p.pos };
  for (let t = 0; t < secs; t += SIM_DT) {
    const dx = to[0] - p.pos.x, dz = to[1] - p.pos.z;
    w.step(SIM_DT, new Map([[1, cmd(Math.atan2(dx, dz), Math.hypot(dx, dz) > 0.2 ? 1 : 0, jump && Math.round(t / SIM_DT) % 2 ? 2 : 0)]]));
  }
  return p.pos;
};

ok(O.dropped.length === 0, `every planned piece placed (${O.dropped.map((d) => `${d.what} @${d.x.toFixed(1)},${d.z.toFixed(1)}: ${d.why}`).join('; ') || 'none dropped'})`);
const sites = new Set([...O.decals, ...O.things, ...O.bags, ...O.stakes].map((p) => p.site));
ok(['mega', 'garage', 'petrol', 'military'].every((s) => sites.has(s)), `sites dressed: ${[...sites].join(', ')}`);
ok(O.decals.length >= 10 && O.boards.length >= 4 && O.sheets.length >= 6 && O.stakes.length >= 2 && O.bags.length >= 4 && O.flags.length >= 2, `all sites: ${O.decals.length} paint, ${O.boards.length} boarded windows, ${O.sheets.length} sheets, ${O.stakes.length} stake rows, ${O.bags.length} sandbag walls, ${O.flags.length} flags`);
// no two decals on the same wall overlap in the same plane
let clash = 0;
for (let i = 0; i < O.decals.length; i++) for (let j = i + 1; j < O.decals.length; j++) {
  const a = O.decals[i], b = O.decals[j];
  if (a.nx !== b.nx || a.nz !== b.nz || Math.abs((a.nx ? a.x : a.z) - (b.nx ? b.x : b.z)) > 0.01) continue;
  const ta = a.nx ? a.z : a.x, tb = b.nx ? b.z : b.x;
  if (Math.abs(ta - tb) < (a.w + b.w) / 2 && Math.abs(a.y - b.y) < (a.h + b.h) / 2 && Math.abs(a.off - b.off) < 0.003) clash++;
}
ok(clash === 0, `no two paints overlap on the same plane (${clash})`);

// doors + lanes: walk in through all three Mega Market doors (front, west, east)
for (const [name, from, to, test] of [
  ['front door', [-0.2, 0, -34.5], [-0.2, -18], (z: number) => z > -20],
  ['west door', [-30, 0, -14], [-17, -14], (x: number) => x > -19],
  ['east door', [30, 0, -14], [17, -14], (x: number) => x < 19],
] as [string, [number, number, number], [number, number], (v: number) => boolean][]) {
  const p = walk(from, to, 6);
  ok(test(name === 'front door' ? p.z : p.x), `${name}: walk straight in (${p.x.toFixed(1)}, ${p.z.toFixed(1)})`);
}
// the stake rows stop you, even jumping
const st = O.stakes[0], sx = (st.x0 + st.x1) / 2;
const ps = walk([sx, 0, st.z0 - 4], [sx, st.z0 + 3], 3, true);
ok(ps.z < st.z0 - 1.2, `stake row at x ${sx.toFixed(1)}: walking + jumping at it stops in front of the points (z ${ps.z.toFixed(2)})`);
// along the shop front between the wall and the stake rows you can still walk
const pf = walk([-12.5, 0, -29.3], [-4.6, -29.3], 5);
ok(pf.x > -6, `pavement behind the stakes stays walkable (x ${pf.x.toFixed(1)})`);
// sandbags: crouch cover (crouched player 1.15 m: the bags cover the body)
ok(O.bags.every((b) => b.h >= 0.85 && b.h <= 1.2), `sandbag walls are 0.85–1.2 m (crouch cover): ${O.bags.map((b) => b.h.toFixed(2)).join(', ')}`);
// solid furniture really has a box; soft things don't
const solidK = O.things.filter((t) => THING[t.k].solid).length;
ok(O.boxes.length >= solidK + O.bags.length + O.stakes.length, `collision: ${O.boxes.length} boxes for ${solidK} solid things, ${O.bags.length} sandbag walls, ${O.stakes.length} stake rows, signs, flags`);
// AI: still walks from the car park into the shop and round the camp
const w = new World(map, 3), nav = w.ai.nav;
ok(nav.connected(v3(0, 0, -45), v3(-12, 0, -14)) && nav.connected(v3(0, 0, -45), v3(12, 0, -14)), 'AI nav: car park → both halves of the shop');
ok(nav.connected(v3(-30, 0, -14), v3(0, 0, -20)) && nav.connected(v3(30, 0, -14), v3(0, 0, -20)), 'AI nav: side doors → shop');
// loot spots, crates, anchors keep their room
let near = 0;
for (const b of O.boxes) for (const l of [...map.lootPoints.map((l) => l.pos), ...map.containers.map((c) => c.pos)]) {
  if (Math.abs(l.y - b.min.y) > 2) continue;
  if (Math.hypot(Math.max(b.min.x - l.x, 0, l.x - b.max.x), Math.max(b.min.z - l.z, 0, l.z - b.max.z)) < 0.9) near++;
}
ok(near === 0, `no barricade or furniture on a loot spot / crate (${near})`);
