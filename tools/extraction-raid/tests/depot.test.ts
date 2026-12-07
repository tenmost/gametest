// Cartoon storage depot: walk in through the big door and the back door, nothing overlaps it, AI can path inside.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { v3 } from '../src/sim/math';
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
const map = buildRaidMap(), D = map.depot, own = new Set(D.boxes);
const hit = (x: number, z: number, y = 1) => map.boxes.some((b) => b.min.x < x && b.max.x > x && b.min.z < z && b.max.z > z && b.min.y < y && b.max.y > y);
const others = map.boxes.filter((b) => !own.has(b) && b.kind !== 'floor' && b.kind !== 'hidden');
const clash = D.boxes.filter((a) => others.some((b) => a.min.x < b.max.x && a.max.x > b.min.x && a.min.z < b.max.z && a.max.z > b.min.z && a.min.y < b.max.y && a.max.y > b.min.y));
ok(clash.length === 0, `depot touches nothing else on the map (${clash.length})`);
ok(!hit(D.hall.x1 - 0.2, -30) && !hit(D.hall.x1 + 1, -30) && !hit(-64, -30), 'big east door is open into the hall');
ok(!hit(-65.4, D.hall.z1 - 0.2, 1.2), 'back door is open');
ok(hit(D.hall.x1 - 0.2, -36) && hit(-70, D.hall.z0 + 0.2) && hit(-64, -30, D.hall.eave + 0.15), 'walls + roof are solid');
ok(hit(-60, D.yard[3], 1.8) && hit(D.yard[0], -20, 1.8) && hit(D.yard[2], -40, 1.8), 'fence is solid on every side (1.9 m, too high to jump)');
ok(!hit(D.yard[2], -30, 1) && !hit(-65, D.yard[1], 1), 'gate (east) and side gap (south) are open');
const nav = new World(map, 5).ai.nav;
ok(nav.walkableAt(-64, -30) && nav.connected(v3(-45, 0, -30), v3(-64, 0, -30)), 'AI nav: inside walkable + reachable from the road');
ok(nav.connected(v3(-65, 0, -50), v3(-64, 0, -30)), 'AI nav: reachable through the south gap too');
process.exit(fails ? 1 : 0);
