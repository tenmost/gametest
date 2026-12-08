// CONSTRUCTION SITE (v1.123.0, Dainis): the south-west corner where extraction C used to be, next to Warehouse 1.
// An L-shaped yard behind a 2.4 m site hoarding: an unfinished two-storey concrete frame (stairs to the first floor),
// a tower crane that toppled over (its broken jib leans on the first floor — you can walk up it), two sand tipper
// lorries (one tipped its load, one lies on its side), and a big SAND MOUND across the east hoarding: walk up it
// from outside, look into the site, walk down inside. The gate faces the road corner; a fallen hoarding panel on
// the south side lets the S1 spawn in. Pure data (no Babylon): collision, enemy anchors, loot. render/construction
// draws it.
import { v3, type V3 } from './math';
import type { Box } from './mapData';
import type { R2 } from './district';

export const SITE_FENCE_H = 2.4;
/** A hoarding run from a to b (axis-aligned) with gaps [t0, t1] along it (world x or z). */
export interface FenceRun { a: [number, number]; b: [number, number]; gaps: [number, number][] }
/** Sand mound/pile: rounded "hip roof" over a rectangle, slope s, flat top at `top`; collision = terraces. */
export interface Sand { x0: number; z0: number; x1: number; z1: number; s: number; top: number }
export interface Tipper { x: number; z: number; yaw: number; side: boolean; bed: number; color: [number, number, number] }
export interface Construction {
  /** Yard ground (dirt), two rectangles = the L. */
  yard: R2[];
  fence: FenceRun[];
  gate: [number, number]; // z range of the gate in the east run x = gateX
  gateX: number;
  /** Fallen hoarding panel lying flat in the south gap. */
  fallen: R2;
  building: {
    x0: number; z0: number; x1: number; z1: number;
    cols: [number, number][]; colW: number;
    floor1: number; slabT: number; // first-floor slab: top at floor1, thickness slabT
    hole: R2; // stair opening in the first-floor slab
    upper: R2; // the part that has a second slab (top at floor2)
    floor2: number;
    /** columns above the first floor: height above floor1 (stumps on the open side, full on the `upper` side) */
    colUp: number[];
    steps: { x0: number; x1: number; z0: number; z1: number; top: number }[];
    /** brick infill walls [x0, z0, x1, z1, y0, y1] */
    walls: [number, number, number, number, number, number][];
  };
  crane: {
    pad: R2; padH: number;
    stump: R2; stumpTop: number;
    mast: { x0: number; x1: number; z: number; w: number }; // lying along x on the ground
    cab: R2; cabH: number;
    /** jib: from (x, z0, y0) on the ground to (x, z1, y1) on the first floor */
    jib: { x: number; z0: number; z1: number; y0: number; y1: number; w: number; steps: number };
  };
  trucks: Tipper[];
  sand: Sand[];
  /** mound across the east hoarding (also in `sand`, index 0) */
  mound: Sand;
  cabin: R2; cabinH: number;
  toilet: R2;
  bricks: { x: number; z: number; y: number; n: number }[];
  bags: { x: number; z: number }[];
  rebar: { x: number; z: number; l: number };
  drum: { x: number; z: number };
  mixer: { x: number; z: number };
  barrow: { x: number; z: number; yaw: number };
  cones: [number, number][];
  barrels: [number, number][];
  area: { min: V3; max: V3 };
  /** where the road corner cuts into the L (excluded from the area) */
  areaCut: { min: V3; max: V3 };
  scav: V3[];
  loot: V3[];
  /** breakables: x, z, y (floor), tier, kind */
  cases: [number, number, number, 'mid' | 'high', 'crate' | 'barrel'][];
  boxes: Box[];
}

const B = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: Box['kind'] = 'prop'): Box =>
  ({ min: v3(Math.min(x0, x1), y0, Math.min(z0, z1)), max: v3(Math.max(x0, x1), y1, Math.max(z0, z1)), kind });

/** Height of a sand shape at (x, z): hip roof with a rounded top (0 outside). */
export function sandH(s: Sand, x: number, z: number): number {
  const d = Math.min(x - s.x0, s.x1 - x, z - s.z0, s.z1 - z);
  if (d <= 0) return 0;
  const h = d * s.s;
  // soften the top: blend into the flat top over the last 0.6 m
  return h < s.top - 0.6 ? h : Math.min(s.top, s.top - 0.6 + (h - (s.top - 0.6)) * 0.55);
}

/** Collision terraces (rise ≤ 0.4 so players walk up): level k covers where the shape is ≥ (k - ½)·step. */
export function sandBoxes(s: Sand, step = 0.4): Box[] {
  const out: Box[] = [];
  for (let k = 1; ; k++) {
    const want = (k - 0.5) * step;
    if (want > s.top) break;
    // shape ≥ want ⇔ inset by want / s (the rounded top only lowers it a little)
    const inset = want / s.s, x0 = s.x0 + inset, x1 = s.x1 - inset, z0 = s.z0 + inset, z1 = s.z1 - inset;
    if (x1 - x0 < 0.3 || z1 - z0 < 0.3) break;
    out.push(B(x0, (k - 1) * step, z0, x1, Math.min(k * step, s.top), z1, 'hidden'));
  }
  return out;
}

export function buildConstruction(): Construction {
  const X0 = -80.4, XM = -47.5, XE = -30, Z0 = -75.5, ZM = -59.5, ZN = -47.5;
  const yard: R2[] = [[X0, Z0, XM, ZN], [XM, Z0, XE, ZM]];
  const gate: [number, number] = [-57, -50];
  const mound: Sand = { x0: -37, z0: -74, x1: -23.5, z1: -62, s: 0.5, top: 3.0 };
  const fence: FenceRun[] = [
    { a: [X0, ZN], b: [XM, ZN], gaps: [] }, // north (Warehouse 1's fence is 2.5 m further north)
    { a: [XM, ZM], b: [XM, ZN], gaps: [gate] }, // east, upper part: the gate onto the road corner
    { a: [XM, ZM], b: [XE, ZM], gaps: [] },
    { a: [XE, Z0], b: [XE, ZM], gaps: [[-71, -65]] }, // east: buried under the sand mound in the middle
    { a: [X0, Z0], b: [XE, Z0], gaps: [[-66, -62.5]] }, // south: one panel blown over (S1 spawn way in)
    { a: [X0, Z0], b: [X0, ZN], gaps: [] }, // west (the map edge is just behind it)
  ];
  const fallen: R2 = [-66, Z0 + 0.15, -62.5, Z0 + 2.55];

  // ---- the unfinished building: concrete frame, first floor slab, stairs, half a second floor, brick infill
  const bx0 = -77.5, bx1 = -64, bz0 = -73.5, bz1 = -63, colW = 0.5;
  const cxs = [-77.25, -72.75, -68.25, -64.25], czs = [-73.25, -68.25, -63.25];
  const cols: [number, number][] = []; for (const x of cxs) for (const z of czs) cols.push([x, z]);
  const floor1 = 3.6, slabT = 0.3, floor2 = 6.9;
  const upper: R2 = [bx0, bz0, -71, bz1];
  const colUp = cols.map(([x, z], i) => (x < -71 ? floor2 - slabT - floor1 : [1.0, 2.2, 1.6, 0.8, 2.6, 1.3, 1.9, 0.9, 2.4, 1.1, 1.7, 2.0][i]));
  // stairs along the inside of the south wall, rising west; 11 steps of 0.327 m
  const steps: Construction['building']['steps'] = [];
  const N = 11, tread = 0.38, sx = -64.85, sz0 = -72.95, sz1 = -71.55;
  for (let i = 0; i < N; i++) steps.push({ x0: sx - (i + 1) * tread, x1: sx - i * tread, z0: sz0, z1: sz1, top: ((i + 1) * floor1) / N });
  const hole: R2 = [sx - N * tread - 0.02, sz0 - 0.03, -65.6, sz1 + 0.12];
  const wy1 = floor1 - slabT;
  const walls: Construction['building']['walls'] = [
    // west side, ground floor: two bays with a window gap in the middle bay
    [bx0, -73.0, bx0 + 0.25, -68.5, 0, wy1], [bx0, -68.0, bx0 + 0.25, -66.3, 0, wy1], [bx0, -64.7, bx0 + 0.25, -63.5, 0, wy1],
    [bx0, -66.3, bx0 + 0.25, -64.7, 0, 0.95], [bx0, -66.3, bx0 + 0.25, -64.7, 2.25, wy1],
    // south side, ground floor: west bay full, middle bay open (bricks stacked), east bay half built
    [-77.0, bz0, -73.0, bz0 + 0.25, 0, wy1], [-68.0, bz0, -64.5, bz0 + 0.25, 0, 1.45],
    // first floor: a half-built wall on the west side
    [bx0, -73.0, bx0 + 0.25, -68.5, floor1, floor1 + 1.3], [bx0, -68.0, bx0 + 0.25, -66.0, floor1, floor1 + 0.7],
  ];

  // ---- the toppled tower crane: base + stump, mast lying west, cab at the end, jib leaning on the first floor
  const crane: Construction['crane'] = {
    pad: [-58, -52, -54, -48], padH: 0.8,
    stump: [-56.9, -51, -55.1, -49.2], stumpTop: 4.6,
    mast: { x0: -76.4, x1: -58.2, z: -50.1, w: 1.8 },
    cab: [-79.4, -51.9, -76.6, -49.1], cabH: 2.4,
    jib: { x: -76.35, z0: -52, z1: -63.6, y0: 0.0, y1: floor1, w: 1.3, steps: 10 },
  };

  const trucks: Tipper[] = [
    { x: -42.5, z: -68.6, yaw: Math.PI, side: false, bed: 0.62, color: [1.2, 0.62, 0.18] }, // dumped its load (bed up)
    { x: -56.5, z: -72.2, yaw: -Math.PI / 2, side: true, bed: 0.12, color: [0.32, 0.56, 1.05] }, // on its side
  ];
  const sand: Sand[] = [
    mound,
    { x0: -45.0, z0: -64.0, x1: -40.0, z1: -60.0, s: 0.6, top: 1.3 }, // load tipped behind lorry 1
    { x0: -59.5, z0: -70.5, x1: -53.0, z1: -66.0, s: 0.55, top: 1.0 }, // spilled from lorry 2
  ];

  const cabin: R2 = [-62.5, -58.6, -56.5, -56.1], cabinH = 2.7;
  const toilet: R2 = [-79.9, -74.9, -78.8, -73.8];
  const bricks = [
    { x: -71.75, z: -72.95, y: 0, n: 2 }, { x: -70.3, z: -72.95, y: 0, n: 1 }, // in the open middle bay (clear of the stairs)
    { x: -49.9, z: -73.6, y: 0, n: 2 }, { x: -51.4, z: -73.6, y: 0, n: 1 },
    { x: -74.5, z: -65.0, y: floor1, n: 2 }, { x: -66.5, z: -64.2, y: floor1, n: 1 }, // on the first floor
    // v1.179.0 (Dainis: "on the floor with the factory entrance there's nothing to hide behind"): more brick pallets up there
    { x: -71.6, z: -67.3, y: floor1, n: 2 }, // next to the entrance corner
    { x: -66.4, z: -69.6, y: floor1, n: 2 }, // at the top of the stairs
    { x: -70.2, z: -64.4, y: floor1, n: 1 },
  ];
  const bags = [{ x: -48.6, z: -71.5 }];
  const rebar = { x: -53.6, z: -64.6, l: 6 };
  const drum = { x: -50.2, z: -61.4 };
  const mixer = { x: -61.4, z: -67.6 };
  const barrow = { x: -60.0, z: -61.0, yaw: 0.6 };
  const cones: [number, number][] = [[-48.4, -57.6], [-48.4, -49.4], [-66.6, -74.6], [-61.9, -74.6], [-36.0, -61.2]];
  const barrels: [number, number][] = [[-48.6, -48.6], [-49.7, -48.5], [-79.5, -48.5]];

  // ---- collision
  const boxes: Box[] = [];
  const T = 0.1;
  for (const f of fence) {
    const alongX = f.a[1] === f.b[1], lo = alongX ? Math.min(f.a[0], f.b[0]) : Math.min(f.a[1], f.b[1]), hi = alongX ? Math.max(f.a[0], f.b[0]) : Math.max(f.a[1], f.b[1]);
    const cuts = [lo, ...f.gaps.flat().sort((p, q) => p - q), hi];
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const a = cuts[i], b = cuts[i + 1]; if (b - a < 0.05) continue;
      boxes.push(alongX ? B(a, 0, f.a[1] - T, b, SITE_FENCE_H, f.a[1] + T) : B(f.a[0] - T, 0, a, f.a[0] + T, SITE_FENCE_H, b));
    }
  }
  for (const z of [gate[0], gate[1] - 0.36]) boxes.push(B(XM - 0.18, 0, z, XM + 0.18, 4.35, z + 0.36)); // gate posts
  const BD = { x0: bx0, z0: bz0, x1: bx1, z1: bz1 };
  for (const [i, [x, z]] of cols.entries()) {
    boxes.push(B(x - colW / 2, 0, z - colW / 2, x + colW / 2, floor1 - slabT, z + colW / 2)); // ground floor
    boxes.push(B(x - colW / 2, floor1, z - colW / 2, x + colW / 2, floor1 + colUp[i], z + colW / 2)); // upper part
  }
  // first-floor slab around the stair hole
  { const [hx0, hz0, hx1, hz1] = hole, y0 = floor1 - slabT, y1 = floor1;
    boxes.push(B(BD.x0, y0, BD.z0, BD.x1, y1, hz0), B(BD.x0, y0, hz1, BD.x1, y1, BD.z1), B(BD.x0, y0, hz0, hx0, y1, hz1), B(hx1, y0, hz0, BD.x1, y1, hz1)); }
  boxes.push(B(upper[0], floor2 - slabT, upper[1], upper[2], floor2, upper[3]));
  for (const s of steps) boxes.push(B(s.x0, 0, s.z0, s.x1, s.top, s.z1));
  for (const [x0, z0, x1, z1, y0, y1] of walls) boxes.push(B(x0, y0, z0, x1, y1, z1));
  // crane
  { const c = crane;
    boxes.push(B(c.pad[0], 0, c.pad[1], c.pad[2], c.padH, c.pad[3]));
    boxes.push(B(c.stump[0], c.padH, c.stump[1], c.stump[2], c.stumpTop, c.stump[3]));
    boxes.push(B(c.mast.x0, 0, c.mast.z - c.mast.w / 2, c.mast.x1, c.mast.w, c.mast.z + c.mast.w / 2));
    boxes.push(B(c.cab[0], 0, c.cab[1], c.cab[2], c.cabH, c.cab[3]));
    // the jib: thin stepped boxes (rise y1/steps each) so it is a ramp you can walk up and still pass under its high end
    const j = c.jib, n = j.steps, len = j.z0 - j.z1;
    for (let i = 0; i < n; i++) {
      const za = j.z0 - (len * i) / n, zb = j.z0 - (len * (i + 1)) / n, top = j.y0 + ((j.y1 - j.y0) * (i + 1)) / n;
      boxes.push(B(j.x - j.w / 2, Math.max(0, top - 0.55), zb, j.x + j.w / 2, top, za));
    }
  }
  // tipper lorries (footprints; the raised bed is a tall block over the rear)
  { const [a, b] = trucks;
    boxes.push(B(a.x - 1.25, 0, a.z - 4.3, a.x + 1.25, 3.0, a.z - 2.1)); // cab (nose −z)
    boxes.push(B(a.x - 1.25, 0, a.z - 2.1, a.x + 1.25, 1.3, a.z + 4.3)); // chassis
    boxes.push(B(a.x - 1.25, 1.3, a.z + 1.4, a.x + 1.25, 3.6, a.z + 4.3)); // raised bed: low end at the hinge
    boxes.push(B(a.x - 1.25, 2.2, a.z - 0.8, a.x + 1.25, 5.9, a.z + 1.4)); // ... high end (empty space under it)
    boxes.push(B(b.x - 4.3, 0, b.z - 1.6, b.x + 4.3, 2.5, b.z + 1.6)); // lying on its side
  }
  for (const s of sand) boxes.push(...sandBoxes(s));
  boxes.push(B(cabin[0], 0, cabin[1], cabin[2], cabinH, cabin[3]));
  boxes.push(B(toilet[0], 0, toilet[1], toilet[2], 2.3, toilet[3]));
  for (const b of bricks) boxes.push(B(b.x - 0.5, b.y, b.z - 0.5, b.x + 0.5, b.y + 0.15 + b.n * 0.6, b.z + 0.5));
  for (const b of bags) boxes.push(B(b.x - 0.6, 0, b.z - 0.5, b.x + 0.6, 0.95, b.z + 0.5));
  boxes.push(B(rebar.x - rebar.l / 2, 0, rebar.z - 0.45, rebar.x + rebar.l / 2, 0.5, rebar.z + 0.45));
  boxes.push(B(drum.x - 0.85, 0, drum.z - 0.85, drum.x + 0.85, 0.85, drum.z + 0.85)); // standing on a flange
  boxes.push(B(mixer.x - 0.65, 0, mixer.z - 0.85, mixer.x + 0.65, 1.45, mixer.z + 0.85));
  for (const [x, z] of barrels) boxes.push(B(x - 0.34, 0, z - 0.34, x + 0.34, 1.05, z + 0.34));

  // enemies must stay ≥ 35 m from the S1 spawn (just south of the site): north + east parts of the yard
  const scav = [v3(-49, 0, -54.5), v3(-37.5, 0, -62.5), v3(-62.5, 0, -48.4), v3(-36.2, 0, -66.4)];
  const loot = [v3(-73.5, 0, -70.8), v3(-67.2, floor1, -66.0), v3(-44.8, 0, -74.2), v3(-60.4, 0, -54.2), v3(-34.2, 0, -60.8)];
  const cases: Construction['cases'] = [
    [-69.6, -69.0, floor1, 'high', 'crate'], // first floor: the red one
    [-75.4, -69.6, 0, 'mid', 'crate'], [-52.1, -61.3, 0, 'mid', 'crate'], [-46.2, -64.2, 0, 'mid', 'barrel'], [-63.5, -53.0, 0, 'mid', 'crate'],
  ];
  return {
    yard, fence, gate, gateX: XM, fallen,
    building: { x0: bx0, z0: bz0, x1: bx1, z1: bz1, cols, colW, floor1, slabT, hole, upper, floor2, colUp, steps, walls },
    crane, trucks, sand, mound, cabin, cabinH, toilet, bricks, bags, rebar, drum, mixer, barrow, cones, barrels,
    area: { min: v3(X0 + 0.6, 0, Z0 + 0.6), max: v3(XE - 0.6, 0, ZN - 0.6) },
    areaCut: { min: v3(XM, 0, ZM), max: v3(XE + 1, 0, ZN + 1) },
    scav, loot, cases, boxes,
  };
}
