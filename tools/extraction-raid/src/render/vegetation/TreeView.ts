// City trees (v1.125.0) in the cartoon look: faceted low-poly bark tubes (grain along every trunk, limb and root)
// and clustered foliage lumps (jittered icosahedra, light baked per facet: bright tops, darker undersides and
// inner lumps). Two meshes for every tree on the map (bark + leaves). Shapes + collision: sim/vegetation.
import type { Quality } from '../gfx/envTextures';
import type { MapData } from '../../sim/mapData';
import { treeShape, rng, rockRadii, BENCH, BIN, DIRV, type Tree, type Tube, type Lump, type P3, type Vegetation, type Bush, type Tuft, type Rock, type Bench, type Bin, type Path, type Patch, type StoneWall, type Hut } from '../../sim/vegetation';
import type { Wall } from '../../sim/park';
import type { Table } from '../../sim/recreation';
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
  const { poly, bbox, beam } = K;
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
      if (i > 0) len += Math.hypot(...sub(tb.pts[i], tb.pts[i - 1]));
      const tw = (i % 2 ? 0.09 : -0.09) + (tb.twist ?? 0) * len; // alternating twist (no shared facet planes) + the bark's spiral
      const lob = tb.lobes ?? 0, ph = (tb.pts[0][0] * 3.1 + tb.pts[0][2] * 1.7) % 6.28;
      for (let k = 0; k < sd; k++) {
        const a = (k / sd) * Math.PI * 2 + tw, rr = tb.r[i] * (1 + lob * Math.cos(a * 5 + ph - (tb.twist ?? 0) * len) + lob * 0.4 * Math.cos(a * 3 - ph));
        ring.push(add(tb.pts[i], add(mul(N, Math.cos(a) * rr), mul(B, Math.sin(a) * rr))));
      }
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
    const tris = ICO[q === 2 || (q === 1 && Math.max(L.r[0], L.r[1], L.r[2]) > 1.6) ? 1 : 0]; // v1.154.0: MEDIUM keeps the fine mesh only on big lumps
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
    for (const tb of sh.tubes) tube(tb, sh.bark, tb.r[0] > 1 ? (q === 0 ? 9 : 14) : tb.solid ? sides : Math.max(5, sides - 1), true);
    for (const rt of sh.roots) tube(rt, mul(sh.bark, 0.94), rt.r[0] > 0.5 ? (q === 0 ? 6 : 8) : 5, false);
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
  /** Small plant; `t.y` = the ground it grows from (weeds in a pavement crack). LOW graphics drops most decorative extras. */
  function tuft(t: Tuft) { if (t.fx && ((q === 0 && (t.seed % 3) !== 0) || (q === 1 && (t.seed % 2) !== 0))) return; tuftAt(t, t.y ?? 0); }
  function tuftAt(t: Tuft, Y0: number) {
    const R = rng(t.seed), n0 = t.kind === 'grass' ? 8 + ((R() * 4) | 0) : t.kind === 'weeds' ? 6 : 4, n = q === 0 ? Math.ceil(n0 / 2) : n0; // LOW: half the blades
    const L0 = t.kind === 'weeds' ? 0.55 : t.kind === 'grass' ? 0.36 : 0.28;
    for (let i = 0; i < n; i++) {
      const a = R() * Math.PI * 2, o = R() * 0.14 * t.s, L = L0 * t.s * (0.7 + R() * 0.6), lean = 0.25 + R() * 0.45;
      const root: P3 = [t.x + Math.cos(a) * o, Y0 - 0.02, t.z + Math.sin(a) * o];
      blade(root, add(root, [Math.cos(a) * L * lean, L, Math.sin(a) * L * lean]), 0.035 * t.s, GRASS[(R() * 3) | 0], i * 0.73); // each blade turned its own way
    }
    if (t.kind === 'flowers') {
      const m = 4 + ((R() * 3) | 0), fc = FLOWER[(R() * FLOWER.length) | 0];
      for (let i = 0; i < m; i++) {
        const a = R() * Math.PI * 2, o = 0.05 + R() * 0.22 * t.s, h = (0.25 + R() * 0.2) * t.s;
        const root: P3 = [t.x + Math.cos(a) * o, Y0 - 0.02, t.z + Math.sin(a) * o], top: P3 = [root[0] + Math.cos(a) * 0.05, Y0 + h, root[2] + Math.sin(a) * 0.05];
        blade(root, top, 0.015, [0.36, 0.7, 0.26]);
        bead(top, 0.055 * t.s, (R() < 0.75 ? fc : FLOWER[(R() * FLOWER.length) | 0]) as V); if (q !== 0) bead(add(top, [0, 0.015, 0]), 0.022 * t.s, [1.5, 1.2, 0.3]);
      }
    }
    if (t.kind === 'mushroom') { // red cap with white spots on a pale stem (2–3 together)
      const m = 2 + ((R() * 2) | 0);
      for (let i = 0; i < m; i++) {
        const a = R() * Math.PI * 2, o = i ? Math.max(0.12 + R() * 0.12, 0.17 * t.s * 0.3 * 2 + 0.05) : 0, h = Y0 + (i ? 0.1 + i * 0.015 : 0.17) * t.s, cr = (i ? 0.07 : 0.11) * t.s, cx2 = t.x + Math.cos(a) * o * (1 + i * 0.6), cz2 = t.z + Math.sin(a) * o * (1 + i * 0.6); // stems stand apart
        const sw = cr * 0.3 + i * 0.011; bbox('flat', cx2 - sw, Y0 - 0.01 - i * 0.003, cz2 - sw, cx2 + sw, h, cz2 + sw, [1.6, 1.55, 1.4], 0.01); // stems never share a plane
        const capC: P3 = [cx2, h, cz2], n = 8, ring: P3[] = [];
        for (let k = 0; k < n; k++) { const q2 = (k / n) * Math.PI * 2 + i; ring.push([cx2 + Math.cos(q2) * cr, h + 0.005, cz2 + Math.sin(q2) * cr]); }
        for (let k = 0; k < n; k++) poly('flat', [ring[k], ring[(k + 1) % n], add(capC, [0, cr * 0.75, 0])], [1.55, 0.32, 0.24], [cx2, h - 1, cz2]);
        poly('flat', ring.slice().reverse(), [1.3, 1.2, 1.05], null, [0, -1, 0]);
        for (let k = 0; k < 3; k++) { const q2 = k * 2.1 + i; bead([cx2 + Math.cos(q2) * cr * 0.5, h + cr * 0.42, cz2 + Math.sin(q2) * cr * 0.5], cr * 0.16, [1.9, 1.9, 1.85]); }
      }
      return;
    }
    if (t.kind === 'weeds') for (let i = 0; i < 2; i++) {
      const a = R() * Math.PI * 2, root: P3 = [t.x + Math.cos(a) * 0.08, Y0 - 0.02, t.z + Math.sin(a) * 0.08], top: P3 = [root[0] + Math.cos(a) * 0.12, Y0 + (0.75 + R() * 0.25) * t.s, root[2] + Math.sin(a) * 0.12];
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
    else if (b.kind === 'huge') { // big enough to hide inside: a ring of big lumps round a tall middle one
      const R1 = 1.25 * s;
      for (let i = 0; i < 7; i++) { const a = i * 0.9 + R(); lumpAt(Math.cos(a) * R1 * 0.62, (0.55 + R() * 0.25) * s, Math.sin(a) * R1 * 0.62, (0.62 + R() * 0.16) * s, 0.92, 0.5); }
      lumpAt(0, 1.15 * s, 0, 0.8 * s, 0.85, 0.9);
    }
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
    // v1.154.0 (Dainis: "the big rocks all look the same"): each rock gets one of 5 stone colours and one of 4 shapes
    // (round boulder, flat-topped block, leaning wedge, knobbly) and the bigger ones a mossy top — inside the same
    // radii, so the collision box still fits the picture
    const PAL: V[] = [[0.5, 0.49, 0.55], [0.66, 0.58, 0.48], [0.42, 0.45, 0.5], [0.62, 0.52, 0.52], [0.56, 0.56, 0.5]];
    const sd = Math.abs(Math.floor(r.seed)), kind = sd % 4, pal = PAL[(sd * 7 + 3) % PAL.length], tint = 0.92 + R() * 0.16, base: V = [pal[0] * tint, pal[1] * tint, pal[2] * tint];
    const mossy = r.size !== 'small' && (sd % 3) !== 1, MOSS: V = [0.42, 0.66, 0.26];
    const tris = ICO[r.size === 'small' || q === 0 ? 0 : 1], cy = -ry * 0.12, jw = kind === 3 ? 0.5 : kind === 0 ? 0.2 : 0.3, lean = kind === 2 ? 0.28 : 0;
    const P = (u: P3): P3 => {
      const j = 1 - jw * 0.55 + jit(u, r.seed) * jw; let x = u[0] * rx * j, z = u[2] * rz * j, y = u[1] > 0 ? u[1] * ry * j : u[1] * ry * 0.4;
      if (kind === 1 && u[1] > 0.55) y = Math.min(y, ry * (1.0 + 0.06 * jit(u, r.seed + 7))); // flat top (still as tall as the collision box)
      if (kind === 2 && u[1] > 0) { x += lean * rx * u[1]; x = Math.max(-rx, Math.min(rx, x)); } // leaning wedge
      return [r.x + x * c - z * sn, cy + y + (u[1] > 0.6 && kind !== 1 ? -0.15 * ry * (u[1] - 0.6) : 0), r.z + x * sn + z * c]; };
    for (const [a, b, d] of tris) {
      const pa = P(a), pb = P(b), pd = P(d); if (pa[1] < -0.01 && pb[1] < -0.01 && pd[1] < -0.01) continue;
      const up = (a[1] + b[1] + d[1]) / 3, k = 0.86 + 0.22 * Math.max(0, up) + (R() - 0.5) * 0.08;
      const m = mossy && up > 0.55 ? Math.min(1, (up - 0.55) * 3) : 0, tc: V = [base[0] * (1 - m) + MOSS[0] * m, base[1] * (1 - m) + MOSS[1] * m, base[2] * (1 - m) + MOSS[2] * m];
      const col: V = [tc[0] * k, tc[1] * k, tc[2] * k];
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
  const WOODC: V = [1.15, 0.78, 0.5], DARKW: V = [0.95, 0.62, 0.4];
  /** Picnic table (top + two trestles) with its two benches; `base` = what it stands on. */
  function picnicTable(T: Table, base = 0) {
    const L2 = T.len / 2, W2 = T.w / 2;
    bbox('wood', T.x - L2, T.top - 0.06, T.z - W2, T.x + L2, T.top, T.z + W2, WOODC, 0.02);
    for (const sx of [-1, 1]) {
      bbox('wood', T.x + sx * (L2 - 0.25) - 0.05, base, T.z - W2 + 0.08, T.x + sx * (L2 - 0.25) + 0.05, T.top - 0.06, T.z + W2 - 0.08, DARKW, 0.015);
      for (const dz of T.seatZ) bbox('wood', T.x + sx * (L2 - 0.25) - 0.045, base, T.z + dz - 0.1, T.x + sx * (L2 - 0.25) + 0.045, T.seat - 0.05, T.z + dz + 0.1, DARKW, 0.012);
    }
    for (const dz of T.seatZ) bbox('wood', T.x - L2, T.seat - 0.05, T.z + dz - 0.16, T.x + L2, T.seat, T.z + dz + 0.16, WOODC, 0.015);
  }
  /** Low stone wall: rough stone body + a lighter cap stone (slightly wider). */
  let wallN = 0;
  function stoneWall(w: Wall) {
    const k = 0.96 + ((wallN++ * 37) % 9) * 0.01;
    bbox('concrete', w.x0, -0.02, w.z0, w.x1, w.h - 0.07, w.z1, [0.98 * k, 0.94 * k, 0.86 * k], 0.03);
    bbox('concrete', w.x0 - 0.03, w.h - 0.07, w.z0 - 0.03, w.x1 + 0.03, w.h, w.z1 + 0.03, [1.12, 1.08, 1.0], 0.02);
  }
  const pk = V.park;
  if (pk) {
    const g = pk.gazebo, { x, z, half: h, eave, apex, post, rail } = g, ri = h - 0.15;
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
    picnicTable(pk.table, 0.06);
    pk.walls.forEach(stoneWall);
    // dark soil in the flower beds
    for (const b of pk.beds) {
      const pts: P3[] = [[b.x0 + 0.2, 0.04, b.z0 + 0.2], [b.x1 - 0.2, 0.04, b.z0 + 0.2], [b.x1 - 0.2, 0.04, b.z1 - 0.2], [b.x0 + 0.2, 0.04, b.z1 - 0.2]];
      for (const t of [[0, 1, 2], [0, 2, 3]]) { const q = t.map((j) => pts[j]); tri(q, q.map((v) => [v[0] / 6, v[2] / 6] as [number, number]), [0.55, 0.42, 0.32], [(b.x0 + b.x1) / 2, -1, (b.z0 + b.z1) / 2], 'ground'); }
    }
  }
  // ------------------------------------------------------------------ southern recreation area
  const rc = V.rec;
  if (rc) {
    const UP: V = [0, 1, 0], rr = rng(90210);
    const flatQ = (m: 'flat' | 'concrete' | 'sand', x0: number, z0: number, x1: number, z1: number, y: number, col: V) => poly(m, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], col, null, UP);
    // --- basketball court: green surround, blue court, white lines (each line its own height: no shared planes)
    const C = rc.court, cx = (C.x0 + C.x1) / 2, cz = (C.z0 + C.z1) / 2;
    flatQ('concrete', C.x0 - 1.1, C.z0 - 1.1, C.x1 + 1.1, C.z1 + 1.1, 0.03, [0.62, 0.8, 0.6]);
    flatQ('concrete', C.x0, C.z0, C.x1, C.z1, 0.036, [0.48, 0.72, 0.92]);
    let ly = 0.042; const LW = 0.04, WH: V = [1.9, 1.9, 1.86];
    const line = (x0: number, z0: number, x1: number, z1: number) => { flatQ('flat', Math.min(x0, x1) - LW, Math.min(z0, z1) - LW, Math.max(x0, x1) + LW, Math.max(z0, z1) + LW, ly, WH); ly += 0.0025; };
    const arc = (ax: number, az: number, r: number, a0: number, a1: number) => {
      const n = Math.max(6, Math.ceil((Math.abs(a1 - a0) * r) / 0.4));
      for (let k = 0; k < n; k++) {
        const t0 = a0 + ((a1 - a0) * k) / n, t1 = a0 + ((a1 - a0) * (k + 1)) / n, P = (t: number, rad: number): V => [ax + Math.cos(t) * rad, ly, az + Math.sin(t) * rad];
        poly('flat', [P(t0, r - LW), P(t1, r - LW), P(t1, r + LW), P(t0, r + LW)], WH, null, UP);
      }
      ly += 0.0025;
    };
    line(C.x0, C.z0, C.x1, C.z0); line(C.x0, C.z1, C.x1, C.z1); line(C.x0, C.z0 + LW, C.x0, C.z1 - LW); line(C.x1, C.z0 + LW, C.x1, C.z1 - LW);
    line(cx, C.z0 + LW, cx, C.z1 - LW); arc(cx, cz, 1.8, 0, Math.PI * 2);
    for (const e of [-1, 1]) {
      const bx = e < 0 ? C.x0 : C.x1, fx = bx - e * 5.2, rim = bx - e * 1.05;
      line(bx, cz - 2.45, fx, cz - 2.45); line(bx, cz + 2.45, fx, cz + 2.45); line(fx, cz - 2.45 + LW, fx, cz + 2.45 - LW);
      arc(fx, cz, 1.8, e < 0 ? -Math.PI / 2 : Math.PI / 2, e < 0 ? Math.PI / 2 : Math.PI * 1.5);
      const A = (80 * Math.PI) / 180, R3 = 5.2;
      arc(rim, cz, R3, e < 0 ? -A : Math.PI - A, e < 0 ? A : Math.PI + A);
      const ex = rim - e * Math.cos(A) * R3 * -1 * -1, ez = Math.sin(A) * R3;
      line(bx, cz - ez, rim + (e < 0 ? 1 : -1) * Math.cos(A) * R3, cz - ez); line(bx, cz + ez, rim + (e < 0 ? 1 : -1) * Math.cos(A) * R3, cz + ez); void ex;
    }
    // --- hoops: navy pole, arm, white backboard with an orange square, orange rim and a white net
    for (const hp of rc.hoops) {
      const d = hp.dir, NAVY: V = [0.3, 0.38, 0.62], OR: V = [1.6, 0.62, 0.22];
      bbox('flat', hp.x - 0.09, 0, hp.z - 0.09, hp.x + 0.09, 3.25, hp.z + 0.09, NAVY, 0.02);
      beam('flat', [hp.x, 3.05, hp.z], [hp.x + d * 1.0, 3.05, hp.z], 0.1, 0.12, NAVY, [0, 0, 1]);
      const bf = hp.x + d * 1.0;
      bbox('flat', Math.min(bf, bf + d * 0.06), 2.9, hp.z - 0.9, Math.max(bf, bf + d * 0.06), 3.95, hp.z + 0.9, [1.85, 1.85, 1.85], 0.015);
      const ff = bf + d * 0.06;
      const sq = (z0: number, y0: number, z1: number, y1: number, depth: number) => bbox('flat', Math.min(ff, ff + d * depth), y0, z0, Math.max(ff, ff + d * depth), y1, z1, OR, 0.004);
      sq(hp.z - 0.3, 3.08, hp.z - 0.26, 3.5, 0.012); sq(hp.z + 0.26, 3.08, hp.z + 0.3, 3.5, 0.012);
      sq(hp.z - 0.26, 3.08, hp.z + 0.26, 3.12, 0.016); sq(hp.z - 0.26, 3.46, hp.z + 0.26, 3.5, 0.016);
      const rx = ff + d * 0.27, ry = 3.05, R0 = 0.215, R1 = 0.245, n = 12;
      bbox('flat', Math.min(ff, rx - d * 0.22), ry - 0.05, hp.z - 0.06, Math.max(ff, rx - d * 0.22), ry - 0.01, hp.z + 0.06, OR, 0.005);
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2, P = (t: number, r: number, y: number): V => [rx + Math.cos(t) * r, y, hp.z + Math.sin(t) * r];
        poly('flat', [P(a, R0, ry), P(b, R0, ry), P(b, R1, ry), P(a, R1, ry)], OR, null, UP);
        poly('flat', [P(a, R1, ry), P(b, R1, ry), P(b, R1, ry - 0.03), P(a, R1, ry - 0.03)], mul(OR, 0.85) as V, null, [Math.cos((a + b) / 2), 0, Math.sin((a + b) / 2)]);
        if (k % 1 === 0) blade(P(a, 0.22, ry - 0.03), P(a + 0.4, 0.13, ry - 0.42), 0.01, [1.7, 1.7, 1.7], k * 0.37);
      }
    }
    // --- playground: sand, colourful worn picket fence, swings, slide, climbing frame
    const PG = rc.playground;
    poly('sand', [[PG.x0 + 0.1, 0.03, PG.z0 + 0.1], [PG.x1 - 0.1, 0.03, PG.z0 + 0.1], [PG.x1 - 0.1, 0.03, PG.z1 - 0.1], [PG.x0 + 0.1, 0.03, PG.z1 - 0.1]], [1.02, 1.0, 0.98], null, UP);
    // v1.154.0 (Dainis: "tiny rainbow planks don't fit"): the same chunky plank fence as Warehouse 1 + 2 — wide pointed
    // planks in natural wood, teal posts with yellow caps, two rails on the inside
    const TEAL: V = [0.45, 0.95, 1.0], CAPY: V = [1.4, 1.1, 0.4], donePost = new Set<string>();
    for (const f of rc.fence) {
      const alongX = f.x1 - f.x0 > f.z1 - f.z0, L0 = alongX ? f.x0 : f.z0, L1 = alongX ? f.x1 : f.z1, c = alongX ? (f.z0 + f.z1) / 2 : (f.x0 + f.x1) / 2;
      const inSide = alongX ? (c > (PG.z0 + PG.z1) / 2 ? -1 : 1) : (c > (PG.x0 + PG.x1) / 2 ? -1 : 1);
      const box = (m: 'wood' | 'planks' | 'flat', a0: number, a1: number, y0: number, y1: number, c0: number, c1: number, col: V, bev = 0.02) => alongX ? bbox(m, a0, y0, c + c0, a1, y1, c + c1, col, bev, true) : bbox(m, c + c0, y0, a0, c + c1, y1, a1, col, bev, true);
      const np = Math.max(1, Math.round((L1 - L0) / 2.2)), posts: number[] = [];
      for (let i = 0; i <= np; i++) posts.push(L0 + ((L1 - L0) * i) / np);
      for (const y of [0.22, 0.6]) box('wood', L0 + 0.1, L1 - 0.1, y, y + 0.1, inSide > 0 ? 0.05 : -0.11, inSide > 0 ? 0.11 : -0.05, [0.85, 0.74, 0.62], 0.02);
      const pw = 0.2, gap = 0.07;
      for (let a2 = L0 + 0.16; a2 + pw < L1 - 0.1; a2 += pw + gap) {
        if (posts.some((pp) => a2 < pp + 0.14 && a2 + pw > pp - 0.14)) continue;
        const h = f.h - 0.06 + rr() * 0.06, t2 = 0.92 + rr() * 0.14, col: V = [t2 * 1.05, t2 * 0.86, t2 * 0.66];
        box('planks', a2, a2 + pw, 0.03, h, -0.035, 0.035, col, 0.015);
        const m = a2 + pw / 2; // pointed top
        if (alongX) { poly('planks', [[a2, h, c - 0.035], [m, h + 0.1, c - 0.035], [m, h + 0.1, c + 0.035], [a2, h, c + 0.035]], col, [m, h, c]); poly('planks', [[a2 + pw, h, c - 0.035], [a2 + pw, h, c + 0.035], [m, h + 0.1, c + 0.035], [m, h + 0.1, c - 0.035]], col, [m, h, c]);
          poly('planks', [[a2, h, c - 0.035], [a2 + pw, h, c - 0.035], [m, h + 0.1, c - 0.035]], col, [m, h, c]); poly('planks', [[a2, h, c + 0.035], [a2 + pw, h, c + 0.035], [m, h + 0.1, c + 0.035]], col, [m, h, c]); }
        else { poly('planks', [[c - 0.035, h, a2], [c - 0.035, h + 0.1, m], [c + 0.035, h + 0.1, m], [c + 0.035, h, a2]], col, [c, h, m]); poly('planks', [[c - 0.035, h, a2 + pw], [c + 0.035, h, a2 + pw], [c + 0.035, h + 0.1, m], [c - 0.035, h + 0.1, m]], col, [c, h, m]);
          poly('planks', [[c - 0.035, h, a2], [c - 0.035, h, a2 + pw], [c - 0.035, h + 0.1, m]], col, [c, h, m]); poly('planks', [[c + 0.035, h, a2], [c + 0.035, h, a2 + pw], [c + 0.035, h + 0.1, m]], col, [c, h, m]); }
      }
      for (const pp of posts) { const key = (alongX ? [pp, c] : [c, pp]).map((v) => Math.round(v * 2)).join(','); if (donePost.has(key)) continue; donePost.add(key); box('flat', pp - 0.1, pp + 0.1, 0, f.h + 0.18, -0.1, 0.1, TEAL, 0.03); box('flat', pp - 0.13, pp + 0.13, f.h + 0.18, f.h + 0.28, -0.13, 0.13, CAPY, 0.03); }
    }
    { // swings
      const S = rc.swings, RED: V = [1.25, 0.42, 0.35];
      for (const sx of [-1.75, 1.75]) for (const sz of [-0.8, 0.8]) { const ox = sz > 0 ? 0.02 : -0.02; beam('flat', [S.x + sx + ox, -0.02, S.z + sz], [S.x + sx + ox, 2.3, S.z], 0.16, 0.16, RED, [1, 0, 0]); } // the two legs of an A side: 4 cm apart, never in one plane
      beam('flat', [S.x - 1.95, 2.34, S.z], [S.x + 1.95, 2.34, S.z], 0.2, 0.2, [1.4, 1.1, 0.4], [0, 0, 1]);
      for (const ox of [-0.75, 0.75]) {
        for (const cx2 of [-0.25, 0.25]) beam('flat', [S.x + ox + cx2, 2.28, S.z], [S.x + ox + cx2, 0.5, S.z], 0.025, 0.025, [0.35, 0.36, 0.4], [1, 0, 0]);
        bbox('flat', S.x + ox - 0.32, 0.42, S.z - 0.16, S.x + ox + 0.32, 0.52, S.z + 0.16, [0.45, 0.95, 1.0], 0.04);
      }
    }
    { // slide: tower, roof, ladder, chute
      const L = rc.slide, YEL: V = [1.45, 1.15, 0.35], BLU: V = [0.4, 0.75, 1.3], GRN: V = [0.5, 1.05, 0.55];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) bbox('flat', L.x + sx * 0.53 - 0.08, 0, L.z + sz * 0.53 - 0.08, L.x + sx * 0.53 + 0.08, 2.3, L.z + sz * 0.53 + 0.08, YEL, 0.03);
      bbox('wood', L.x - 0.6, 1.45, L.z - 0.6, L.x + 0.6, 1.55, L.z + 0.6, WOODC, 0.02);
      for (const sx of [-1, 1]) { bbox('flat', L.x + sx * 0.53 - 0.03, 1.95, L.z - 0.48, L.x + sx * 0.53 + 0.03, 2.0, L.z + 0.48, GRN, 0.01); bbox('flat', L.x + sx * 0.53 - 0.02, 1.55, L.z - 0.02, L.x + sx * 0.53 + 0.02, 1.95, L.z + 0.02, GRN, 0.005); }
      const top: V = [L.x, 2.85, L.z], E = (sx: number, sz: number): V => [L.x + sx * 0.75, 2.3, L.z + sz * 0.75], ring = [E(-1, -1), E(1, -1), E(1, 1), E(-1, 1)];
      for (let i = 0; i < 4; i++) { poly('flat', [ring[i], ring[(i + 1) % 4], top], i % 2 ? BLU : mul(BLU, 0.9) as V, [L.x, 1, L.z]); poly('flat', [ring[(i + 1) % 4], ring[i], [L.x, 2.75, L.z]], [0.3, 0.5, 0.8], [L.x, 4, L.z]); }
      for (const sx of [-0.25, 0.25]) beam('flat', [L.x + sx, -0.02, L.z + 1.35], [L.x + sx, 1.58, L.z + 0.6], 0.06, 0.06, YEL, [1, 0, 0]);
      for (let i = 1; i <= 5; i++) { const t = i / 6, y = t * 1.55, zz = L.z + 1.35 - t * 0.75; beam('flat', [L.x - 0.24, y, zz], [L.x + 0.24, y, zz], 0.04, 0.04, GRN, [0, 0, 1]); } // rungs end inside the rails
      const z0 = L.z - 0.6, z1 = L.z - 3.6, y0 = 1.5, y1 = 0.38, hw = 0.33;
      poly('flat', [[L.x - hw, y0, z0], [L.x + hw, y0, z0], [L.x + hw, y1, z1], [L.x - hw, y1, z1]], BLU, null, [0, 1, -0.4]);
      poly('flat', [[L.x - hw, y0 - 0.05, z0], [L.x + hw, y0 - 0.05, z0], [L.x + hw, y1 - 0.05, z1], [L.x - hw, y1 - 0.05, z1]], [0.3, 0.5, 0.85], null, [0, -1, 0.4]);
      for (const sx of [-1, 1]) beam('flat', [L.x + sx * (hw + 0.03), y0 + 0.1, z0], [L.x + sx * (hw + 0.03), y1 + 0.1, z1], 0.06, 0.3, YEL, [1, 0, 0]);
      bbox('flat', L.x - 0.3, 0, z1 + 0.05, L.x + 0.3, y1 - 0.06, z1 + 0.15, YEL, 0.01);
    }
    { // climbing frame
      const K2 = rc.climber, h2 = K2.s / 2, GRN: V = [0.5, 1.05, 0.55], ORG: V = [1.5, 0.75, 0.3];
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) beam('flat', [K2.x + sx * h2, -0.02, K2.z + sz * h2], [K2.x + sx * h2, K2.s + 0.04, K2.z + sz * h2], 0.16, 0.16, GRN, [1, 0, 0]);
      for (const y of [0.7, 1.45, K2.s]) {
        for (const sz of [-1, 1]) beam('flat', [K2.x - h2 + 0.05, y, K2.z + sz * h2], [K2.x + h2 - 0.05, y, K2.z + sz * h2], 0.09, 0.09, ORG, [0, 0, 1]);
        for (const sx of [-1, 1]) beam('flat', [K2.x + sx * h2, y + 0.11, K2.z - h2 + 0.05], [K2.x + sx * h2, y + 0.11, K2.z + h2 - 0.05], 0.08, 0.08, ORG, [1, 0, 0]);
      }
      for (let i = 1; i < 4; i++) beam('flat', [K2.x - h2 + (i * K2.s) / 4, K2.s + 0.06, K2.z - h2 + 0.08], [K2.x - h2 + (i * K2.s) / 4, K2.s + 0.06, K2.z + h2 - 0.08], 0.07, 0.07, ORG, [1, 0, 0]);
    }
    // --- picnic shelter: concrete base, six posts, gable roof (ridge along x), tables
    const SH = rc.shelter, o = 0.4;
    bbox('concrete', SH.x - SH.hx - 0.3, -0.02, SH.z - SH.hz - 0.3, SH.x + SH.hx + 0.3, 0.07, SH.z + SH.hz + 0.3, [1.06, 1.04, 0.98], 0.02);
    for (const px of [-1, 0, 1]) for (const pz of [-1, 1]) bbox('wood', SH.x + px * (SH.hx - 0.15) - 0.1, 0.07, SH.z + pz * (SH.hz - 0.15) - 0.1, SH.x + px * (SH.hx - 0.15) + 0.1, SH.eave - 0.16, SH.z + pz * (SH.hz - 0.15) + 0.1, WOODC, 0.02);
    for (const pz of [-1, 1]) bbox('wood', SH.x - SH.hx, SH.eave - 0.18, SH.z + pz * (SH.hz - 0.15) - 0.12, SH.x + SH.hx, SH.eave, SH.z + pz * (SH.hz - 0.15) + 0.12, DARKW, 0.02);
    const RF: V = [0.55, 0.92, 0.85], rx0 = SH.x - SH.hx - o, rx1 = SH.x + SH.hx + o;
    for (const pz of [-1, 1]) {
      const zE = SH.z + pz * (SH.hz + o);
      poly('roof', [[rx0, SH.eave, zE], [rx1, SH.eave, zE], [rx1, SH.apex, SH.z], [rx0, SH.apex, SH.z]], RF, [SH.x, SH.eave - 2, SH.z]);
      poly('planks', [[rx0 + 0.05, SH.eave - 0.1, SH.z + pz * (SH.hz + o - 0.05)], [rx1 - 0.05, SH.eave - 0.1, SH.z + pz * (SH.hz + o - 0.05)], [rx1 - 0.05, SH.apex - 0.12, SH.z], [rx0 + 0.05, SH.apex - 0.12, SH.z]], [0.95, 0.8, 0.62], [SH.x, SH.apex + 3, SH.z]);
    }
    for (const px of [-1, 1]) poly('planks', [[SH.x + px * (SH.hx + 0.02), SH.eave, SH.z - SH.hz - 0.02], [SH.x + px * (SH.hx + 0.02), SH.eave, SH.z + SH.hz + 0.02], [SH.x + px * (SH.hx + 0.02), SH.apex - 0.06, SH.z]], [1.0, 0.82, 0.62], [SH.x, SH.eave, SH.z]);
    rc.tables.forEach((T, i) => picnicTable(T, i < 2 ? 0.07 : 0));
    rc.walls.forEach(stoneWall);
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
    const c = smooth(p.pts), R = rng(pi * 4111 + 5), L: P3[] = [], Rr: P3[] = [], y = GY + (pi === 0 ? 4 : pi + 8) * 0.004; // (Dec 2026: the forest trails are gone; the heights stay as before) each path its own height: no two lie in one plane at a crossing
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
  /** v1.154.0: old dry-stone wall on a spawn divider — bevelled stone blocks in courses, jagged top, moss caps. */
  function dryWall(w: StoneWall) {
    const R = rng(w.seed), STONE: V = [1.02, 0.97, 0.88], MOSS: V = [0.62, 0.9, 0.38];
    let y = 0, row = 0;
    const topAt = (z: number) => 3.45 + 0.4 * Math.sin(z * 0.37 + w.seed) + 0.25 * Math.sin(z * 1.3 + w.seed * 2);
    while (y < 4.3 && row < 7) {
      const ch = 0.6 + R() * 0.14; let z = w.z0 + (row % 2 ? -0.45 : 0) * R();
      if (z < w.z0) z = w.z0;
      while (z < w.z1 - 0.05) {
        const len = Math.min(0.9 + R() * 0.9, w.z1 - z), zc = z + len / 2;
        if (y < topAt(zc) || (y < 3.36)) {
          const k = 0.88 + R() * 0.2, jf = (R() - 0.5) * 0.08, jb = (R() - 0.5) * 0.08, hh = ch - 0.025 - R() * 0.04;
          bbox('concrete', w.x - w.t / 2 - jf, y, z + 0.015, w.x + w.t / 2 + jb, y + hh, z + len - 0.015, [STONE[0] * k, STONE[1] * k, STONE[2] * k], q === 0 ? 0.03 : 0.07);
          if (y + ch >= topAt(zc) - 0.01 && y + ch > 3.3 && R() < 0.55) // moss cap on the top stones
            bbox('flat', w.x - w.t / 2 + 0.06, y + hh, z + 0.12, w.x + w.t / 2 - 0.06, y + hh + 0.07, z + len - 0.12, mul(MOSS, 0.9 + R() * 0.2) as V, 0.03);
        }
        z += len;
      }
      y += ch; row++;
    }
    if (w.hut) wallHut(w.hut);
  }
  /** Plank hut leaning on the wall: painted board walls, corner posts, door open flat against the front, sloped roof. */
  function wallHut(h: Hut) {
    const R = rng(h.seed), s = h.side, xw = s > 0 ? h.x0 : h.x1, xo = s > 0 ? h.x1 : h.x0, T = 0.14, H = h.h;
    const PAINT: V = [0.72, 0.98, 1.08], POST: V = [0.95, 0.66, 0.46], ROOF: V = [0.95, 0.62, 0.5], DOOR: V = [0.66, 1.02, 0.62];
    const fx0 = Math.min(xo, xo - s * T), fx1 = Math.max(xo, xo - s * T);
    bbox('planks', fx0, 0, h.z0 + 0.1, fx1, H, h.door[0], PAINT, 0.02);
    bbox('planks', fx0, 0, h.door[1], fx1, H, h.z1 - 0.1, PAINT, 0.02);
    bbox('planks', fx0, 2.18, h.door[0], fx1, H - 0.01, h.door[1], PAINT, 0.02);
    for (const [za, zb] of [[h.z0, h.z0 + T], [h.z1 - T, h.z1]]) bbox('planks', h.x0 + (s < 0 ? 0.1 : 0), 0, za, h.x1 - (s > 0 ? 0.1 : 0), H, zb, mul(PAINT, 0.94) as V, 0.02);
    for (const z of [h.z0 + 0.06, h.z1 - 0.06]) bbox('wood', xo - 0.11, 0, z - 0.11, xo + 0.11, H + 0.12, z + 0.11, POST, 0.03); // corner posts
    for (const [za, zb] of [[h.door[0] - 0.12, h.door[0] + 0.02], [h.door[1] - 0.02, h.door[1] + 0.12]]) bbox('wood', fx0 - 0.05, 0, za, fx1 + 0.05, 2.08, zb, POST, 0.015); // door frame
    bbox('wood', fx0 - 0.08, 2.05, h.door[0] - 0.16, fx1 + 0.08, 2.22, h.door[1] + 0.16, POST, 0.015);
    // door swung open 180° flat against the outside of the front wall
    // two door leaves swung open flat against the outside of the front wall
    const dx0 = s > 0 ? xo + 0.1 : xo - 0.15, dw = (h.door[1] - h.door[0]) / 2 - 0.04;
    bbox('planks', dx0, 0.05, h.door[1] + 0.14, dx0 + 0.05, 2.0, h.door[1] + 0.14 + dw, DOOR, 0.015);
    bbox('planks', dx0 + 0.005, 0.05, h.door[0] - 0.14 - dw, dx0 + 0.055, 2.0, h.door[0] - 0.14, mul(DOOR, 0.95) as V, 0.015);
    // sloped roof slab: high at the wall, low over the front
    const yh = H + 0.5, yl = H + 0.08, r0 = h.z0 - 0.3, r1 = h.z1 + 0.3, xa = xw, xb = xo + s * 0.35, th = 0.09;
    const top: P3[] = [[xa, yh, r0], [xa, yh, r1], [xb, yl, r1], [xb, yl, r0]], bot = top.map((p) => [p[0], p[1] - th, p[2]] as P3), C: P3 = [(xa + xb) / 2, (yh + yl) / 2 - th / 2, (r0 + r1) / 2];
    poly('planks', top, ROOF, C, undefined, { g: [0, 0, 1] }); poly('planks', bot, mul(ROOF, 0.7) as V, C, undefined, { g: [0, 0, 1] });
    for (let i = 0; i < 4; i++) { const a = top[i], b = top[(i + 1) % 4], c = bot[(i + 1) % 4], d = bot[i]; poly('wood', [a, b, c, d], mul(ROOF, 0.85) as V, C); }
    // roof under-beams across the hut (under the slab)
    for (const z of [h.z0 + 0.6, (h.z0 + h.z1) / 2, h.z1 - 0.6]) { const yb = Math.min(yh, yl) - th - 0.12;
      bbox('wood', Math.min(xa, xb), yb, z - 0.06, Math.max(xa, xb), yb + 0.11, z + 0.06, POST, 0.02); }
    void R;
  }
  for (const w of V.walls ?? []) dryWall(w);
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
    for (const mesh of toonMeshes(scene, g.bufs, q, undefined, 'tree_', 48)) { this.meshes.push(mesh); this.stats.triangles += mesh.getTotalIndices() / 3; }
    this.stats.drawCalls = this.meshes.length;
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
