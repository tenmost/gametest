// v1.182.0 (Dainis): secret jump routes onto roofs. Real jump physics: the route must work, skipping a step must not.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { PLAYER, SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });

/** Walk + spam jump through the points; returns the height reached at each point. */
function route(start: [number, number], pts: [number, number, number][]) {
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
  p.pos = v3(start[0], 0, start[1]); p.prevPos = { ...p.pos };
  const ys: number[] = [];
  for (const [tx, tz, secs] of pts) {
    for (let t = 0; t < secs; t += SIM_DT) {
      const d = Math.hypot(tx - p.pos.x, tz - p.pos.z);
      w.step(SIM_DT, new Map([[1, cmd(Math.atan2(tx - p.pos.x, tz - p.pos.z), d > 0.15 ? Math.min(1, d * 2) : 0, Math.round(t / SIM_DT) % 2 ? 2 : 0)]]));
    }
    for (let t = 0; t < 0.8; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
    ys.push(+p.pos.y.toFixed(2));
  }
  return { w, p, ys };
}

// ---------- petrol station shop roof
{
  const c = map.crash!, s = c.shop, R = c.roof;
  const steps: [number, number, number][] = [[47.3, 40.05, 2], [47.45, 39.05, 2], [47.62, 37.95, 2], [47.66, 36.75, 2], [47.68, 35.65, 2], [50.2, 35.65, 2.5]];
  const { p, ys } = route([45.9, 41.6], steps);
  ok(ys[0] > 0.8 && ys[1] > 1.65 && ys[2] > 2.5 && ys[3] > 3.35 && ys[4] > 4.2, `cases → crates → AC → vent → cabinet (${ys.slice(0, 5).join(' / ')})`);
  ok(Math.abs(p.pos.y - R.y) < 0.05 && p.pos.x > s.x0 + 0.5, `over the parapet onto the roof (y ${p.pos.y.toFixed(2)}, x ${p.pos.x.toFixed(1)})`);
  // walk round the roof: it is solid everywhere
  const r2 = route([45.9, 41.6], [...steps, [55, 33.2, 3], [61.5, 37.2, 3], [52.5, 39.4, 3]]);
  ok(r2.ys.slice(6).every((y) => Math.abs(y - R.y) < 0.05), `the roof is solid all over (${r2.ys.slice(6).join(' / ')})`);
  // from the crates straight at the wall (no wall units): no way up
  const skip = route([45.9, 41.6], [[47.3, 40.05, 2], [47.45, 39.05, 2], [49.5, 39.05, 3]]);
  ok(skip.p.pos.y < 2 && skip.p.pos.x < 48, `the crates alone don't get you up (y ${skip.p.pos.y.toFixed(2)})`);
  // from the meter cabinet only the parapet: from the vent box (one lower) you can't get over it
  const low = route([45.9, 41.6], [...steps.slice(0, 4), [50.2, 36.75, 3]]);
  ok(low.p.pos.y < 3.6 && low.p.pos.x < 48, `from the vent box you can't get over the parapet (y ${low.p.pos.y.toFixed(2)})`);
  // the other old crates + barriers by the wall don't lead up either
  const wall = route([45.9, 34], [[49, 34, 3], [49, 31.6, 3]]);
  ok(wall.p.pos.y < 2 && wall.p.pos.x < 48.1, `the old crates by the wall go nowhere (y ${wall.p.pos.y.toFixed(2)})`);
  // lane between the steps and the tape stays open
  let free = true;
  for (let z = 35; z <= 41; z += 0.25) if (!isFree(v3(46.05, 0.01, z), PLAYER.radius, PLAYER.height, map.boxes)) free = false;
  ok(free, 'the lane between the steps and the cordon is still free');
  // walking under the wall units is fine (they hang above head height)
  ok(c.climb.units.every((u) => u.y0 > PLAYER.height + 0.1), 'wall units hang above head height');
  // loot up there: one red crate + 2 loot spots
  const w = new World(map, 4);
  const red = w.breakables.find((b) => Math.abs(b.pos.y - R.y) < 0.01 && Math.abs(b.pos.x - R.crate[0]) < 0.1);
  ok(!!red && red.tone === 'red', 'a red crate sits on the roof');
  ok(map.lootPoints.filter((l) => Math.abs(l.pos.y - R.y) < 0.01).length >= 2, 'loot spots on the roof');
  // the shop inside still works (the roof slab is above the ceiling)
  ok(isFree(v3(57.5, 0.01, 36.3), PLAYER.radius, PLAYER.height, map.boxes), 'inside the shop still free');
}

// ---------- repair garage: office roof + hall roof
{
  const g = map.garage!, R = g.roofs;
  const steps: [number, number, number][] = [[75.65, -9.85, 2], [74.9, -10.6, 2], [76.3, -11.6, 2], [78.5, -13.4, 2], [78.5, -15.9, 1.5], [78.2, -18.6, 2], [75.8, -22.0, 2], [74.3, -22.0, 2], [71.6, -22.0, 2]];
  const { p, ys } = route([74.2, -8.6], steps);
  ok(ys[0] > 0.5 && ys[1] > 0.9 && ys[2] > 1.65 && ys[3] > 2.5, `rims → rims → 4 crushed cars → 6 crushed cars (${ys.slice(0, 4).join(' / ')})`);
  ok(Math.abs(ys[5] - R.office[1]) < 0.06, `onto the office roof (y ${ys[5]})`);
  ok(ys[6] > 4.05 && ys[7] > 4.8, `AC unit → water tank (${ys[6]} / ${ys[7]})`);
  ok(Math.abs(p.pos.y - R.hallSlope(p.pos.x)) < 0.1 && p.pos.x < g.hall.x1, `onto the hall roof (x ${p.pos.x.toFixed(1)}, y ${p.pos.y.toFixed(2)})`);
  // walk over the ridge and back: solid all over (except the holes)
  const r2 = route([74.2, -8.6], [...steps, [64.0, -19.0, 3], [57.0, -19.0, 3], [57.0, -31.5, 3], [68.0, -32.5, 3]]);
  const off = r2.ys.slice(9).map((y, i) => Math.abs(y - R.hallSlope([64, 57, 57, 68][i])));
  ok(off.every((d) => d < 0.12), `roof solid: ridge, west eave, back corner, east (off by ${off.map((d) => d.toFixed(2)).join(' / ')})`);
  // a hole drops you into the hall
  const fall = route([74.2, -8.6], [...steps, [65.0, -25.7, 3]]);
  ok(fall.p.pos.y < 0.2 && fall.p.pos.x > g.hall.x0 && fall.p.pos.x < g.hall.x1, `the hole in the east slope drops you into the hall (y ${fall.p.pos.y.toFixed(2)})`);
  // from the office roof without the tank: the hall roof is too high
  const noTank = route([74.2, -8.6], [...steps.slice(0, 6), [73.6, -19.0, 3]]);
  ok(noTank.p.pos.y < 3.7, `from the office roof straight at the hall: too high (y ${noTank.p.pos.y.toFixed(2)})`);
  // the 4-car stack alone (no rims) is out of reach from the ground
  const hi = route([76.55, -9.2], [[76.55, -12.0, 3]]);
  ok(hi.p.pos.y < 0.2, `the car stack can't be jumped from the ground (y ${hi.p.pos.y.toFixed(2)})`);
  // the office door + the front of the bays stay free
  ok([75.3, 69, 59].every((x) => isFree(v3(x, 0.01, -15.6), PLAYER.radius, PLAYER.height, map.boxes)), 'office door + bay fronts still free');
  const w = new World(map, 5);
  const red = w.breakables.find((b) => Math.abs(b.pos.x - R.crate[0]) < 0.1 && Math.abs(b.box.min.y - R.crate[2]) < 0.01);
  ok(!!red && red.tone === 'red', 'red crate on the hall roof platform');
  ok(map.lootPoints.some((l) => Math.abs(l.pos.y - R.office[1]) < 0.01 && l.pos.x > 76), 'loot spot on the office roof');
}

// ---------- v1.185.0: main warehouse roof — two routes, west + east wall
{
  const Wz = map.zones.warehouse, RY = Wz.max.y + 0.35, U = map.whProps!.units;
  const side = (dir: number) => U.filter((u) => u.dir === dir).sort((a, b) => a.y0 - b.y0);
  for (const dir of [-1, 1]) {
    const us = side(dir), wall = us[0].wall, ux = (us[0].x0 + us[0].x1) / 2, z0 = us[0].z0 - 1.65;
    const cx = wall + dir * 0.6, out = wall + dir * 3;
    const steps: [number, number, number][] = [[cx, z0 - 0.1, 2], [cx, z0 + 1, 2], ...us.map((u): [number, number, number] => [ux, (u.z0 + u.z1) / 2, 2]), [wall - dir * 3, (us[5].z0 + us[5].z1) / 2, 2.5]];
    const { p, ys } = route([out, z0 - 2], steps);
    ok(ys[1] > 1.65 && us.every((u, i) => ys[i + 2] > u.y1 - 0.06), `${dir < 0 ? 'west' : 'east'}: crates → 6 wall units (${ys.slice(0, 8).join(' / ')})`);
    ok(Math.abs(p.pos.y - RY) < 0.4 && (dir < 0 ? p.pos.x > Wz.min.x : p.pos.x < Wz.max.x), `${dir < 0 ? 'west' : 'east'}: onto the roof (y ${p.pos.y.toFixed(2)}, x ${p.pos.x.toFixed(1)})`);
    const skip = route([out, z0 - 2], [[ux, (us[0].z0 + us[0].z1) / 2 + 0.6, 3], [ux, (us[1].z0 + us[1].z1) / 2, 3]]);
    ok(skip.p.pos.y < 1, `${dir < 0 ? 'west' : 'east'}: without the crates the units are out of reach (y ${skip.p.pos.y.toFixed(2)})`);
  }
  ok(U.length === 12 && U.every((u) => u.y0 > PLAYER.height + 0.1), '12 wall units, all above head height');
  // the roof is solid all over
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
  let solid = true;
  for (const [x, z] of [[-15, -20], [0, 0], [15, 10], [-18, 12], [18, -24]]) {
    p.pos = v3(x, RY + 1, z); p.prevPos = { ...p.pos }; p.vel = v3(0, 0, 0);
    for (let t = 0; t < 1.2; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
    if (p.pos.y < RY - 0.6) solid = false;
  }
  ok(solid, 'warehouse roof solid all over');
  ok(w.breakables.filter((b) => b.pos.y > Wz.max.y).length >= 3, 'loot boxes on the warehouse roof');
}

// ---------- v1.185.0: petrol station canopy is solid
{
  const c = map.crash!, cy = c.canopy.y + 0.75;
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
  const ys: number[] = [];
  for (const [x, z] of [[57.5, 20.5], [62, 24], [64.5, 27.5], [58, 27.5]]) {
    p.pos = v3(x, cy + 0.6, z); p.prevPos = { ...p.pos }; p.vel = v3(0, 0, 0);
    for (let t = 0; t < 1.2; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
    ys.push(+p.pos.y.toFixed(2));
  }
  ok(ys.every((y) => Math.abs(y - cy) < 0.05), `canopy solid (${ys.join(' / ')})`);
  ok(isFree(v3(60, 0.01, 23.5), PLAYER.radius, PLAYER.height, map.boxes), 'under the canopy you can still walk');
  ok(w.breakables.some((b) => Math.abs(b.pos.y - cy) < 0.01 && b.tone === 'red'), 'red crate on the canopy');
}

// ---------- v1.185.0: no loot boxes loose in the open map
{
  const w = new World(map, 3), m = map;
  const inA = (a: { min: { x: number; z: number }; max: { x: number; z: number } } | undefined, x: number, z: number, e = 2) => !!a && x > a.min.x - e && x < a.max.x + e && z > a.min.z - e && z < a.max.z + e;
  const areas = [m.zones.warehouse, m.crash?.area, m.garage?.area, m.military?.area, m.construction?.area, m.heli?.area, m.depot?.area, m.depot2?.area];
  const yards = [m.depot, m.depot2].filter(Boolean).map((d) => { const [x0, z0, x1, z1] = d!.yard as unknown as number[]; return { min: { x: x0, z: z0 }, max: { x: x1, z: z1 } }; });
  const loose = w.breakables.filter((b) => ![...areas, ...yards].some((a) => inA(a as never, b.pos.x, b.pos.z)));
  ok(loose.length === 0, `no loot boxes in the open (${loose.map((b) => `${b.pos.x.toFixed(0)}/${b.pos.z.toFixed(0)}`).join(' ')})`);
}
