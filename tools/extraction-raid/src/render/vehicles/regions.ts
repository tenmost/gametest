// Vehicle texture atlas layout (pure: shared by the painter in atlas.ts and the geometry in geo.ts).
// 2048 × 2048. Top 1536 px = 8 paint-colour rows (192 px each): per row a car side panel (doors, arches, rust,
// moss painted in), a plain weathered paint panel and a striped one. Bottom 512 px = parts that never change
// colour: windows (opaque, painted), lights (all OFF), grille, bumper metal, tyre tread, rim, plate.
export const VA = 2048;
export const ROW = 192;
/** Body colours (sRGB): every vehicle keeps one for good (chosen once from its place on the map). */
export const PAL = ['#4f8ad0', '#d84a3a', '#ecbd3c', '#7cae42', '#e9802f', '#ece7dc', '#36aaa2', '#8e66c0'] as const;
export const PAL_NAME = ['blue', 'red', 'yellow', 'green', 'orange', 'white', 'teal', 'purple'] as const;
export type UVR = [number, number, number, number]; // u0 v0 u1 v1 (v up)
/** Pixel rect → uv (canvas top = v 1), pulled in by `pad` px so mip levels don't bleed in the neighbours. */
const R = (x: number, y: number, w: number, h: number, pad = 3): UVR => [(x + pad) / VA, 1 - (y + h - pad) / VA, (x + w - pad) / VA, 1 - (y + pad) / VA];
export const PX = {
  carSide: (p: number) => [0, p * ROW, 1024, ROW] as const,
  paint: (p: number) => [1024, p * ROW, 256, ROW] as const,
  stripe: (p: number) => [1280, p * ROW, 256, ROW] as const,
  tarp: (p: number) => [1536, p * ROW, 256, ROW] as const, truckDoor: (p: number) => [1792, p * ROW, 256, ROW] as const,
  windshield: [0, 1536, 384, 192] as const, windshieldX: [384, 1536, 384, 192] as const,
  rear: [768, 1536, 256, 192] as const, side: [1024, 1536, 512, 192] as const, sideX: [1536, 1536, 512, 192] as const,
  head: [0, 1728, 128, 128] as const, tail: [128, 1728, 128, 64] as const, plate: [128, 1792, 128, 64] as const,
  grille: [256, 1728, 256, 128] as const, bumper: [512, 1728, 256, 128] as const, tread: [768, 1728, 256, 64] as const,
  dark: [768, 1792, 64, 64] as const, amber: [832, 1792, 64, 64] as const, bed: [896, 1792, 128, 64] as const, rim: [1024, 1728, 192, 192] as const, rimFlat: [1216, 1728, 192, 192] as const,
  // v1.148.0: tanks + the crashed helicopter
  star: [1408, 1728, 128, 128] as const, heliWin: [1536, 1728, 256, 192] as const, hazard: [1792, 1728, 256, 96] as const, inside: [1792, 1824, 256, 96] as const,
  camo: [0, 1920, 512, 128] as const, links: [512, 1920, 256, 128] as const, heli: [768, 1920, 512, 128] as const, blade: [1280, 1920, 384, 128] as const,
  band: [1664, 1920, 256, 128] as const, olive: [1920, 1920, 128, 128] as const,
  // v1.149.0: FBI SUVs, petrol pumps, scrap-yard + investigation signs (strip y 1856–1920)
  fbi: [0, 1856, 192, 64] as const, lightbar: [192, 1856, 128, 64] as const, warn: [320, 1856, 64, 64] as const, nosmoke: [384, 1856, 64, 64] as const,
  pumpface: [448, 1856, 128, 64] as const, scrap: [576, 1856, 256, 64] as const, sticker: [832, 1856, 128, 64] as const, biohazard: [960, 1856, 64, 64] as const,
  // v1.152.1: one sandbag (the solid sandbag walls repeat it per bag)
  sandbag: [1408, 1856, 128, 64] as const,
};
type PR = readonly [number, number, number, number];
const U = (r: PR, pad?: number) => R(r[0], r[1], r[2], r[3], pad);
export const VR = {
  carSide: (p: number) => U(PX.carSide(p), 2), paint: (p: number) => U(PX.paint(p), 8), stripe: (p: number) => U(PX.stripe(p), 8),
  windshield: U(PX.windshield), windshieldX: U(PX.windshieldX), rear: U(PX.rear), side: U(PX.side), sideX: U(PX.sideX),
  head: U(PX.head), tail: U(PX.tail), plate: U(PX.plate), grille: U(PX.grille), bumper: U(PX.bumper, 6), tread: U(PX.tread, 4),
  dark: U(PX.dark, 8), rim: U(PX.rim, 2), amber: U(PX.amber, 8), bed: U(PX.bed, 4),
  tarp: (p: number) => U(PX.tarp(p), 3), truckDoor: (p: number) => U(PX.truckDoor(p), 3),
  star: U(PX.star, 3), heliWin: U(PX.heliWin, 3), hazard: U(PX.hazard, 4), inside: U(PX.inside, 4), camo: U(PX.camo, 4), links: U(PX.links, 3),
  heli: U(PX.heli, 4), blade: U(PX.blade, 4), band: U(PX.band, 4), olive: U(PX.olive, 8),
  fbi: U(PX.fbi, 3), lightbar: U(PX.lightbar, 3), warn: U(PX.warn, 2), nosmoke: U(PX.nosmoke, 2), pumpface: U(PX.pumpface, 3), scrap: U(PX.scrap, 3), sticker: U(PX.sticker, 3), biohazard: U(PX.biohazard, 2),
  sandbag: U(PX.sandbag, 1),
};
/** Point (u, v) ∈ [0,1]² inside a region. */
export const at = (r: UVR, u: number, v: number): [number, number] => [r[0] + (r[2] - r[0]) * u, r[1] + (r[3] - r[1]) * v];

/** Compact car: everything the side texture is painted to (axles, arches, doors) — geometry uses the same numbers. */
/** Small cargo truck (replaces the vans; = VEH.van 1.94 × 4.9 × 1.95 m). */
export const TRUCK = { hl: 2.45, hw: 0.97, cab0: 0.78, cab1: 1.97, cy0: 0.78, cy1: 1.94, axle: [1.5, -1.5], r: 0.4 };
export const CAR = { hl: 2.15, hw: 0.9, yb: 0.28, yt: 0.92, axle: 1.35, r: 0.33, arch: 0.43, doors: [0.78, -0.42], handle: -0.22 };
