// City trees (v1.125.0) in the cartoon look: faceted low-poly bark tubes (grain along every trunk, limb and root)
// and clustered foliage lumps (jittered icosahedra, light baked per facet: bright tops, darker undersides and
// inner lumps). Two meshes for every tree on the map (bark + leaves). Shapes + collision: sim/vegetation.
import type { Quality } from '../gfx/envTextures';
import type { MapData } from '../../sim/mapData';
import { treeShape, rng, rockRadii, BENCH, BIN, DIRV, type Tree, type Tube, type Lump, type P3, type Vegetation, type Bush, type Tuft, type Rock, type Bench, type Bin, type Path, type Patch } from '../../sim/vegetation';
import { type V, SUN, dot, makeKit } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: P3, b: P3): P3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a: P3, k: number): P3 => [a[0] * k, a[1] * k, a[2] * k];
const crs = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Unit icosahedron (+ one subdivision on MEDIUM/HIGH): triangles as point triples. */
function ico(sub1: boolean): P3[][] {
  const t = (1 + Math.sqrt(5)) / 2;
  const v: P3[] = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => nrm(p as P3));
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  let tris: P3[][] = f.map(([a, b, c]) => [v[a], v[b], v[c]]);
  if (sub1) {
    const out: P3[][] = [];
    for (const [a, b, c] of tris) {
      const ab = nrm(mul(add(a, b), 0.5)), bc = nrm(mul(add(b, c), 0.5)), ca = nrm(mul(add(c, a), 0.5));
      out.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
    }
    tris = out;
  }
  return tris;
}
const ICO = [ico(false), ico(true)];
/** Same jitter for a shared vertex of a lump (so the lump stays closed): hash of the unit direction. */
const jit = (p: P3, seed: number) => { const h = Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7 + (seed % 9973) * 0.731) * 43758.5453; return h - Math.floor(h); };

/** World geometry for the trees and street furniture (pure: kit buffers + recorded faces, so tests can check it). */
export function buildTreeGeo(V: Pick<Vegetation, 'trees'> & Partial<Vegetation>, q: Quality) {
  const trees = V.trees;
  const BRIGHT = 1.22;
  const light = (n: V): number => (0.7 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1])) * BRIGHT;
  const K = makeKit((n) => light(n), 424242);
  const { poly, bbox } = K;
  const sides = q === 0 ? 5 : 7;

  /** Quad / triangle with explicit UVs, wound so its normal points away from `ref` (the kit would flip the points but
   *  not their UVs). */
  function tri(p: P3[], uv: [number, number][], col: V, ref: P3, m: 'bark' | 'ground' = 'bark') {
    const n = crs(sub(p[1], p[0]), sub(p[2], p[0])), c = mul(p.reduce((a, q) => add(a, q), [0, 0, 0] as P3), 1 / p.length);
    if (dot(n as V, sub(c, ref) as V) < 0) { p = p.slice().reverse(); uv = uv.slice().reverse(); }
    poly(m, p as V[], col, ref as V, undefined, { uv });
  }

  /** Faceted tube; bark grain (texture v) runs along the path, u goes round. */
  function tube(tb: Tube, col: P3, sd: number, cap: boolean) {
    const n = tb.pts.length, rings: P3[][] = [], vs: number[] = [];
    // parallel-transport frame along the path (no twisting of the facets)
    let T = nrm(sub(tb.pts[1], tb.pts[0]));
    let N = nrm(crs(T, Math.abs(T[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    let len = 0;
    for (let i = 0; i < n; i++) {
      const Ti = i === 0 ? T : i === n - 1 ? nrm(sub(tb.pts[i], tb.pts[i - 1])) : nrm(sub(tb.pts[i + 1], tb.pts[i - 1]));
      // rotate N into the plane ⟂ Ti
      N = nrm(sub(N, mul(Ti, dot(N, Ti) as number))); T = Ti;
      const B = crs(T, N), ring: P3[] = [];
      const tw = (i % 2 ? 0.09 : -0.09); // a small alternating twist: neighbouring facets never lie in one plane
      for (let k = 0; k < sd; k++) { const a = (k / sd) * Math.PI * 2 + tw; ring.push(add(tb.pts[i], add(mul(N, Math.cos(a) * tb.r[i]), mul(B, Math.sin(a) * tb.r[i])))); }
      if (i > 0) len += Math.hypot(...sub(tb.pts[i], tb.pts[i - 1]));
      rings.push(ring); vs.push(len / 1.6);
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < sd; k++) {
      const k1 = (k + 1) % sd, a = rings[i][k], b = rings[i][k1], c = rings[i + 1][k1], d = rings[i + 1][k];
      const mid = mul(add(tb.pts[i], tb.pts[i + 1]), 0.5);
      // lower rings a touch darker (contact shade at the foot of the trunk)
      const foot = Math.min(1, 0.78 + 0.22 * Math.max(0, Math.min(1, mid[1] / 1.2)));
      const u0 = k / sd, u1 = (k + 1) / sd;
      // two triangles (a ring can be slightly non-planar after the bend)
      tri([a, b, c, d], [[u0, vs[i]], [u1, vs[i]], [u1, vs[i + 1]], [u0, vs[i + 1]]], mul(col, foot) as V, mid);
    }
    if (cap) {
      const e = rings[n - 1], c = tb.pts[n - 1], T2 = nrm(sub(c, tb.pts[n - 2])), WOOD: V = [1.5, 1.18, 0.82];
      if (tb.cap === 'jag') {
        // splintered end: a ring of spikes of different heights round a sunken pale core
        const R = rng(Math.round(c[0] * 97 + c[2] * 31 + c[1] * 7)), core = add(c, mul(T2, -0.05 * tb.r[n - 1]));
        for (let k = 0; k < sd; k++) {
          const k1 = (k + 1) % sd, mid = mul(add(e[k], e[k1]), 0.5), tip = add(add(mid, mul(sub(c, mid), 0.3 + R() * 0.25)), mul(T2, tb.r[n - 1] * (0.4 + R() * 1.3)));
          tri([e[k], e[k1], tip], [[k / sd, 0], [(k + 1) / sd, 0], [(k + 0.5) / sd, 0.4]], mul(col, 0.9) as V, c); // bark outside of the spike
          tri([e[k1], e[k], tip], [[0.8, 0.1], [0.9, 0.1], [0.85, 0.5]], mul(WOOD, 0.8 + R() * 0.2) as V, add(mid, mul(sub(mid, c), 3))); // pale inside
          tri([e[k], e[k1], core], [[0.8, 0.2], [0.9, 0.2], [0.85, 0.3]], mul(WOOD, 0.75) as V, sub(core, T2));
        }
      } else poly('bark', e, (tb.cap === 'wood' ? WOOD : mul(col, 0.95)) as V, null, T2 as V);
    }
  }

  /** One foliage lump: jittered ellipsoid, colour from the tree's leaf tint, darker low / inside the crown. */
  function lump(L: Lump, leaf: P3, crownMid: P3, crownR: number) {
    const tris = ICO[q === 0 ? 0 : 1];
    const P = (u: P3): P3 => { const j = 0.86 + jit(u, L.seed) * 0.26; return [L.c[0] + u[0] * L.r[0] * j, L.c[1] + u[1] * L.r[1] * j, L.c[2] + u[2] * L.r[2] * j]; };
    const r = rng(L.seed);
    for (const [a, b, c] of tris) {
      const pa = P(a), pb = P(b), pc = P(c);
      const m: P3 = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3];
      const out = nrm(sub(m, L.c)), toCrown = nrm(sub(m, crownMid));
      // facets facing into the crown or down are in the crown's shade
      const inner = 0.72 + 0.28 * Math.max(0, dot(out as V, toCrown as V)), low = 0.82 + 0.18 * L.k, down = out[1] < -0.3 ? 0.8 : 1;
      const wob = 0.94 + r() * 0.12, warm = 1 + Math.max(0, out[1]) * 0.12; // sunny tops shift a little yellow
      const k = inner * low * down * wob;
      const col: V = [leaf[0] * k * warm * 1.08, leaf[1] * k * (1 + Math.max(0, out[1]) * 0.04), leaf[2] * k];
      poly('leaf', [pa, pb, pc], col, L.c);
      void crownR;
    }
  }

  for (const t of trees) {
    const sh = treeShape(t);
    for (const tb of sh.tubes) tube(tb, sh.bark, tb.solid ? sides : Math.max(5, sides - 1), true);
    for (const rt of sh.roots) tube(rt, mul(sh.bark, 0.94), 5, false);
    let cx = 0, cy = 0, cz = 0;
    for (const L of sh.lumps) { cx += L.c[0]; cy += L.c[1]; cz += L.c[2]; }
    const C: P3 = [cx / sh.lumps.length, cy / sh.lumps.length, cz / sh.lumps.length];
    for (const L of sh.lumps) lump(L, sh.leaf, C, 0);
  }
  // ------------------------------------------------------------------ small plants (flat colours)
  /** Leaf blade = thin 3-sided pyramid from a root to a tip (all faces outward). */
  function blade(root: P3, tip: P3, w: number, col: V, rot = 0) {
    const d = nrm(sub(tip, root)), s0 = nrm(crs(d, [0, 1, 0.001])), s1 = nrm(crs(d, s0));
    const b = [0, 1, 2].map((k) => { const a = (k / 3) * Math.PI * 2 + rot; return add(root, add(mul(s0, Math.cos(a) * w), mul(s1, Math.sin(a) * w))); });
    const c = mul(add(add(b[0], b[1]), add(b[2], tip)), 0.25);
    for (let k = 0; k < 3; k++) poly('flat', [b[k], b[(k + 1) % 3], tip], mul(col, 0.9 + 0.2 * k / 2) as V, c);
  }
  /** Tiny faceted ball (flower heads, berries). */
  let beadN = 0;
  function bead(c: P3, r: number, col: V) {
    // each bead turned its own way, so two beads side by side never share a facet plane
    const t = (beadN++ * 2.399963) % (Math.PI * 2), cs = Math.cos(t), sn = Math.sin(t), T = (p: P3): P3 => [p[0] * cs - p[2] * sn, p[1], p[0] * sn + p[2] * cs];
    for (const [a, b, d] of ICO[0]) poly('flat', [add(c, mul(T(a), r)), add(c, mul(T(b), r)), add(c, mul(T(d), r))], col, c);
  }
  const GRASS: V[] = [[0.5, 0.92, 0.3], [0.62, 0.96, 0.3], [0.42, 0.82, 0.3]];
  const FLOWER: V[] = [[1.5, 1.25, 0.25], [1.5, 0.75, 0.2], [1.45, 1.45, 1.35], [1.5, 1.0, 0.2]];
  function tuft(t: Tuft) {
    const R = rng(t.seed), n = t.kind === 'grass' ? 8 + ((R() * 4) | 0) : t.kind === 'weeds' ? 6 : 4;
    const L0 = t.kind === 'weeds' ? 0.55 : t.kind === 'grass' ? 0.36 : 0.28;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, o = R() * 0.14 * t.s, L = L0 * t.s * (0.7 + R() * 0.6), lean = 0.25 + R() * 0.45;
      const root: P3 = [t.x + Math.cos(a) * o, -0.02, t.z + Math.sin(a) * o];
      blade(root, add(root, [Math.cos(a) * L * lean, L, Math.sin(a) * L * lean]), 0.035 * t.s, GRASS[(R() * 3) | 0]);
    }
    if (t.kind === 'flowers') {
      const m = 4 + ((R() * 3) | 0), fc = FLOWER[(R() * FLOWER.length) | 0];
      for (let i = 0; i < m; i++) {
        const a = R() * Math.PI * 2, o = 0.05 + R() * 0.22 * t.s, h = (0.25 + R() * 0.2) * t.s;
        const root: P3 = [t.x + Math.cos(a) * o, -0.02, t.z + Math.sin(a) * o], top: P3 = [root[0] + Math.cos(a) * 0.05, h, root[2] + Math.sin(a) * 0.05];
        blade(root, top, 0.015, [0.36, 0.7, 0.26]);
        bead(top, 0.055 * t.s, (R() < 0.75 ? fc : FLOWER[(R() * FLOWER.length) | 0]) as V); bead(add(top, [0, 0.015, 0]), 0.022 * t.s, [1.5, 1.2, 0.3]);
      }
    }
    if (t.kind === 'weeds') for (let i = 0; i < 2; i++) {
      const a = R() * Math.PI * 2, root: P3 = [t.x + Math.cos(a) * 0.08, -0.02, t.z + Math.sin(a) * 0.08], top: P3 = [root[0] + Math.cos(a) * 0.12, (0.75 + R() * 0.25) * t.s, root[2] + Math.sin(a) * 0.12];
      blade(root, top, 0.018, [0.55, 0.7, 0.3]); blade(add(top, [0, -0.16, 0]), add(top, [0, 0.04, 0]), 0.035, [1.25, 0.62, 0.22], Math.PI / 3 + i * 0.7); // turned: never in a plane with the stalk or the other head
    }
  }
  function bush(b: Bush) {
    const R = rng(b.seed), s = b.s, leaf: P3 = ([[0.46, 0.84, 0.28], [0.56, 0.88, 0.26], [0.38, 0.74, 0.3]] as P3[])[(R() * 3) | 0];
    const C: P3 = [b.x, 0.3 * s, b.z], L: Lump[] = [];
    const lumpAt = (dx: number, y: number, dz: number, r: number, sq: number, k: number) => L.push({ c: [b.x + dx, y, b.z + dz], r: [r, r * sq, r], k, seed: (R() * 1e9) | 0 });
    if (b.kind === 'low') { for (let i = 0; i < 4; i++) { const a = i * 1.7 + R(); lumpAt(Math.cos(a) * 0.35 * s, 0.18 * s, Math.sin(a) * 0.35 * s, (0.42 + R() * 0.12) * s, 0.62, 0.5); } }
    else if (b.kind === 'full') { lumpAt(0, 0.55 * s, 0, 0.58 * s, 0.9, 0.8); for (let i = 0; i < 4; i++) { const a = i * 1.6 + R(); lumpAt(Math.cos(a) * 0.38 * s, 0.32 * s, Math.sin(a) * 0.38 * s, (0.38 + R() * 0.1) * s, 0.85, 0.4); } }
    else if (b.kind === 'spread') { for (let i = 0; i < 5; i++) { const a = i * 1.3 + R(); lumpAt(Math.cos(a) * 0.55 * s, 0.22 * s, Math.sin(a) * 0.5 * s, (0.4 + R() * 0.12) * s, 0.7, 0.5); } lumpAt(0, 0.38 * s, 0, 0.45 * s, 0.8, 0.8); }
    else lumpAt(0, 0.12 * s, 0, 0.3 * s, 0.6, 0.3);
    for (const l of L) lump(l, leaf, C, 0);
    if (b.kind === 'tall') for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + R() * 0.4, lean = 0.25 + R() * 0.5, len = (0.8 + R() * 0.5) * s, root: P3 = [b.x + Math.cos(a) * 0.1, 0, b.z + Math.sin(a) * 0.1];
      const mid = add(root, [Math.cos(a) * len * lean * 0.4, len * 0.55, Math.sin(a) * len * lean * 0.4]), tip = add(root, [Math.cos(a) * len * lean, len, Math.sin(a) * len * lean]);
      const col = mul(leaf, 1.05 + R() * 0.15) as V; blade(root, mid, 0.07 * s, col); blade(mid, tip, 0.06 * s, mul(col, 1.08) as V, Math.PI / 3);
    }
    if (b.kind === 'spread' || (b.kind === 'full' && R() < 0.5)) { // flowers dotted over the top
      const fc = FLOWER[(R() * FLOWER.length) | 0];
      for (let i = 0; i < 9; i++) { const l = L[(R() * L.length) | 0], a = R() * Math.PI * 2, e = 0.35 + R() * 0.6;
        bead([l.c[0] + Math.cos(a) * Math.cos(e) * l.r[0] * 0.95, l.c[1] + Math.sin(e) * l.r[1] * 0.95, l.c[2] + Math.sin(a) * Math.cos(e) * l.r[2] * 0.95], 0.06 * s, fc); }
    }
  }
  function rock(r: Rock) {
    const [rx, ry, rz] = rockRadii(r), R = rng(r.seed), c = Math.cos(r.yaw), sn = Math.sin(r.yaw);
    const tint = 0.92 + R() * 0.16, base: V = [0.5 * tint, 0.49 * tint, 0.55 * tint];
    const tris = ICO[r.size === 'small' || q === 0 ? 0 : 1], cy = -ry * 0.12;
    const P = (u: P3): P3 => { const j = 0.84 + jit(u, r.seed) * 0.3, x = u[0] * rx * j, z = u[2] * rz * j, y = u[1] > 0 ? u[1] * ry * j : u[1] * ry * 0.4;
      return [r.x + x * c - z * sn, cy + y + (u[1] > 0.6 ? -0.15 * ry * (u[1] - 0.6) : 0), r.z + x * sn + z * c]; };
    for (const [a, b, d] of tris) {
      const pa = P(a), pb = P(b), pd = P(d); if (pa[1] < -0.01 && pb[1] < -0.01 && pd[1] < -0.01) continue;
      const up = (a[1] + b[1] + d[1]) / 3, k = 0.86 + 0.22 * Math.max(0, up) + (R() - 0.5) * 0.08;
      // a little moss on the sunny top of bigger rocks
      const col: V = [base[0] * k, base[1] * k, base[2] * k];
      poly('flat', [pa, pb, pd], col, [r.x, cy, r.z]);
    }
  }
  /** Park bench: orange wooden slats (grain along the bench) on two dark steel side frames. Axis-aligned. */
  function bench(b: Bench) {
    const { f, u } = DIRV[b.dir], L = BENCH.len / 2, D = BENCH.depth / 2;
    const box = (m: 'wood' | 'flat', a0: number, c0: number, y0: number, a1: number, c1: number, y1: number, col: V, bev = 0.02) => {
      const p = [b.x + u[0] * a0 + f[0] * c0, b.z + u[1] * a0 + f[1] * c0], q2 = [b.x + u[0] * a1 + f[0] * c1, b.z + u[1] * a1 + f[1] * c1];
      bbox(m, Math.min(p[0], q2[0]), y0, Math.min(p[1], q2[1]), Math.max(p[0], q2[0]), y1, Math.max(p[1], q2[1]), col, bev);
    };
    const WOOD: V = [1.22, 0.72, 0.42], STEEL: V = [0.34, 0.36, 0.42];
    for (let i = 0; i < 3; i++) { const c0 = -D + 0.18 + i * 0.15; box('wood', -L, c0, 0.4 + i * 0.004, L, c0 + 0.12, 0.45 + i * 0.004, WOOD); }
    for (let i = 0; i < 2; i++) { const y0 = 0.56 + i * 0.17; box('wood', -L + 0.01, -D + 0.035, y0, L - 0.01, -D + 0.075, y0 + 0.13, WOOD); }
    for (const a of [-L + 0.16, L - 0.16]) {
      box('flat', a - 0.04, -D + 0.18, 0, a + 0.04, D - 0.03, 0.06, STEEL, 0.012); // foot
      box('flat', a - 0.035, D - 0.12, 0.05, a + 0.035, D - 0.05, 0.39, STEEL, 0.012); // front leg
      box('flat', a - 0.035, -D + 0.08, 0.05, a + 0.035, -D + 0.15, 0.39, STEEL, 0.012); // back leg
      box('flat', a - 0.03, -D + 0.08, 0.38, a + 0.03, D - 0.06, 0.4, STEEL, 0.01); // seat bearer
      box('flat', a - 0.03, -D + 0.09, 0.4, a + 0.03, -D + 0.02, 0.92, STEEL, 0.01); // back upright
      box('flat', a - 0.045, -D + 0.12, 0.58, a + 0.045, D - 0.02, 0.63, STEEL, 0.012); // arm rest
      box('flat', a - 0.032, D - 0.1, 0.4, a + 0.032, D - 0.04, 0.58, STEEL, 0.01); // arm post
    }
  }
  /** Small paved pad under a bench (light concrete slab), so it doesn't stand on bare grass. */
  function benchPad(b: Bench) {
    const { f, u } = DIRV[b.dir], L = BENCH.len / 2 + 0.3, D0 = BENCH.depth / 2 + 0.12, D1 = BENCH.depth / 2 + 0.45;
    const p = [b.x + u[0] * -L + f[0] * -D0, b.z + u[1] * -L + f[1] * -D0], q2 = [b.x + u[0] * L + f[0] * D1, b.z + u[1] * L + f[1] * D1];
    bbox('concrete', Math.min(p[0], q2[0]), -0.02, Math.min(p[1], q2[1]), Math.max(p[0], q2[0]), 0.05, Math.max(p[1], q2[1]), [1.08, 1.05, 0.98], 0.02);
  }
  // ------------------------------------------------------------------ central park: gazebo, stone walls, bed soil
  const pk = V.park;
  if (pk) {
    const g = pk.gazebo, { x, z, half: h, eave, apex, post, rail } = g, ri = h - 0.15, WOODC: V = [1.15, 0.78, 0.5], DARKW: V = [0.95, 0.62, 0.4];
    bbox('planks', x - h, -0.02, z - h, x + h, 0.06, z + h, [1.05, 0.88, 0.7], 0.03); // deck
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) bbox('wood', x + sx * ri - post, 0.06, z + sz * ri - post, x + sx * ri + post, eave - 0.15, z + sz * ri + post, WOODC, 0.02);
    // ring beam on top of the posts (wider than the posts: no shared planes)
    const bw = 0.13;
    bbox('wood', x - ri - bw, eave - 0.17, z - ri - bw, x + ri + bw, eave, z - ri + bw, DARKW, 0.02);
    bbox('wood', x - ri - bw, eave - 0.17, z + ri - bw, x + ri + bw, eave, z + ri + bw, DARKW, 0.02);
    bbox('wood', x - ri - bw + 0.01, eave - 0.16, z - ri + bw, x - ri + bw - 0.01, eave - 0.01, z + ri - bw, DARKW, 0.02);
    bbox('wood', x + ri - bw + 0.01, eave - 0.16, z - ri + bw, x + ri + bw - 0.01, eave - 0.01, z + ri - bw, DARKW, 0.02);
    // rails W, E, S: top + bottom rail and balusters
    const railRun = (along: 'x' | 'z', c: number) => {
      const a0 = (along === 'x' ? x : z) - ri + post, a1 = (along === 'x' ? x : z) + ri - post, t = 0.05;
      const bx = (p0: number, p1: number, y0: number, y1: number, th: number) => along === 'x'
        ? bbox('wood', p0, y0, c - th, p1, y1, c + th, WOODC, 0.012) : bbox('wood', c - th, y0, p0, c + th, y1, p1, WOODC, 0.012);
      bx(a0, a1, rail - 0.08, rail, t); bx(a0, a1, 0.3, 0.37, t - 0.01);
      for (let a = a0 + 0.22; a < a1 - 0.12; a += 0.26) bx(a - 0.025, a + 0.025, 0.37, rail - 0.08, t - 0.02);
    };
    railRun('z', x - ri); railRun('z', x + ri); railRun('x', z - ri);
    // pyramid roof: shingles on top, boards underneath, a finial at the top
    const o = h + 0.35, C: P3 = [x, apex, z], E = (sx: number, sz: number): P3 => [x + sx * o, eave, z + sz * o];
    const ring = [E(-1, -1), E(1, -1), E(1, 1), E(-1, 1)];
    for (let i = 0; i < 4; i++) {
      const a = ring[i], b = ring[(i + 1) % 4];
      poly('roof', [a, b, C] as V[], [1.12, 0.62, 0.48], [x, eave - 1, z]);
      const lo = (p: P3): P3 => [x + (p[0] - x) * 0.97, p[1] - 0.1, z + (p[2] - z) * 0.97];
      poly('planks', [lo(a), lo(b), [x, apex - 0.16, z]] as V[], [0.95, 0.8, 0.62], [x, apex + 3, z]);
    }
    bbox('wood', x - 0.09, apex - 0.05, z - 0.09, x + 0.09, apex + 0.22, z + 0.09, DARKW, 0.03);
    // picnic table (top + two trestles) and its benches
    const T = pk.table, L2 = T.len / 2, W2 = T.w / 2;
    bbox('wood', T.x - L2, T.top - 0.06, T.z - W2, T.x + L2, T.top, T.z + W2, WOODC, 0.02);
    for (const sx of [-1, 1]) {
      bbox('wood', T.x + sx * (L2 - 0.25) - 0.05, 0.06, T.z - W2 + 0.08, T.x + sx * (L2 - 0.25) + 0.05, T.top - 0.06, T.z + W2 - 0.08, DARKW, 0.015);
      for (const dz of T.seatZ) bbox('wood', T.x + sx * (L2 - 0.25) - 0.045, 0.06, T.z + dz - 0.1, T.x + sx * (L2 - 0.25) + 0.045, T.seat - 0.05, T.z + dz + 0.1, DARKW, 0.012);
    }
    for (const dz of T.seatZ) bbox('wood', T.x - L2, T.seat - 0.05, T.z + dz - 0.16, T.x + L2, T.seat, T.z + dz + 0.16, WOODC, 0.015);
    // low stone walls: rough stone body + a lighter cap stone (slightly wider)
    pk.walls.forEach((w, wi) => {
      const k = 0.96 + ((wi * 37) % 9) * 0.01;
      bbox('concrete', w.x0, -0.02, w.z0, w.x1, w.h - 0.07, w.z1, [0.98 * k, 0.94 * k, 0.86 * k], 0.03);
      bbox('concrete', w.x0 - 0.03, w.h - 0.07, w.z0 - 0.03, w.x1 + 0.03, w.h, w.z1 + 0.03, [1.12, 1.08, 1.0], 0.02);
    });
    // dark soil in the flower beds
    for (const b of pk.beds) {
      const pts: P3[] = [[b.x0 + 0.2, 0.04, b.z0 + 0.2], [b.x1 - 0.2, 0.04, b.z0 + 0.2], [b.x1 - 0.2, 0.04, b.z1 - 0.2], [b.x0 + 0.2, 0.04, b.z1 - 0.2]];
      for (const t of [[0, 1, 2], [0, 2, 3]]) { const q = t.map((j) => pts[j]); tri(q, q.map((v) => [v[0] / 6, v[2] / 6] as [number, number]), [0.55, 0.42, 0.32], [(b.x0 + b.x1) / 2, -1, (b.z0 + b.z1) / 2], 'ground'); }
    }
  }
  /** Green slatted litter bin with a darker lid and an opening. */
  function bin(b: Bin) {
    const h = BIN.w / 2, G: V = [0.3, 0.74, 0.52], GD: V = [0.2, 0.5, 0.38];
    bbox('flat', b.x - h + 0.03, 0, b.z - h + 0.03, b.x + h - 0.03, BIN.h - 0.12, b.z + h - 0.03, G, 0.03);
    for (const s of [-1, 1]) for (const k of [-0.15, 0, 0.15]) { // vertical ribs on two sides each way
      bbox('flat', b.x + k - 0.025, 0.08, b.z + s * (h - 0.03) - 0.02, b.x + k + 0.025, BIN.h - 0.2, b.z + s * (h - 0.03) + 0.02, GD, 0.008);
      bbox('flat', b.x + s * (h - 0.03) - 0.02, 0.08, b.z + k - 0.025 + 0.003, b.x + s * (h - 0.03) + 0.02, BIN.h - 0.21, b.z + k + 0.025 + 0.003, GD, 0.008);
    }
    bbox('flat', b.x - h, BIN.h - 0.13, b.z - h, b.x + h, BIN.h - 0.03, b.z + h, GD, 0.03);
    bbox('flat', b.x - h + 0.08, BIN.h - 0.04, b.z - h + 0.08, b.x + h - 0.08, BIN.h, b.z + h - 0.08, [0.16, 0.36, 0.28], 0.015);
    const { f } = DIRV[b.dir]; // dark slot on the front
    const fx = b.x + f[0] * (h + 0.006), fz = b.z + f[1] * (h + 0.006), w = 0.18;
    bbox('flat', fx - (f[0] ? 0.012 : w), BIN.h - 0.11, fz - (f[1] ? 0.012 : w), fx + (f[0] ? 0.012 : w), BIN.h - 0.05, fz + (f[1] ? 0.012 : w), [0.08, 0.1, 0.1], 0.004);
  }
  // ------------------------------------------------------------------ dirt footpaths + patches (sandy toon 'ground')
  const DIRT: V = [0.92, 0.82, 0.7], GY = 0.03, UVK = 1 / 6;
  /** Smooth centre line (Catmull-Rom) sampled every ~0.7 m. */
  function smooth(pts: [number, number][]): [number, number][] {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.7));
      for (let k = 0; k < n; k++) {
        const t = k / n, t2 = t * t, t3 = t2 * t, f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function path(p: Path, pi: number) {
    const c = smooth(p.pts), R = rng(pi * 4111 + 5), L: P3[] = [], Rr: P3[] = [], y = GY + pi * 0.004; // each path its own height: no two lie in one plane at a crossing
    for (let i = 0; i < c.length; i++) {
      const a = c[Math.max(0, i - 1)], b = c[Math.min(c.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1;
      const nx = -dz / l, nz = dx / l, hw = p.w / 2;
      L.push([c[i][0] + nx * hw * (0.9 + R() * 0.22), y, c[i][1] + nz * hw * (0.9 + R() * 0.22)]);
      Rr.push([c[i][0] - nx * hw * (0.9 + R() * 0.22), y, c[i][1] - nz * hw * (0.9 + R() * 0.22)]);
    }
    for (let i = 0; i < c.length - 1; i++) {
      const q = [L[i], L[i + 1], Rr[i + 1], Rr[i]], k = 0.95 + R() * 0.08, col = mul(DIRT, k) as V;
      for (const t of [[0, 1, 2], [0, 2, 3]]) { const pts = t.map((j) => q[j]); tri(pts, pts.map((v) => [v[0] * UVK, v[2] * UVK] as [number, number]), col, [pts[0][0], -1, pts[0][2]], 'ground'); }
    }
  }
  function patch(pt: Patch) {
    const R = rng(pt.seed), n = 14, ring: P3[] = [];
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, r = pt.r * (0.7 + R() * 0.4); ring.push([pt.x + Math.cos(a) * r, GY - 0.006, pt.z + Math.sin(a) * r]); }
    const C: P3 = [pt.x, GY - 0.006, pt.z];
    for (let i = 0; i < n; i++) { const pts = [C, ring[i], ring[(i + 1) % n]]; tri(pts, pts.map((v) => [v[0] * UVK, v[2] * UVK] as [number, number]), mul(DIRT, 0.93) as V, [pt.x, -1, pt.z], 'ground'); }
  }
  (V.paths ?? []).forEach(path);
  for (const pt of V.patches ?? []) patch(pt);
  for (const r of V.rocks ?? []) rock(r);
  for (const b of V.bushes ?? []) bush(b);
  for (const t of V.tufts ?? []) tuft(t);
  for (const b of V.benches ?? []) { benchPad(b); bench(b); }
  for (const b of V.bins ?? []) bin(b);
  return { bufs: K.bufs, faces: K.faces };
}

export class TreeView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };
  constructor(scene: any, map: MapData, q: Quality) {
    if (!map.vegetation) return;
    const g = buildTreeGeo(map.vegetation, q);
    for (const mesh of toonMeshes(scene, g.bufs, q, undefined, 'tree_')) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
