// Room culling (render/warehouse/cells.ts) must be CONSERVATIVE: whenever the collision geometry gives a clear
// line of sight from the camera to an object, the culling has to say "visible" (otherwise enemies would pop out
// of nowhere). Run: npx tsx tests/cells.test.ts
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { isFree } from '../src/sim/physics';
import { v3, type V3 } from '../src/sim/math';
import { WarehouseCells } from '../src/render/warehouse/cells';

const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), Z = map.zones, cells = new WarehouseCells(map), w = new World(map, 4);

// cell classification
ok(cells.cellOf({ x: 0, z: -20 }) === 'shop', 'shop floor is the shop cell');
ok(cells.cellOf({ x: -10, z: 0 }) === 'storage', 'restricted storage is the storage cell');
ok(cells.cellOf({ x: 14, z: 14 }) === 'chamber', 'boss chamber is the chamber cell');
ok(cells.cellOf({ x: 18.8, z: 4 }) === 'tunnel', 'container tunnel is the tunnel cell');
ok(cells.cellOf({ x: 6.42, z: 12 }) === 'ramp', 'exit container is the ramp cell');
ok(cells.cellOf({ x: 0, z: -40 }) === 'out' && cells.cellOf({ x: (Z.doorS.min.x + Z.doorS.max.x) / 2, z: Z.doorS.min.z + 0.2 }) === 'out', 'outside + doorway are the out cell');
ok(!cells.dynamicVisible('out', { x: 0, y: 1.6, z: -40 }, 'chamber', { x: 14, y: 1, z: 14 }), 'the chamber is culled from outside');
ok(!cells.dynamicVisible('shop', { x: 0, y: 1.6, z: -20 }, 'storage', { x: -10, y: 1, z: 0 }), 'storage is culled from the shop floor');
ok(cells.dynamicVisible('shop', { x: -21, y: 4.8, z: -8 }, 'storage', { x: -10, y: 1, z: 0 }), 'storage is drawn from the stair platform (window)');

ok(cells.staticVisible('out').storage && cells.staticVisible('out').shop, 'from a doorway the shop AND the storage ceiling seen through the window are drawn (no holes)');
for (const c of ['out', 'shop', 'storage', 'tunnel'] as const) ok(cells.staticVisible(c).storage && cells.staticVisible(c).shop || c === 'tunnel', `window: shop + storage both drawn from ${c}`);

// random eyes (ground, stair platform) × random targets in and around the warehouse: no visible thing may be culled
let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const free = (x: number, y: number, z: number) => isFree(v3(x, y + 0.02, z), 0.3, 1.8, map.boxes);
const eyes: V3[] = [], targets: V3[] = [];
while (eyes.length < 900) {
  const x = -40 + rnd() * 80, z = -45 + rnd() * 80;
  if (free(x, 0, z)) eyes.push(v3(x, 1.62, z));
}
for (let x = Z.shop.min.x + 0.3; x < -19.8; x += 0.8) for (let z = -9.3; z < -6.3; z += 0.8) if (free(x, 3.2, z)) eyes.push(v3(x, 4.82, z));
while (targets.length < 700) {
  const x = -35 + rnd() * 70, z = -40 + rnd() * 70;
  if (free(x, 0, z)) for (const y of [0.4, 1.0, 1.9]) targets.push(v3(x, y, z));
}
let checks = 0, visible = 0, culled = 0, wrong = 0, example = '';
for (const e of eyes) {
  const ec = cells.cellOf(e);
  for (const t of targets) {
    if (Math.hypot(e.x - t.x, e.z - t.z) > 70) continue;
    checks++;
    const tc = cells.cellOf(t), drawn = cells.dynamicVisible(ec, e, tc, t);
    if (!drawn) culled++;
    if (!w.ai.los(e, t)) continue;
    visible++;
    if (!drawn || !cells.staticVisible(ec)[tc]) { wrong++; if (!example) example = `${ec} (${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)}) → ${tc} (${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)})`; }
  }
}
ok(wrong === 0, `nothing with a clear line of sight is culled (${checks} pairs, ${visible} visible, ${culled} culled)${wrong ? ` — ${wrong} wrong, e.g. ${example}` : ''}`);
ok(culled > checks * 0.25, `room culling actually hides a good share of the pairs (${Math.round((culled / checks) * 100)}%)`);
