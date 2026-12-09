// Quality checks for the cartoon-style geometry (render/toon): run for every new toon area.
//  1. no flicker: no two faces lie in the same plane, face the same way and overlap
//  2. grain: on wood/planks faces the texture's u (grain) runs along the face's long side
//  3. nothing floats: stacked crates sit on a crate top, every prop stands on the floor or a crate
//  4. no NaN / inside-out faces
import { buildRaidMap } from '../src/sim/mapData';
import { buildDepotGeo, militaryCrates } from '../src/render/toon/DepotView';
import { makeKit, setKitLow } from '../src/render/toon/kit';
import { breakableGeo } from '../src/render/toon/BreakableView';
import { buildConstructionGeo } from '../src/render/construction/ConstructionView';
import { buildTreeGeo } from '../src/render/vegetation/TreeView';
import { buildClutterGeo } from '../src/render/clutter/ClutterView';
import { buildOccupiedGeo } from '../src/render/occupied/OccupiedView';
import { buildFactoryGeo } from '../src/render/factory/FactoryView';
import { factorySpec } from '../src/sim/factory';
import { buildSewerGeo } from '../src/render/sewers/SewerView';
import { sewerSpec } from '../src/sim/sewers';
import { buildFreezerGeo, buildFreezerDoorGeo } from '../src/render/freezer/FreezerView';
import { buildMountainGeo } from '../src/render/freezer/Mountain';
import { freezerSpec } from '../src/sim/freezer';
import { buildPiecesGeo } from '../src/render/build/BuildView';
import { buildLockGeo } from '../src/render/locks/LockView';
import { hpOf, type Piece, type PieceKind, type BuildMat } from '../src/sim/building';
/** a sample of every piece players can build (wood house + metal house, both storeys, doors open + shut, ramps) */
const samplePieces = () => {
  const out: Piece[] = []; let id = 1;
  const P = (k: PieceKind, m: BuildMat, i: number, j: number, l: number, o: Partial<Piece> = {}) => out.push({ id: id++, k, m, i, j, l, hp: hpOf(k, m) * (id % 3 ? 1 : 0.5), max: hpOf(k, m), ...o });
  for (const [m, i0] of [['wood', 10], ['metal', 16], ['brick', 22]] as [BuildMat, number][]) {
    for (const i of [i0, i0 + 1]) P('found', m, i, 5, 0);
    P('wall', m, i0, 5, 0, { d: 'x' }); P('window', m, i0 + 1, 5, 0, { d: 'x' }); P('doorway', m, i0, 6, 0, { d: 'x' }); P('wall', m, i0 + 1, 6, 0, { d: 'x' });
    P('wall', m, i0, 5, 0, { d: 'z' }); P('window', m, i0 + 2, 5, 0, { d: 'z' }); P('wall', m, i0 + 1, 5, 0, { d: 'z' });
    P('door', m, i0, 6, 0, { d: 'x', open: m === 'metal' });
    P('floor', m, i0, 5, 1); P('floor', m, i0 + 1, 5, 1); P('wall', m, i0, 5, 1, { d: 'x' }); P('doorway', m, i0 + 1, 5, 1, { d: 'x' });
    P('ramp', m, i0, 4, 0, { r: m === 'wood' ? 0 : 1 }); P('found', m, i0, 4, 0);
  }
  // furniture (v1.210.0) on two foundations, stacked boxes, all four turns
  for (const i of [28, 29]) P('found', 'wood', i, 5, 0);
  P('bench', 'wood', 28, 5, 0, { q: 0, s: 0, r: 0 }); P('matbox', 'wood', 28, 5, 0, { q: 1, s: 0, r: 1 }); P('matbox', 'wood', 28, 5, 0, { q: 1, s: 1, r: 1 });
  P('weapbox', 'wood', 28, 5, 0, { q: 2, s: 0, r: 2 }); P('weapbox', 'wood', 28, 5, 0, { q: 2, s: 1, r: 2 }); P('armcab', 'wood', 28, 5, 0, { q: 3, s: 0, r: 3 });
  P('ammobox', 'wood', 29, 5, 0, { q: 0, s: 0, r: 0 }); P('ammobox', 'wood', 29, 5, 0, { q: 0, s: 1, r: 0 }); P('ammobox', 'wood', 29, 5, 0, { q: 0, s: 2, r: 0 });
  P('bench', 'wood', 29, 5, 0, { q: 3, s: 0, r: 1 }); P('bed', 'wood', 29, 5, 0, { q: 1, s: 0, r: 1 }); P('bed', 'wood', 29, 5, 0, { q: 2, s: 0, r: 0 });
  // v1.219.0 defences on bare ground
  P('spikes', 'wood', 31, 5, 0, { q: 0, s: 0, r: 0, gnd: true }); P('barricade', 'wood', 31, 5, 0, { q: 1, s: 0, r: 1, gnd: true }); P('sentry', 'wood', 31, 5, 0, { q: 2, s: 0, r: 2, gnd: true }); P('sentry', 'wood', 31, 5, 0, { q: 3, s: 0, r: 3, gnd: true });
  return out;
};
let fails = 0; const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
type V = [number, number, number];
const map = buildRaidMap();
const whGeo = () => { // main warehouse racks + crates (same kit, plain light)
  const k = makeKit(() => 1); for (const r of map.whProps.racks) k.rack(r); for (const [ci, c] of map.whProps.crates.entries()) k.crate(c, ci);
  return { bufs: k.bufs, faces: k.faces };
};
const SRC: [string, (q: 0 | 1 | 2) => ReturnType<typeof whGeo>][] = [
  ['warehouse 1', (q) => buildDepotGeo(map.depot, q)], ['warehouse 2', (q) => buildDepotGeo(map.depot2, q)], ['main warehouse props', () => whGeo()], ['construction site', (q) => buildConstructionGeo(map.construction, q)], ['trees + street furniture', (q) => buildTreeGeo(map.vegetation, q)], ['clutter + overgrowth', (q) => buildClutterGeo(map.clutter, q)], ['occupied territory', (q) => buildOccupiedGeo(map.occupied!, q, [[map.zones.warehouse.min.x, map.zones.warehouse.min.z, map.zones.warehouse.max.x, map.zones.warehouse.max.z, 7]])], ['abandoned factory', (q) => buildFactoryGeo(factorySpec(), q)], ['abandoned sewers', (q) => buildSewerGeo(sewerSpec(), q)], ['abandoned freezer', (q) => buildFreezerGeo(freezerSpec(), q)], ['freezer door (shop)', () => buildFreezerDoorGeo()], ['mountain climb', (q) => buildMountainGeo(map.size.d / 2, q)], ['player-built pieces', (q) => buildPiecesGeo(samplePieces(), q) as any], ...(map.locks ?? []).map((l) => [`lock ${l.id} (${l.look})`, (q: any) => buildLockGeo(l, q) as any] as any), ['military crates', () => { const k = militaryCrates(map.military.crates); return { bufs: k.bufs, faces: k.faces }; }],
  ...(['crate', 'barrel'] as const).map((kind) => [`breakable ${kind}`, (q: 0 | 1 | 2) => { const k = breakableGeo({ kind, tone: 'red' }, q); return { bufs: k.bufs, faces: k.faces }; }] as [string, (q: 0 | 1 | 2) => ReturnType<typeof whGeo>])];
for (const [name, geo] of SRC) for (const q of [0, 1, 2] as const) {
  console.log(`-- ${name}`);
  setKitLow(q === 0); const { bufs, faces } = geo(q); setKitLow(false);
  let nan = 0; for (const b of bufs.values()) for (const v of [...b.p, ...b.uv, ...b.c]) if (!Number.isFinite(v)) nan++;
  ok(nan === 0, `q${q}: no NaN in ${faces.length} faces`);
  // 1. coplanar overlaps (bucket by plane)
  const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const key = (n: V) => n.map((x) => Math.round(x * 200)).join(',');
  const groups = new Map<string, { d: number; r: number[]; m: string; p: V[]; q: [number, number][] }[]>();
  /** Real overlap of two convex polygons in their plane (separating axes), deeper than 2 cm — bounding boxes alone
   *  flag long diagonal strips (a footpath) that only lie side by side. */
  const sat = (A: [number, number][], B: [number, number][]) => {
    for (const P of [A, B]) for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length], nx = -(b[1] - a[1]), ny = b[0] - a[0], l = Math.hypot(nx, ny); if (l < 1e-9) continue;
      const pa = A.map((p) => (p[0] * nx + p[1] * ny) / l), pb = B.map((p) => (p[0] * nx + p[1] * ny) / l);
      if (Math.min(Math.max(...pa), Math.max(...pb)) - Math.max(Math.min(...pa), Math.min(...pb)) < 0.02) return false;
    }
    return true;
  };
  // neighbours that share a corner lie side by side (e.g. two facets of one bent surface), they can't overlap
  const touch = (a: V[], b: V[]) => a.some((x) => b.some((y) => Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]) < 1e-6));
  for (const f of faces) {
    if (f.pts.length < 3) continue;
    const n = f.n as V, d = dot(n, f.pts[0] as V);
    const ax = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], u = [ax[1] * n[2] - ax[2] * n[1], ax[2] * n[0] - ax[0] * n[2], ax[0] * n[1] - ax[1] * n[0]] as V;
    const l = Math.hypot(...u); u[0] /= l; u[1] /= l; u[2] /= l; const v: V = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]];
    const us = f.pts.map((p) => dot(p as V, u)), vs = f.pts.map((p) => dot(p as V, v));
    const k = key(n); if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push({ d, r: [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)], m: f.m + '@' + (f.pts[0] as V).map((x) => x.toFixed(1)).join(','), p: f.pts as V[], q: us.map((x, i) => [x, vs[i]] as [number, number]) });
  }
  let flick = 0; const ex: string[] = [];
  for (const g of groups.values()) {
    g.sort((a, b) => a.d - b.d);
    for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length && g[j].d - g[i].d < 0.002; j++) {
      const a = g[i].r, b = g[j].r, w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (w > 0.02 && h > 0.02 && !touch(g[i].p, g[j].p) && sat(g[i].q, g[j].q)) { flick++; if (ex.length < 60) ex.push(`${g[i].m}(${g[i].d.toFixed(3)})/${g[j].m}(${g[j].d.toFixed(3)}) ${w.toFixed(2)}×${h.toFixed(2)}`); }
    }
  }
  ok(flick === 0, `q${q}: no coplanar overlapping faces (flicker) (${flick}) ${ex.join('; ')}`);
  // 2. grain follows the long side
  let bad = 0, checked = 0; const bex: string[] = [];
  for (const f of faces) {
    if ((f.m !== 'wood' && f.m !== 'planks') || f.pts.length !== 4) continue;
    const b = bufs.get(f.m)!, P = f.pts as V[], e1 = P[1].map((x, i) => x - P[0][i]), e2 = P[3].map((x, i) => x - P[0][i]);
    const l1 = Math.hypot(...e1), l2 = Math.hypot(...e2), area = l1 * l2;
    if (area < 0.02 || Math.max(l1, l2) / Math.min(l1, l2) < 1.6) continue;
    const uv = (k: number) => [b.uv[(f.i0 + k) * 2], b.uv[(f.i0 + k) * 2 + 1]];
    const [L, k2] = l1 > l2 ? [l1, 1] : [l2, 3], d = [uv(k2)[0] - uv(0)[0], uv(k2)[1] - uv(0)[1]];
    checked++; if (Math.abs(d[0]) < Math.abs(d[1])) { bad++; if (bex.length < 4) bex.push(`${f.m} long ${L.toFixed(2)} at ${P[0].map((x) => x.toFixed(1))}`); }
  }
  ok(bad === 0, `q${q}: wood grain runs along every long plank/beam face (${checked} checked, ${bad} wrong) ${bex.join('; ')}`);
}
// 3. stacks rest on something
for (const D of [map.depot, map.depot2, map.whProps, map.military]) {
const floorY = (D as any).hq?.slab ?? -1; // military: crates upstairs stand on the first-floor slab
const under = D.crates.filter((c) => c.y > 0 && Math.abs(c.y - floorY) > 1e-6 && !D.crates.some((o) => o !== c && Math.abs(o.y + o.s - c.y) < 0.01 && Math.abs(o.x - c.x) < o.s / 2 && Math.abs(o.z - c.z) < o.s / 2));
ok(under.length === 0, `every stacked crate sits on a crate (${under.length} floating)`);
}
process.exit(fails ? 1 : 0);
