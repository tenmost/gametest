// v1.150.0: crate steps in front of the garage — a player can climb them and jump over the front fence.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { v3 } from '../src/sim/math';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
for (const x of [61.3, 73.6]) {
  const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
  p.pos = v3(x - 1.15, 0, -9.5); p.prevPos = { ...p.pos };
  let maxY = 0;
  const go = (tx: number, tz: number, secs: number) => { for (let t = 0; t < secs; t += SIM_DT) { w.step(SIM_DT, new Map([[1, cmd(Math.atan2(tx - p.pos.x, tz - p.pos.z), Math.hypot(tx - p.pos.x, tz - p.pos.z) > 0.2 ? 1 : 0, Math.round(t / SIM_DT) % 2 ? 2 : 0)]])); maxY = Math.max(maxY, p.pos.y); } };
  go(x - 1.15, -7.15, 2); const y1 = p.pos.y;
  go(x, -6.85, 2); const y2 = p.pos.y;
  go(x, -3.5, 3);
  for (let t = 0; t < 1; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
  ok(p.pos.z < -6, `v1.219.0 x ${x}: the garage climb is gone — the locked yard can't be climbed (low crate (y ${y1.toFixed(2)}) → tall crate (${y2.toFixed(2)}) → over the fence (z ${p.pos.z.toFixed(1)}, y ${p.pos.y.toFixed(2)})`);
  // without the crates the fence stops you
  const w2 = new World(map, 3); w2.ai.enemies.length = 0; const q = w2.addPlayer(1)!; q.pos = v3(x - 2.6, 0, -8); q.prevPos = { ...q.pos };
  for (let t = 0; t < 3; t += SIM_DT) w2.step(SIM_DT, new Map([[1, cmd(0, 1, Math.round(t / SIM_DT) % 2 ? 2 : 0)]]));
  ok(q.pos.z < -6, `x ${x - 2.6}: jumping straight at the fence does not get you over (z ${q.pos.z.toFixed(1)})`);
}
// v1.154.0: the same crate steps at Warehouse 1 + 2 — outside the north fence (in) and inside the south fence (out)
for (const d of [map.depot, map.depot2]) {
  const [ox, oz] = d.off ?? [0, 0], fz1 = d.yard[3], fz0 = d.yard[1];
  // v1.219.0: Warehouse 1 is locked — only the way OUT over its south fence is left
  for (const [x, zT, dir] of ([[-70.0 + ox, fz1 + 0.91, -1], [-60.0 + ox, fz0 + 0.91, -1]] as [number, number, number][]).filter((_, i) => d !== map.depot || i === 1)) {
    const w = new World(map, 3); w.ai.enemies.length = 0; const p = w.addPlayer(1)!;
    const zL = zT + 0.3, zA = zT + 1.6; // approach from the far side of the low crate
    p.pos = v3(x - 1.15, 0, zA); p.prevPos = { ...p.pos };
    const go = (tx: number, tz: number, secs: number) => { for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(Math.atan2(tx - p.pos.x, tz - p.pos.z), Math.hypot(tx - p.pos.x, tz - p.pos.z) > 0.2 ? 1 : 0, Math.round(t / SIM_DT) % 2 ? 2 : 0)]])); };
    go(x - 1.15, zL, 2); const y1 = p.pos.y; go(x, zT, 2); const y2 = p.pos.y; go(x, zT + dir * 3.2, 3);
    for (let t = 0; t < 1; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(0, 0, 0)]]));
    const fence = zT - 0.91;
    ok(y1 > 0.7 && y2 > 1.4 && p.pos.z < fence - 0.3 && p.pos.y < 0.3, `${d.name} x ${x.toFixed(1)}: low crate (${y1.toFixed(2)}) → tall crate (${y2.toFixed(2)}) → over the fence (z ${p.pos.z.toFixed(1)})`);
  }
}
