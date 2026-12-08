// v1.183.1 (Dainis: "arrows stop in mid-air at the shelves in the factory"): storage racks block walking but shots only
// hit the drawn uprights + shelves; through the open gaps they fly on.
import { World } from '../src/sim/World';
import { buildFactoryMap, factorySpec } from '../src/sim/factory';
import { buildRaidMap } from '../src/sim/mapData';
import { isFree } from '../src/sim/physics';
import { rackShot } from '../src/sim/rack';
import { v3 } from '../src/sim/math';

let fails = 0;
const ok = (c: boolean, m: string) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };

function shoot(w: World, from: [number, number, number], to: [number, number, number]) {
  const d = v3(to[0] - from[0], to[1] - from[1], to[2] - from[2]), L = Math.hypot(d.x, d.y, d.z), sp = 60;
  w.spawnArrow(999, v3(...from), v3(d.x / L * sp, d.y / L * sp, d.z / L * sp), 0, 'arrows', { gravity: 0 });
  const a = w.arrows[w.arrows.length - 1];
  for (let i = 0; i < 120 && !a.stuck && w.arrows.includes(a); i++) w.step(1 / 60, new Map());
  return a;
}

const f = factorySpec();
for (const [ri, r] of f.racks.entries()) {
  const [a, b, c, e, h] = r; const alongZ = e - b > c - a, mid = alongZ ? (b + e) / 2 : (a + c) / 2;
  const gapY = (h * 0.4 + 0.12 + 0.34 + h * 0.75) / 2; // between the 2nd shelf's stock and the 3rd shelf
  const shelfY = h * 0.75 + 0.05;
  const cx = (a + c) / 2, cz = (b + e) / 2;
  for (const [y, through, what] of [[gapY, true, 'gap'], [shelfY, false, 'shelf']] as [number, boolean, string][]) {
    const w = new World(buildFactoryMap(), 5);
    // shoot from the open hall side toward the wall behind the rack
    const from: [number, number, number] = alongZ ? [cx + 4, y, mid] : [mid, y, cz + 4];
    const to: [number, number, number] = alongZ ? [cx - 4, y, mid] : [mid, y, cz - 4];
    const arr = shoot(w, from, to);
    const px = alongZ ? arr.pos.x : arr.pos.z, edge = alongZ ? c : e, start = alongZ ? a : b;
    if (through) ok(!arr.stuck || px < start - 0.05, `rack ${ri}: arrow through the ${what} flies on (stopped at ${px.toFixed(2)}, rack ${start.toFixed(2)}..${edge.toFixed(2)})`);
    else ok(arr.stuck && px >= start - 0.15 && px <= edge + 0.1, `rack ${ri}: arrow into the ${what} sticks in it (${px.toFixed(2)})`);
  }
}
// walking: still solid
{
  const w = new World(buildFactoryMap(), 5); const r = f.racks[1];
  ok(!isFree(v3((r[0] + r[2]) / 2, 0, (r[1] + r[3]) / 2), 0.3, 1.8, w.map.boxes), 'factory rack still blocks walking');
}
// every kit rack on the main map has shot parts
{
  const m = buildRaidMap();
  const racks = m.boxes.filter((b) => b.shot);
  ok(racks.length >= 15, `main map racks with shot parts: ${racks.length}`);
  ok(rackShot([0, 0, 1, 4, 2.5]).length === 8, 'rack = 4 uprights + 4 shelves');
}
console.log(fails ? `${fails} FAILED` : 'all ok'); process.exit(fails ? 1 : 0);
