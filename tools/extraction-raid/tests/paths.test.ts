// Walkability: flood-fill on a 0.5 m grid (standing player, no jumping).
import { buildRaidMap, type Box } from '../src/sim/mapData';
import { BoxGrid, isFree } from '../src/sim/physics';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
const C = 0.5, W = map.size.w, D = map.size.d, NX = Math.ceil(W / C), NZ = Math.ceil(D / C);
const idx = (i: number, j: number) => j * NX + i;
const toCell = (x: number, z: number) => [Math.floor((x + W / 2) / C), Math.floor((z + D / 2) / C)];
function walkable(extra: Box[] = []) {
  const grid = new BoxGrid([...map.boxes, ...extra]);
  const ok = new Uint8Array(NX * NZ);
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const x = -W / 2 + (i + 0.5) * C, z = -D / 2 + (j + 0.5) * C;
    ok[idx(i, j)] = isFree({ x, y: 0.02, z }, 0.3, 1.8, grid.near(x - 1, z - 1, x + 1, z + 1)) ? 1 : 0;
  }
  return ok;
}
function flood(w: Uint8Array, x: number, z: number) {
  const seen = new Uint8Array(NX * NZ), q: number[] = [];
  const [si, sj] = toCell(x, z); seen[idx(si, sj)] = 1; q.push(idx(si, sj));
  while (q.length) {
    const c = q.pop()!, i = c % NX, j = (c / NX) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj;
      if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
      const k = idx(a, b);
      if (!seen[k] && w[k]) { seen[k] = 1; q.push(k); }
    }
  }
  return seen;
}
const reachesRect = (seen: Uint8Array, min: { x: number; z: number }, max: { x: number; z: number }) => {
  const [i0, j0] = toCell(min.x, min.z), [i1, j1] = toCell(max.x, max.z);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (seen[idx(i, j)]) return true;
  return false;
};
const base = walkable();
for (const sp of map.spawns) {
  const seen = flood(base, sp.pos.x, sp.pos.z);
  const exits = map.extracts.filter((e) => e.side !== sp.side);
  ok(exits.every((e) => reachesRect(seen, e.min, e.max)), `${sp.name}: can walk to its exits ${exits.map((e) => e.id).join('/')}`);
  ok(map.areas.every((a) => reachesRect(seen, { x: a.min.x + 1, z: a.min.z + 1 }, { x: a.max.x - 1, z: a.max.z - 1 })), `${sp.name}: can walk into every building`);
}
// No single-entry chokepoint: each exit is still reachable with either entrance sealed off.
const S = 0.45, X = (u: number) => (u - 180) * S, Z = (v: number) => (225 - v) * S;
const origin: Record<string, [number, number]> = { A: [56, 49], B: [248, 49], C: [56, 359], D: [248, 359] };
for (const e of map.extracts) {
  const [u, v] = origin[e.id];
  const sealWest: Box = { min: { x: X(u - 2), y: 0, z: Z(v + 43) }, max: { x: X(u + 2), y: 4, z: Z(v + 12) }, kind: 'wall' };
  const sealEast: Box = { min: { x: X(u + 54), y: 0, z: Z(v + 30) }, max: { x: X(u + 58), y: 4, z: Z(v - 1) }, kind: 'wall' };
  const from = map.spawns.find((s) => s.side !== e.side)!;
  for (const [name, seal] of [['west', sealWest], ['east', sealEast]] as const) {
    const seen = flood(walkable([seal]), from.pos.x, from.pos.z);
    ok(reachesRect(seen, e.min, e.max), `exit ${e.id} still reachable with its ${name} entrance blocked`);
  }
}
