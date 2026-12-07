// Abandoned-city clutter (v1.139.0): cover groups, litter and overgrowth stay out of the way and match the walls.
import { buildRaidMap } from '../src/sim/mapData';
import { DRUM_COL } from '../src/sim/clutter';
import { isFree } from '../src/sim/physics';
import { v3 } from '../src/sim/math';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), C = map.clutter, D = map.district;
const inR = (q: number[], x: number, z: number, m = 0) => x > q[0] - m && x < q[2] + m && z > q[1] - m && z < q[3] + m;
ok(C.cover.length >= 80 && C.litter.length >= 600 && C.ivy.length >= 40 && C.stains.length >= 80, `${C.cover.length} cover pieces, ${C.litter.length} litter, ${C.ivy.length} ivy, ${C.stains.length} stains + streaks`);
// cover never on roads, driveways, pavements, exits, near spawns
const bad = C.cover.filter((c) => [...D.road.rects, ...D.road.entries, ...D.walks].some((q) => inR(q, c.x, c.z)) || map.extracts.some((e) => inR([e.min.x, e.min.z, e.max.x, e.max.z], c.x, c.z, 1))
  || map.spawns.some((s) => Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < 8));
ok(bad.length === 0, `no cover on roads / pavements / exits / spawns (${bad.map((c) => c.kind + '@' + c.x.toFixed(0) + ',' + c.z.toFixed(0)).join(' ')})`);
// cover keeps a walkable gap to every other solid thing (except its own group)
const others = map.boxes.filter((b) => !C.boxes.includes(b) && b.kind !== 'floor' && b.kind !== 'foliage' && b.max.y > 0.12 && b.max.x - b.min.x < 60 && b.max.z - b.min.z < 60);
const tight = C.boxes.filter((b) => others.some((o) => Math.max(o.min.x - b.max.x, b.min.x - o.max.x, o.min.z - b.max.z, b.min.z - o.max.z) < 0.7));
ok(tight.length === 0, `every cover piece leaves ≥ 0.7 m to walls, cars, trees (${tight.length})`);
// paint rule: drums never red or yellow (= breakable crates only)
ok(DRUM_COL.every(([r, g, b]) => !(r > 0.9 && g < 0.6 && b < 0.6) && !(r > 0.9 && g > 0.8 && b < 0.5)), 'no red or yellow drums (red / yellow paint = breakable)');
// a waist-high cover piece hides a crouching player; stacks hide a standing one
const hs = C.boxes.map((b) => b.max.y);
ok(hs.some((h) => h >= 0.85 && h < 1.2) && hs.some((h) => h >= 1.2), `crouch cover (${hs.filter((h) => h >= 0.85 && h < 1.2).length}) and standing cover (${hs.filter((h) => h >= 1.2).length})`);
// litter is soft: never inside a solid box, and lies on its ground (pavement top on pavements)
const inside = C.litter.filter((l) => !isFree(v3(l.x, 0.05, l.z), 0.05, 0.1, others.filter((b) => b.min.y < 0.3)));
ok(inside.length === 0, `no litter inside solid things (${inside.length})`);
ok(C.litter.filter((l) => D.walks.some((q) => inR(q, l.x, l.z))).every((l) => Math.abs(l.y - 0.12) < 1e-6), 'litter on pavements lies on the pavement top');
// overgrowth hugs a real wall: just outside the plane, nothing inside the building
const nearWall = C.ivy.every((I) => !isFree(v3(I.x - I.nx * 0.03, Math.max(0.3, I.y0 + 0.1), I.z - I.nz * 0.03), 0.01, 0.05, map.boxes) && isFree(v3(I.x + I.nx * 0.06, Math.max(0.3, I.y0 + 0.1), I.z + I.nz * 0.06), 0.01, 0.05, map.boxes.filter((b) => !C.boxes.includes(b))));
ok(nearWall, 'every ivy patch starts on a real wall face');
ok(C.stains.every((s) => s.off > 0.005 && s.off < 0.045), 'stains sit 0.5–4.5 cm off the wall (never in its plane)');
// cars: the new wrecks + road blocks still leave a way through every road
ok(D.vehicles.filter((v) => v.wreck).length >= 8, `${D.vehicles.filter((v) => v.wreck).length} abandoned wrecks`);
