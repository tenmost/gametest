// City vegetation + street furniture (v1.125.0): trees in three designs, benches, bins, rocks, bushes and plants in
// natural groups along the roads and around the warehouses. Checks: enough of each; only next to roads / buildings
// (the empty fields + exits stay empty); nothing on a road, pavement, driveway or exit; trunks, benches, bins and
// big rocks are solid (walk + arrows), bushes / plants are not; a big rock hides a crouching player; every solid
// item stays reachable on foot (AI nav) and nothing blocks a spawn.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT, PLAYER } from '../src/sim/config';
import { v3 } from '../src/sim/math';
import { isFree } from '../src/sim/physics';
import { treeShape, treeBoxes, benchBoxes, binBox, rockBox, rockRadii } from '../src/sim/vegetation';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), V = map.vegetation, D = map.district;
const kinds = (k: string) => V.trees.filter((t) => t.kind === k).length;
ok(V.trees.length >= 24 && kinds('street') >= 8 && kinds('curved') >= 3 && kinds('split') >= 3,
  `trees: ${V.trees.length} (street ${kinds('street')}, curved ${kinds('curved')}, split ${kinds('split')})`);
ok(V.benches.length >= 6 && V.bins.length >= 6, `benches ${V.benches.length}, bins ${V.bins.length}`);
const big = V.rocks.filter((r) => r.size === 'big');
ok(big.length >= 4 && V.bushes.length >= 30 && V.tufts.length >= 50, `rocks ${V.rocks.length} (big ${big.length}), bushes ${V.bushes.length}, plants ${V.tufts.length}`);

// ---- only beside the roads / around the buildings: every item is close to a pavement or a warehouse
type R = [number, number, number, number];
const dist = (r: R, x: number, z: number) => Math.hypot(Math.max(r[0] - x, 0, x - r[2]), Math.max(r[1] - z, 0, z - r[3]));
const near: R[] = [...D.walks, ...D.road.rects, map.depot.yard, map.depot2.yard,
  [map.zones.warehouse.min.x, map.zones.warehouse.min.z, map.zones.warehouse.max.x, map.zones.warehouse.max.z]];
// roadside groups only (the natural outskirts have their own rules: tests/outskirts.test.ts)
const all: [string, number, number][] = [...V.trees.filter((t) => !t.nat).map((t) => ['tree', t.x, t.z] as [string, number, number]), ...V.benches.filter((b) => !b.nat).map((b) => ['bench', b.x, b.z] as [string, number, number]),
  ...V.bins.filter((b) => !b.nat).map((b) => ['bin', b.x, b.z] as [string, number, number]), ...V.rocks.filter((b) => !b.nat).map((b) => ['rock', b.x, b.z] as [string, number, number]),
  ...V.bushes.filter((b) => !b.nat).map((b) => ['bush', b.x, b.z] as [string, number, number]), ...V.tufts.filter((b) => !b.nat).map((b) => ['plant', b.x, b.z] as [string, number, number])];
const far = all.filter(([, x, z]) => Math.min(...near.map((r) => dist(r, x, z))) > 10);
ok(far.length === 0, `everything stands within 10 m of a pavement, road or warehouse (${far.length} far) ${far.slice(0, 4).map((f) => f.join(' ')).join('; ')}`);
const inExit = all.filter(([, x, z]) => map.extracts.some((e) => x > e.min.x - 6 && x < e.max.x + 6 && z > e.min.z - 6 && z < e.max.z + 6));
ok(inExit.length === 0, `nothing in or next to the exits (${inExit.length}) ${inExit.map((f) => f.join(" ")).join("; ")}`);
const north = all.filter(([, x, z]) => z > 58), south = all.filter(([, x, z]) => z < -64);
ok(north.length === 0 && south.length === 0, `roadside groups stay out of the north + south fields (${north.length} / ${south.length})`);

// ---- nothing on a road, a pavement, a driveway or the car park
const solidItems: { what: string; b: any }[] = [
  ...V.trees.flatMap((t) => treeBoxes(t).map((b) => ({ what: 'trunk', b }))), ...V.benches.flatMap((b) => benchBoxes(b).map((x) => ({ what: 'bench', b: x }))),
  ...V.bins.map((b) => ({ what: 'bin', b: binBox(b) })), ...V.rocks.map((r) => rockBox(r)).filter(Boolean).map((b) => ({ what: 'rock', b }))];
const flat: R[] = [...D.road.rects, ...D.road.entries, ...D.walks, D.lot];
const onRoad = solidItems.filter(({ b }) => flat.some((r) => b.max.x > r[0] && b.min.x < r[2] && b.max.z > r[1] && b.min.z < r[3]));
ok(onRoad.length === 0, `no trunk / bench / bin / rock on a road, pavement, driveway or the car park (${onRoad.length})`);
const plantsOnRoad = all.filter(([w, x, z]) => (w === 'bush' || w === 'plant') && flat.some((r) => x > r[0] && x < r[2] && z > r[1] && z < r[3]));
ok(plantsOnRoad.length === 0, `no bush or plant grows on the asphalt / paving (${plantsOnRoad.length})`);
ok(solidItems.every(({ b }) => map.boxes.includes(b) || map.boxes.some((m) => m.min.x === b.min.x && m.min.z === b.min.z && m.max.y === b.max.y)), 'every solid item is in the collision boxes');
ok(map.spawns.every((s) => isFree(v3(s.pos.x, 0.05, s.pos.z), 0.6, 1.8, map.boxes)), 'every spawn stays free');

// ---- solid trunks + furniture, soft plants
const quiet = () => { const w = new World(map, 3); w.ai.enemies.length = 0; return w; };
let seq = 1;
const cmd = (yaw: number, mz: number, buttons = 0) => ({ seq: ++seq, moveX: 0, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
const walkInto = (x: number, z: number, from: number) => {
  const w = quiet(), p = w.addPlayer(1)!, a = from;
  p.pos = v3(x + Math.sin(a) * 4, 0, z + Math.cos(a) * 4); p.prevPos = { ...p.pos };
  for (let t = 0; t < 3; t += SIM_DT) w.step(SIM_DT, new Map([[1, cmd(a + Math.PI, 1)]]));
  return Math.hypot(p.pos.x - x, p.pos.z - z);
};
const tTree = V.trees.find((t) => t.kind === 'split')!, tStreet = V.trees.find((t) => t.kind === 'street')!;
// approach from the side with the most free ground (other items of the group stand on the other sides)
const freeSide = (x: number, z: number) => [0, 1, 2, 3, 4, 5, 6, 7].map((k) => k * Math.PI / 4)
  .find((a) => [1.6, 2.4, 3.2, 4].every((d) => isFree(v3(x + Math.sin(a) * d, 0.05, z + Math.cos(a) * d), 0.35, 1.8, map.boxes))) ?? 0;
for (const [name, t, r] of [['big split tree', tTree, 0.4], ['street tree', tStreet, 0.15]] as const) {
  const d = walkInto(t.x, t.z, freeSide(t.x, t.z));
  ok(d > r, `you can't walk through the ${name}'s trunk (stopped ${d.toFixed(2)} m from its middle)`);
}
const bn = V.benches[0], bi = V.bins[0], rk = big[0];
ok(walkInto(bn.x, bn.z, freeSide(bn.x, bn.z)) > 0.2, 'a bench is solid');
ok(walkInto(bi.x, bi.z, freeSide(bi.x, bi.z)) > 0.25, 'a bin is solid');
ok(walkInto(rk.x, rk.z, freeSide(rk.x, rk.z)) > 0.5, 'a big rock is solid');
const bu = V.bushes[0];
ok(walkInto(bu.x, bu.z, freeSide(bu.x, bu.z)) < 0.6, 'bushes and plants are soft (you walk into them)');

// ---- an arrow at a trunk stops there
{
  const w = quiet(), a = freeSide(tTree.x, tTree.z), sx = tTree.x + Math.sin(a) * 6, sz = tTree.z + Math.cos(a) * 6;
  const dir = v3(-Math.sin(a), 0, -Math.cos(a));
  w.spawnArrow(99, v3(sx, 1.2, sz), v3(dir.x * 40, 0, dir.z * 40), 10);
  let most = 0;
  for (let t = 0; t < 1; t += SIM_DT) {
    w.step(SIM_DT, new Map());
    for (const ar of w.arrows) most = Math.max(most, (ar.pos.x - sx) * dir.x + (ar.pos.z - sz) * dir.z);
  }
  ok(most < 6.2, `an arrow shot at the big trunk stops at it (got ${most.toFixed(2)} m of 6)`);
}
// ---- a big rock hides a crouching player
ok(big.every((r) => rockRadii(r)[1] * 0.92 >= PLAYER.crouchHeight * 0.95), `every big rock is about crouch height (${big.map((r) => (rockRadii(r)[1] * 0.92).toFixed(2)).join(', ')} m)`);

// ---- reachable: AI nav can walk up to every bench and big rock, and around every tree
{
  const w = quiet(), nav: any = (w.ai as any).nav;
  const ref = v3(0, 0, -40); // the car park
  if (nav?.connected) {
    const bad = [...V.benches.map((b) => ['bench', b.x, b.z]), ...big.map((r) => ['rock', r.x, r.z]), ...V.trees.map((t) => ['tree', t.x, t.z])].filter(([, x, z]) => {
      // reachable = some walkable spot 2–3 m around it is connected to the car park
      const t0 = V.trees.find((t) => t.x === x && t.z === z && t.kind === 'ancient'), r0 = t0 ? 1.6 * t0.s * 1.62 : 0; // ancient giants: round their wide base
      return ![0, 1, 2, 3, 4, 5, 6, 7].some((k) => [2.2 + r0, 3 + r0, 4.5 + r0].some((d) => {
        const q = v3((x as number) + Math.sin(k * Math.PI / 4) * d, 0, (z as number) + Math.cos(k * Math.PI / 4) * d);
        return isFree(v3(q.x, 0.05, q.z), 0.35, 1.8, map.boxes) && nav.connected(ref, q);
      }));
    });
    ok(bad.length === 0, `AI can reach every bench, big rock and tree (${bad.length} cut off) ${bad.slice(0, 3).map((b) => b.join(' ')).join('; ')}`);
  } else ok(false, 'nav.connected missing');
}
// ---- tree shapes are sane
ok(V.trees.filter((t) => t.kind !== 'fallen').every((t) => { const s = treeShape(t); return s.lumps.every((l) => l.c[1] > 1.5) && s.tubes[0].pts[0][1] < 0; }), 'every canopy sits up in the air and every standing trunk starts in the ground');
