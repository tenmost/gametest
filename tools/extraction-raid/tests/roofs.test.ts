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
    for (let t = 0; t < 0.4; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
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
