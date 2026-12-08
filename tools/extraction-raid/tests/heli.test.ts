// v1.148.0 (Dainis): exit D moved in front of the tunnel (same spot as B, not drawn), the crashed helicopter lies in
// the south field where D was, and the three grey/FBI SUVs are tanks.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { isFree } from '../src/sim/physics';
import { v3 } from '../src/sim/math';
import { FRONT, REAR, poseXf } from '../src/sim/heliCrash';
import { vehicleBoxes } from '../src/sim/district';
import { ITEMS } from '../src/sim/items';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), H = map.heli!;
const hit = (a: { min: any; max: any }, b: { min: any; max: any }, m = 0.01) => a.max.x > b.min.x + m && a.min.x < b.max.x - m && a.max.z > b.min.z + m && a.min.z < b.max.z - m && a.max.y > b.min.y + m && a.min.y < b.max.y - m;

// ---- exit D: at the tunnel with B, bunker-key, not drawn; north spawns use it
{
  const B = map.extracts.find((e) => e.id === 'B')!, D = map.extracts.find((e) => e.id === 'D')!;
  ok(!!D && D.hidden === true && D.type === 'bunker' && D.side === 'south', 'exit D exists, bunker key, hidden, for the north spawns');
  ok(D.min.x === B.min.x && D.max.x === B.max.x && D.min.z === B.min.z && D.max.z === B.max.z, 'D is the same spot as B (in front of the tunnel)');
  ok(map.extracts.every((e) => e.min.z > -40), 'no exit left in the south field');
  const w = new World(map, 5), n = w.addPlayer(1, map.spawns.find((s) => s.side === 'north')!.slot), s = w.addPlayer(2, map.spawns.find((s) => s.side === 'south')!.slot);
  ok(w.allowedExtracts(n).map((e) => e.id).join() === 'D,E' && w.allowedExtracts(s).map((e) => e.id).join() === 'B,E', 'north → D, south → B (both at the tunnel), everyone → E');
}

// ---- the wreck: inside its field, clear of the court, shelter, paths' ends and spawns; sits in the ground
{
  ok(H.boxes.every((b) => b.min.x >= H.area.min.x - 0.5 && b.max.x <= H.area.max.x + 0.5 && b.min.z >= H.area.min.z - 0.5 && b.max.z <= H.area.max.z + 0.5), `all ${H.boxes.length} wreck boxes inside the field`);
  const own = new Set([...H.boxes, ...map.containers.map((c) => c.box)]);
  const cut = map.boxes.filter((b) => !own.has(b) && b.kind !== 'floor' && b.kind !== 'hidden' && b.kind !== 'foliage' && H.boxes.some((h) => hit(h, b)));
  ok(cut.length === 0, `the wreck touches nothing else on the map (${cut.length})`);
  ok(map.spawns.every((sp) => Math.hypot(sp.pos.x - (H.area.min.x + H.area.max.x) / 2, sp.pos.z - (H.area.min.z + H.area.max.z) / 2) > 18), 'well away from every spawn');
  for (const [name, pose, parts] of [['cockpit half', H.front, FRONT], ['tail half', H.rear, REAR]] as const) {
    const f = poseXf(pose); let lo = Infinity, hi = -Infinity;
    for (const L of parts) for (const s of L.secs) for (const [x, y] of [[L.dx - s.w, s.yb + s.rb], [L.dx + s.w, s.yb + s.rb], [L.dx - s.w + s.rb, s.yb], [L.dx + s.w - s.rb, s.yb], [L.dx - s.w, s.yt - s.rt], [L.dx + s.w, s.yt - s.rt], [L.dx, s.yt]]) { const p = f(x, y, s.z); lo = Math.min(lo, p.y); hi = Math.max(hi, p.y); }
    ok(lo < 0.05 && lo > -0.5 && hi > 3, `${name} rests on (and slightly in) the ground (lowest ${lo.toFixed(2)} m, top ${hi.toFixed(1)} m)`);
  }
  ok(H.blades.length >= 5 && H.hubs.length === 2, `rotors lie in the grass: ${H.blades.length} blades, ${H.hubs.length} hubs`);
}

// ---- cargo: army crates (cover) + breakable crates with armour; reachable; fires burn
{
  const cases = map.containers.filter((c) => c.source === 'cargo');
  ok(cases.length === 5 && cases.filter((c) => c.tier === 'high').length === 2, `5 breakable cargo crates (2 red, 3 yellow)`);
  const w = new World(map, 2), home = map.spawns.find((s) => s.side === 'south')!.pos;
  const bad: string[] = [];
  for (const c of [...cases.map((q) => ({ x: q.pos.x, z: q.pos.z })), ...H.crates.filter((q) => q.y === 0)]) {
    let stand = 0;
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2, r = 1.25, s = v3(c.x + Math.cos(a) * r, 0.05, c.z + Math.sin(a) * r); if (isFree(s, 0.3, 1.75, map.boxes) && w.ai.nav.connected(home, s)) stand++; }
    if (!stand) bad.push(`${c.x},${c.z}`);
  }
  ok(!bad.length, `every crate can be walked up to (${bad.join(' ') || 'all'})`);
  let armour = 0, other = 0;
  for (let seed = 1; seed <= 30; seed++) { const W = new World(map, seed);
    for (const b of W.breakables.filter((q) => cases.some((c) => c.box === q.box))) for (const it of b.items) { const k = ITEMS[it.def]?.category; if (k === 'armor' || k === 'helmet') armour++; else if (k === 'weapon') other++; } }
  ok(armour > 100 && other === 0, `cargo crates hold armour + helmets only (${armour} pieces in 30 raids, ${other} weapons)`);
  ok(H.fires.length >= 4 && H.fires.some((f) => f.noBurn && (f.y ?? 0) > 2), `${H.fires.length} fires, one up on the burning engine`);
  const fw = new World(map, 1), g = H.fires.find((f) => !f.noBurn)!;
  ok(fw.inFire(v3(g.x, 0, g.z)) && !fw.inFire(v3(g.x + g.r + 0.3, 0, g.z)), 'the ground fires hurt, a step away does not');
}

// ---- tanks: no SUVs left, three tanks (+ the outpost's), solid hull + turret, touching nothing
{
  const vs = [...map.district.vehicles, ...map.crash.vehicles];
  ok(vs.filter((v) => v.kind === 'suv').every((v) => v.fbi) && vs.filter((v) => v.kind === 'tank').length === 3, 'the grey SUV + the two old FBI SUVs are tanks; the only SUVs left are the new FBI ones');
  const bad: string[] = [];
  for (const v of vs.filter((q) => q.kind === 'tank')) {
    const own = vehicleBoxes(v);
    ok(own.some((b) => b.min.y >= 1.5 && b.max.y > 2.3), `tank at ${v.x.toFixed(1)},${v.z.toFixed(1)}: turret is solid`);
    const mine = map.boxes.filter((b) => own.some((o) => o.min.x === b.min.x && o.min.z === b.min.z && o.max.y === b.max.y));
    const near = map.boxes.filter((b) => !mine.includes(b) && b.kind !== 'floor' && b.kind !== 'hidden' && b.kind !== 'foliage' && own.some((o) => hit(o, b)));
    if (near.length) bad.push(`${v.x},${v.z}: ${near.map((b) => `${b.kind} ${b.min.x.toFixed(1)},${b.min.z.toFixed(1)}..${b.max.x.toFixed(1)},${b.max.z.toFixed(1)} y${b.min.y.toFixed(1)}-${b.max.y.toFixed(1)}`).join(',')}`);
  }
  ok(!bad.length, `tanks touch nothing (${bad.join(' · ') || 'ok'})`);
}
