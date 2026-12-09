// Cartoon storage depot: walk in through the big door and the back door, nothing overlaps it, AI can path inside.
import { buildRaidMap, openLocks } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { v3 } from '../src/sim/math';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const map = openLocks(buildRaidMap()), D = map.depot, own = new Set(D.boxes);
const hit = (x: number, z: number, y = 1) => map.boxes.some((b) => b.min.x < x && b.max.x > x && b.min.z < z && b.max.z > z && b.min.y < y && b.max.y > y);
const others = map.boxes.filter((b) => !own.has(b) && b.kind !== 'floor' && b.kind !== 'hidden');
const clash = D.boxes.filter((a) => others.some((b) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z && a.min.y < b.max.y && a.max.y > b.min.y));
ok(clash.length === 0, `depot touches nothing else on the map (${clash.length})`);
ok(!hit(D.hall.x1 - 0.2, -30) && !hit(D.hall.x1 + 1, -30) && !hit(-64, -30), 'big east door is open into the hall');
ok(!hit(-65.4, D.hall.z1 - 0.2, 1.2), 'back door is open');
ok(hit(D.hall.x1 - 0.2, -36) && hit(-70, D.hall.z0 + 0.2) && hit(-64, -30, D.hall.eave + 0.15), 'walls + roof are solid');
ok(hit(-60, D.yard[3], 1.8) && hit(D.yard[0], -20, 1.8) && hit(D.yard[2], -40, 1.8), 'fence is solid on every side (1.9 m, too high to jump)');
ok(!hit(D.yard[2], -30, 1), 'gate (east) is open once broken'); ok(hit(-65, D.yard[1], 1), 'v1.219.0: the south side gap is fenced (the chained gate is the only way in)');
const nav = new World(map, 5).ai.nav;
ok(nav.walkableAt(-64, -30) && nav.connected(v3(-45, 0, -30), v3(-64, 0, -30)), 'AI nav: inside walkable + reachable from the road');
ok(nav.connected(v3(-65, 0, -46.3), v3(-64, 0, -30)), 'AI nav: reachable from the corridor along the construction site');
// ---- Warehouse 2: same checks, moved by its offset (local coordinates + off)
{
  const D2 = map.depot2, [ox, oz] = D2.off, own2 = new Set(D2.boxes), X = (x: number) => x + ox, Z = (z: number) => z + oz;
  const others2 = map.boxes.filter((b) => !own2.has(b) && b.kind !== 'floor' && b.kind !== 'hidden');
  const clash2 = D2.boxes.filter((a) => others2.some((b) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z && a.min.y < b.max.y && a.max.y > b.min.y));
  ok(clash2.length === 0, `warehouse 2 touches nothing else on the map (${clash2.length})`);
  ok(D2.name === 'WAREHOUSE 2' && map.depot.name === 'WAREHOUSE 1', 'names: WAREHOUSE 1 + WAREHOUSE 2');
  ok(!hit(D2.hall.x1 - 0.2, Z(-30)) && !hit(D2.hall.x1 + 1, Z(-30)) && !hit(X(-60), Z(-30)), 'W2: big east door is open');
  ok(!hit(X(-65.4), D2.hall.z1 - 0.2, 1.2), 'W2: back door is open');
  ok(hit(X(-60), D2.yard[3], 1.8) && hit(D2.yard[0], Z(-20), 1.8) && !hit(D2.yard[2], Z(-30), 1) && !hit(X(-65), D2.yard[1], 1), 'W2: fence solid, gate + side gap open');
  ok(JSON.stringify(D2.local!.crates) !== JSON.stringify(map.depot.crates), 'W2 has its own crate layout');
  const n2 = new World(map, 5).ai.nav;
  ok(n2.walkableAt(X(-60), Z(-30)) && n2.connected(v3(D2.yard[2] + 3, 0, Z(-30)), v3(X(-62), 0, Z(-30))), 'W2 AI nav: hall reachable from outside the gate');
  ok(n2.connected(v3(X(-62), 0, Z(-30)), v3(X(-65.4), 0, D2.hall.z1 + 1)), 'W2 AI nav: hall → back door → yard');
  ok(n2.connected(v3(X(-65), 0, D2.yard[1] - 2), v3(X(-62), 0, Z(-30))), 'W2 AI nav: south gap → hall');
  // nothing sits in the doorways
  const clearRect = (x0: number, z0: number, x1: number, z1: number) => { for (let x = x0; x <= x1; x += 0.25) for (let z = z0; z <= z1; z += 0.25) if (hit(x, z, 0.5)) return false; return true; };
  ok(clearRect(X(-59), Z(-31.8), D2.hall.x1 + 2, Z(-28.2)), 'W2: path in front of the big door is clear');
  ok(clearRect(X(-66), Z(-26), X(-64.8), D2.hall.z1 + 1), 'W2: path to the back door is clear');
  // every crate rests on the floor or on a crate
  const L2 = D2.local!;
  ok(L2.crates.every((c) => c.y < 0.01 || L2.crates.some((o) => o !== c && Math.abs(o.y + o.s - c.y) < 0.01 && Math.abs(o.x - c.x) < o.s / 2 && Math.abs(o.z - c.z) < o.s / 2)), 'W2: stacked crates sit on crates');
}
process.exit(fails ? 1 : 0);
