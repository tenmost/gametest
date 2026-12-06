// Geometry BUILDER: bevelled boxes, tapered limbs, cylinders, low-poly spheres and extruded shapes, all merged
// into ONE vertex buffer (positions, normals, atlas UVs, vertex colours and — for characters — bone weights).
// One builder = one mesh = one draw call. Flat-shaded bevels give the stylised "chunky but not blocks" look.
import { T, type Tile, tileRect } from './atlas';
declare const BABYLON: any;

export type V3 = [number, number, number];
export interface Place {
  p?: V3; // position
  r?: V3; // rotation (radians, applied Y then X then Z)
  s?: V3; // scale
}
export interface Paint {
  c?: string; // colour (hex)
  t?: Tile; // atlas tile
  bone?: number; // bone index (skinned characters)
  uv?: [number, number]; // UV repeat within the tile (≤1 uses part of the tile)
  dark?: number; // darken edges/bevels a little (0..1) — fake ambient occlusion
}

const hex = (h: string): V3 => {
  const n = parseInt(h.replace('#', ''), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
export const shade = (h: string, k: number) => { const [r, g, b] = hex(h); const f = (v: number) => Math.round(Math.max(0, Math.min(1, v * k)) * 255).toString(16).padStart(2, '0'); return '#' + f(r) + f(g) + f(b); };
export const mix = (a: string, b: string, k: number) => { const A = hex(a), Bc = hex(b); const f = (i: number) => Math.round((A[i] + (Bc[i] - A[i]) * k) * 255).toString(16).padStart(2, '0'); return '#' + f(0) + f(1) + f(2); };

// ---------------------------------------------------------------- tiny matrix (rotation Y·X·Z, then scale)
function mat(pl: Place) {
  const [rx, ry, rz] = pl.r ?? [0, 0, 0], [sx, sy, sz] = pl.s ?? [1, 1, 1], [px, py, pz] = pl.p ?? [0, 0, 0];
  const cx = Math.cos(rx), sX = Math.sin(rx), cy = Math.cos(ry), sY = Math.sin(ry), cz = Math.cos(rz), sZ = Math.sin(rz);
  // R = Ry * Rx * Rz
  const rzm = [[cz, -sZ, 0], [sZ, cz, 0], [0, 0, 1]], rxm = [[1, 0, 0], [0, cx, -sX], [0, sX, cx]], rym = [[cy, 0, sY], [0, 1, 0], [-sY, 0, cy]];
  const mul = (a: number[][], b: number[][]) => a.map((row, i) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
  const R = mul(mul(rym, rxm), rzm);
  return {
    pt: (v: V3): V3 => { const x = v[0] * sx, y = v[1] * sy, z = v[2] * sz; return [R[0][0] * x + R[0][1] * y + R[0][2] * z + px, R[1][0] * x + R[1][1] * y + R[1][2] * z + py, R[2][0] * x + R[2][1] * y + R[2][2] * z + pz]; },
    nr: (n: V3): V3 => {
      const x = n[0] / sx, y = n[1] / sy, z = n[2] / sz;
      const o: V3 = [R[0][0] * x + R[0][1] * y + R[0][2] * z, R[1][0] * x + R[1][1] * y + R[1][2] * z, R[2][0] * x + R[2][1] * y + R[2][2] * z];
      const l = Math.hypot(o[0], o[1], o[2]) || 1; return [o[0] / l, o[1] / l, o[2] / l];
    },
  };
}
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Local triangle soup produced by a primitive (before placing). */
interface Tri { a: V3; b: V3; c: V3; na: V3; nb: V3; nc: V3; ua: [number, number]; ub: [number, number]; uc: [number, number]; edge?: number }

export class Geo {
  pos: number[] = []; nrm: number[] = []; uvs: number[] = []; col: number[] = []; ind: number[] = [];
  bIdx: number[] = []; bW: number[] = [];
  skinned: boolean;
  constructor(skinned = false) { this.skinned = skinned; }
  get vertCount() { return this.pos.length / 3; }

  private push(tris: Tri[], pl: Place, pt: Paint) {
    const m = mat(pl);
    const rgb = hex(pt.c ?? '#cccccc'), [u0, v0, u1, v1] = tileRect(pt.t ?? T.PLAIN), [ru, rv] = pt.uv ?? [1, 1];
    const dark = pt.dark ?? 0.12, bone = pt.bone ?? 0;
    for (const t of tris) {
      const A = m.pt(t.a), Bp = m.pt(t.b), C = m.pt(t.c);
      const nA = m.nr(t.na), nB = m.nr(t.nb), nC = m.nr(t.nc);
      // Wind so the face points along its normal (Babylon: clockwise = front in its left-handed system).
      const geomN = cross(sub(Bp, A), sub(C, A));
      const avgN: V3 = [nA[0] + nB[0] + nC[0], nA[1] + nB[1] + nC[1], nA[2] + nB[2] + nC[2]];
      const flip = dot(geomN, avgN) > 0;
      const vs: [V3, V3, [number, number]][] = flip ? [[A, nA, t.ua], [C, nC, t.uc], [Bp, nB, t.ub]] : [[A, nA, t.ua], [Bp, nB, t.ub], [C, nC, t.uc]];
      const k = 1 - (t.edge ? dark : 0);
      for (const [p, n, uv] of vs) {
        this.ind.push(this.vertCount);
        this.pos.push(p[0], p[1], p[2]); this.nrm.push(n[0], n[1], n[2]);
        const uu = ((uv[0] * ru) % 1 + 1) % 1, vv = ((uv[1] * rv) % 1 + 1) % 1;
        this.uvs.push(u0 + (u1 - u0) * (ru > 1 ? uu : uv[0] * ru), v0 + (v1 - v0) * (rv > 1 ? vv : uv[1] * rv));
        this.col.push(rgb[0] * k, rgb[1] * k, rgb[2] * k, 1);
        if (this.skinned) { this.bIdx.push(bone, 0, 0, 0); this.bW.push(1, 0, 0, 0); }
      }
    }
    return this;
  }

  // ------------------------------------------------------------ primitives
  /** Bevelled (chamfered) box centred on the origin. `top` scales the +Y face (taper), `bev` = bevel size. */
  box(w: number, h: number, d: number, pl: Place = {}, pt: Paint = {}, o: { bev?: number; top?: [number, number]; bot?: [number, number] } = {}) {
    const bev = Math.min(o.bev ?? Math.min(w, h, d) * 0.18, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
    const hx = w / 2, hy = h / 2, hz = d / 2, [tx, tz] = o.top ?? [1, 1], [bx, bz] = o.bot ?? [1, 1];
    // vertex at sign (sx,sy,sz) with inset on the axes not along the face normal
    const P = (sx: number, sy: number, sz: number, ax: number): V3 => {
      const ix = ax === 0 ? hx : hx - bev, iy = ax === 1 ? hy : hy - bev, iz = ax === 2 ? hz : hz - bev;
      const kx = sy > 0 ? tx : bx, kz = sy > 0 ? tz : bz;
      return [sx * ix * kx, sy * iy, sz * iz * kz];
    };
    const tris: Tri[] = [];
    const quad = (a: V3, b: V3, c: V3, d2: V3, n: V3, uv: [number, number][], edge = 0) => {
      tris.push({ a, b, c, na: n, nb: n, nc: n, ua: uv[0], ub: uv[1], uc: uv[2], edge });
      tris.push({ a, b: c, c: d2, na: n, nb: n, nc: n, ua: uv[0], ub: uv[2], uc: uv[3], edge });
    };
    const faceN = (a: V3, b: V3, c: V3, want: V3) => { let n = norm(cross(sub(b, a), sub(c, a))); if (dot(n, want) < 0) n = [-n[0], -n[1], -n[2]]; return n; };
    // 6 faces
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, cs: V3[] = [];
      for (const [su, sv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const sg: V3 = [0, 0, 0]; sg[ax] = s; sg[u] = su; sg[v] = sv; cs.push(P(sg[0], sg[1], sg[2], ax)); }
      const want: V3 = [0, 0, 0]; want[ax] = s;
      // planar UV: map the face's two tangent axes to 0..1
      const ext = [w, h, d], uvOf = (p: V3): [number, number] => {
        const a = ax === 1 ? 0 : ax === 0 ? 2 : 0, b = ax === 1 ? 2 : 1;
        return [p[a] / ext[a] + 0.5, p[b] / ext[b] + 0.5];
      };
      quad(cs[0], cs[1], cs[2], cs[3], faceN(cs[0], cs[1], cs[2], want), cs.map(uvOf));
    }
    // 12 edge strips
    for (let a1 = 0; a1 < 3; a1++) for (let a2 = a1 + 1; a2 < 3; a2++) {
      const a3 = 3 - a1 - a2;
      for (const s1 of [-1, 1]) for (const s2 of [-1, 1]) {
        const g = (ax: number, s3: number): V3 => { const sg: V3 = [0, 0, 0]; sg[a1] = s1; sg[a2] = s2; sg[a3] = s3; return P(sg[0], sg[1], sg[2], ax); };
        const want: V3 = [0, 0, 0]; want[a1] = s1; want[a2] = s2;
        const a = g(a1, -1), b = g(a1, 1), c = g(a2, 1), d2 = g(a2, -1);
        quad(a, b, c, d2, faceN(a, b, c, norm(want)), [[0.48, 0.48], [0.52, 0.48], [0.52, 0.52], [0.48, 0.52]], 1);
      }
    }
    // 8 corners
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const a = P(sx, sy, sz, 0), b = P(sx, sy, sz, 1), c = P(sx, sy, sz, 2);
      const n = faceN(a, b, c, norm([sx, sy, sz]));
      tris.push({ a, b, c, na: n, nb: n, nc: n, ua: [0.5, 0.5], ub: [0.5, 0.5], uc: [0.5, 0.5], edge: 1 });
    }
    return this.push(tris, pl, pt);
  }

  /** Cylinder / cone along Y (centred). `sides` 6–12 for low-poly; `smooth` = shaded round. */
  cyl(rBot: number, rTop: number, h: number, pl: Place = {}, pt: Paint = {}, o: { sides?: number; smooth?: boolean; caps?: boolean; arc?: number } = {}) {
    const n = o.sides ?? 8, tris: Tri[] = [], hy = h / 2, arc = o.arc ?? Math.PI * 2, full = arc >= Math.PI * 2 - 1e-6;
    const slope = (rBot - rTop) / h;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * arc, a1 = ((i + 1) / n) * arc;
      const p = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
      const nn = (a: number): V3 => norm([Math.cos(a), slope, Math.sin(a)]);
      const am = (a0 + a1) / 2, nA = o.smooth ? nn(a0) : nn(am), nB = o.smooth ? nn(a1) : nn(am);
      const u0 = i / n, u1 = (i + 1) / n;
      const A = p(a0, rBot, -hy), Bp = p(a1, rBot, -hy), C = p(a1, rTop, hy), D = p(a0, rTop, hy);
      tris.push({ a: A, b: Bp, c: C, na: nA, nb: nB, nc: nB, ua: [u0, 0], ub: [u1, 0], uc: [u1, 1] });
      tris.push({ a: A, b: C, c: D, na: nA, nb: nB, nc: nA, ua: [u0, 0], ub: [u1, 1], uc: [u0, 1] });
      if (o.caps !== false && full) {
        const up: V3 = [0, 1, 0], dn: V3 = [0, -1, 0];
        if (rTop > 0) tris.push({ a: [0, hy, 0], b: D, c: C, na: up, nb: up, nc: up, ua: [0.5, 0.5], ub: [0.5 + Math.cos(a0) / 2, 0.5 + Math.sin(a0) / 2], uc: [0.5 + Math.cos(a1) / 2, 0.5 + Math.sin(a1) / 2] });
        if (rBot > 0) tris.push({ a: [0, -hy, 0], b: Bp, c: A, na: dn, nb: dn, nc: dn, ua: [0.5, 0.5], ub: [0.5 + Math.cos(a1) / 2, 0.5 + Math.sin(a1) / 2], uc: [0.5 + Math.cos(a0) / 2, 0.5 + Math.sin(a0) / 2] });
      }
    }
    return this.push(tris, pl, pt);
  }

  /** Low-poly ellipsoid. */
  ball(rx: number, ry: number, rz: number, pl: Place = {}, pt: Paint = {}, o: { seg?: number; smooth?: boolean; half?: boolean } = {}) {
    const seg = o.seg ?? 8, rings = Math.max(3, Math.round(seg / 2)), tris: Tri[] = [];
    const top = o.half ? rings / 2 : rings;
    const p = (i: number, j: number): V3 => { const th = (j / rings) * Math.PI, ph = (i / seg) * Math.PI * 2; return [Math.sin(th) * Math.cos(ph) * rx, Math.cos(th) * ry, Math.sin(th) * Math.sin(ph) * rz]; };
    const nrm = (q: V3): V3 => norm([q[0] / (rx * rx), q[1] / (ry * ry), q[2] / (rz * rz)]);
    for (let j = 0; j < top; j++) for (let i = 0; i < seg; i++) {
      const a = p(i, j), b = p(i + 1, j), c = p(i + 1, j + 1), d = p(i, j + 1);
      const fl = nrm([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2]);
      const N = (q: V3) => (o.smooth !== false ? nrm(q) : fl);
      const uv = (ii: number, jj: number): [number, number] => [ii / seg, 1 - jj / rings];
      if (j > 0) tris.push({ a, b, c, na: N(a), nb: N(b), nc: N(c), ua: uv(i, j), ub: uv(i + 1, j), uc: uv(i + 1, j + 1) });
      if (j < rings - 1) tris.push({ a, b: c, c: d, na: N(a), nb: N(c), nc: N(d), ua: uv(i, j), ub: uv(i + 1, j + 1), uc: uv(i, j + 1) });
    }
    if (o.half) { // flat base
      for (let i = 0; i < seg; i++) { const a = p(i, top), b = p(i + 1, top), dn: V3 = [0, -1, 0]; tris.push({ a: [0, a[1], 0], b, c: a, na: dn, nb: dn, nc: dn, ua: [0.5, 0.5], ub: [0.5, 0.5], uc: [0.5, 0.5] }); }
    }
    return this.push(tris, pl, pt);
  }

  /** 2D outline (x,y) extruded along Z by `depth`, with a small bevel on the front/back rims. */
  extrude(poly: [number, number][], depth: number, pl: Place = {}, pt: Paint = {}, o: { bev?: number; sharp?: boolean } = {}) {
    const tris: Tri[] = [], hz = depth / 2, n = poly.length, bev = o.bev ?? 0;
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    for (const [x, y] of poly) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); }
    const uv = (x: number, y: number): [number, number] => [(x - minx) / (maxx - minx || 1), (y - miny) / (maxy - miny || 1)];
    // centroid for bevel inset
    const cx = poly.reduce((s, p) => s + p[0], 0) / n, cy = poly.reduce((s, p) => s + p[1], 0) / n;
    const inset = (p: [number, number]): [number, number] => { if (!bev) return p; const dx = p[0] - cx, dy = p[1] - cy, l = Math.hypot(dx, dy) || 1; const k = Math.max(0, l - bev) / l; return [cx + dx * k, cy + dy * k]; };
    const fz = hz + (bev ? bev * 0.6 : 0);
    // caps (triangulated by ear clipping)
    const idx = earcut(poly);
    for (const s of [-1, 1]) {
      const N: V3 = [0, 0, s];
      for (let i = 0; i < idx.length; i += 3) {
        const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => inset(poly[k]));
        tris.push({ a: [a[0], a[1], s * fz], b: [b[0], b[1], s * fz], c: [c[0], c[1], s * fz], na: N, nb: N, nc: N, ua: uv(a[0], a[1]), ub: uv(b[0], b[1]), uc: uv(c[0], c[1]) });
      }
    }
    // sides
    let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const ccw = area > 0;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const ex = b[0] - a[0], ey = b[1] - a[1]; let N: V3 = norm(ccw ? [ey, -ex, 0] : [-ey, ex, 0]);
      const L = Math.hypot(ex, ey);
      const A: V3 = [a[0], a[1], -hz], Bp: V3 = [b[0], b[1], -hz], C: V3 = [b[0], b[1], hz], D: V3 = [a[0], a[1], hz];
      tris.push({ a: A, b: Bp, c: C, na: N, nb: N, nc: N, ua: [0, 0], ub: [L, 0], uc: [L, 1], edge: o.sharp ? 0 : 1 });
      tris.push({ a: A, b: C, c: D, na: N, nb: N, nc: N, ua: [0, 0], ub: [L, 1], uc: [0, 1], edge: o.sharp ? 0 : 1 });
      if (bev) for (const s of [-1, 1]) { // bevel strip from the side edge to the inset cap
        const ia = inset(a), ib = inset(b), z0 = s * hz, z1 = s * fz;
        const Nb = norm([N[0], N[1], s * 0.8]);
        const P1: V3 = [a[0], a[1], z0], P2: V3 = [b[0], b[1], z0], P3: V3 = [ib[0], ib[1], z1], P4: V3 = [ia[0], ia[1], z1];
        tris.push({ a: P1, b: P2, c: P3, na: Nb, nb: Nb, nc: Nb, ua: [0, 0], ub: [1, 0], uc: [1, 1], edge: 1 });
        tris.push({ a: P1, b: P3, c: P4, na: Nb, nb: Nb, nc: Nb, ua: [0, 0], ub: [1, 1], uc: [0, 1], edge: 1 });
      }
    }
    return this.push(tris, pl, pt);
  }

  /** Chain of tapered cylinders through points (bow limbs, straps, horns). */
  tube(pts: V3[], radii: number[], pl: Place = {}, pt: Paint = {}, o: { sides?: number } = {}) {
    const m = mat(pl);
    for (let i = 0; i < pts.length - 1; i++) {
      const a = m.pt(pts[i]), b = m.pt(pts[i + 1]), d = sub(b, a), L = Math.hypot(d[0], d[1], d[2]);
      const mid: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      // orientation: Y axis → d
      const dir = norm(d), rx = Math.acos(Math.max(-1, Math.min(1, dir[1]))), ry = Math.atan2(dir[0], dir[2]);
      this.cyl(radii[i] * (pl.s?.[0] ?? 1), radii[i + 1] * (pl.s?.[0] ?? 1), L * 1.02, { p: mid, r: [rx, ry, 0] }, pt, { sides: o.sides ?? 6, smooth: true });
    }
    return this;
  }

  /** Append another builder's geometry (optionally re-boned). */
  merge(g: Geo, bone?: number) {
    const off = this.vertCount;
    this.pos.push(...g.pos); this.nrm.push(...g.nrm); this.uvs.push(...g.uvs); this.col.push(...g.col);
    for (const i of g.ind) this.ind.push(i + off);
    if (this.skinned) for (let i = 0; i < g.vertCount; i++) { this.bIdx.push(bone ?? (g.skinned ? g.bIdx[i * 4] : 0), 0, 0, 0); this.bW.push(1, 0, 0, 0); }
    return this;
  }

  /** Build a Babylon mesh from the collected geometry. */
  toMesh(name: string, scene: any, mat?: any) {
    const BB = BABYLON;
    const mesh = new BB.Mesh(name, scene);
    const vd = new BB.VertexData();
    vd.positions = this.pos; vd.normals = this.nrm; vd.uvs = this.uvs; vd.colors = this.col; vd.indices = this.ind;
    if (this.skinned) { vd.matricesIndices = this.bIdx; vd.matricesWeights = this.bW; }
    vd.applyToMesh(mesh, false);
    mesh.useVertexColors = true; mesh.hasVertexAlpha = false;
    if (mat) mesh.material = mat;
    mesh.isPickable = false;
    return mesh;
  }
}

// ---------------------------------------------------------------- ear clipping for simple polygons
function earcut(poly: [number, number][]): number[] {
  const n = poly.length, idx = [...Array(n).keys()], out: number[] = [];
  let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const ccw = area > 0;
  const isConvex = (a: [number, number], b: [number, number], c: [number, number]) => { const cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); return ccw ? cr > 0 : cr < 0; };
  const inside = (p: [number, number], a: [number, number], b: [number, number], c: [number, number]) => {
    const s = (p1: [number, number], p2: [number, number], p3: [number, number]) => (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1]);
    const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < 1000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = poly[ia], b = poly[ib], c = poly[ic];
      if (!isConvex(a, b, c)) continue;
      if (idx.some((k) => k !== ia && k !== ib && k !== ic && inside(poly[k], a, b, c))) continue;
      out.push(ia, ib, ic); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}
