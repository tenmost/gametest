// Shared procedural texture ATLAS for characters, armour and weapons (no image files).
// One 1024² canvas, 4×4 tiles of 256 px. Tiles are mostly light grey detail (wood grain, leather, cloth weave,
// metal…) that is MULTIPLIED by the vertex colour, so one texture + one material serves every part and every
// colour. A second canvas is the glow mask (only the GLOW tile is bright) used as emissive texture.
declare const BABYLON: any;
const B = () => BABYLON;

export const T = {
  WOOD: 0, PLANK: 1, LEATHER: 2, CLOTH: 3,
  METAL: 4, RUST: 5, SKIN: 6, WRAP: 7,
  FUR: 8, PLAIN: 9, STONE: 10, GLOW: 11,
  RIVET: 12, PATCH: 13, CHAIN: 14, ROPE: 15,
} as const;
export type Tile = number;

const N = 4, S = 256, SIZE = N * S;
/** UV rectangle of a tile (with a small inset so mipmaps don't bleed into the neighbour). */
export function tileRect(t: Tile): [number, number, number, number] {
  const cx = t % N, cy = Math.floor(t / N), pad = 6 / SIZE;
  // Babylon samples with v = 0 at the bottom of the image by default (invertY = true).
  const u0 = cx / N + pad, u1 = (cx + 1) / N - pad;
  const v1 = 1 - cy / N - pad, v0 = 1 - (cy + 1) / N + pad;
  return [u0, v0, u1, v1];
}

// ---------------------------------------------------------------- tiny noise helpers
let seed = 1337;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function valueNoise(w: number, h: number, cell: number) {
  const gw = Math.ceil(w / cell) + 1, gh = Math.ceil(h / cell) + 1, g: number[] = [];
  for (let i = 0; i < gw * gh; i++) g.push(rnd());
  return (x: number, y: number) => {
    const fx = x / cell, fy = y / cell, x0 = Math.floor(fx) % (gw - 1), y0 = Math.floor(fy) % (gh - 1);
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy), sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = g[y0 * gw + x0], b = g[y0 * gw + x0 + 1], c = g[(y0 + 1) * gw + x0], d = g[(y0 + 1) * gw + x0 + 1];
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}
function fbm(w: number, h: number, cells: number[]) {
  const ns = cells.map((c) => valueNoise(w, h, c));
  return (x: number, y: number) => { let v = 0, a = 1, t = 0; for (const n of ns) { v += n(x, y) * a; t += a; a *= 0.5; } return v / t; };
}

type Px = (x: number, y: number) => [number, number, number]; // 0..1 rgb
function paint(ctx: CanvasRenderingContext2D, t: Tile, f: Px) {
  const ox = (t % N) * S, oy = Math.floor(t / N) * S, img = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [r, g, b] = f(x, y), i = (y * S + x) * 4;
    img.data[i] = Math.max(0, Math.min(255, r * 255)); img.data[i + 1] = Math.max(0, Math.min(255, g * 255));
    img.data[i + 2] = Math.max(0, Math.min(255, b * 255)); img.data[i + 3] = 255;
  }
  ctx.putImageData(img, ox, oy);
}
const grey = (v: number): [number, number, number] => [v, v, v];
const warm = (v: number, k = 0.04): [number, number, number] => [v + k, v, v - k];

function drawAtlas(): { diff: HTMLCanvasElement; glow: HTMLCanvasElement } {
  seed = 1337;
  const diff = document.createElement('canvas'); diff.width = diff.height = SIZE;
  const ctx = diff.getContext('2d')!;
  const n1 = fbm(S, S, [64, 32, 16, 8]), n2 = fbm(S, S, [24, 12, 6, 3]), fine = fbm(S, S, [4, 2]);

  // WOOD: grain along U with waves and two knots.
  const knots = [[70, 90, 14], [190, 180, 11]];
  const woodGrain = (x: number, y: number) => {
    let yy = y + Math.sin(x / 37) * 5 + n1(x, y) * 18;
    for (const [kx, ky, kr] of knots) { const d = Math.hypot(x - kx, (y - ky) * 2.2); if (d < kr * 3) yy += (kr * 3 - d) * 0.6 * Math.sign(y - ky); }
    const ring = 0.5 + 0.5 * Math.sin(yy * 0.55 + n2(x, y) * 4);
    let v = 0.74 + ring * 0.18 + (fine(x, y) - 0.5) * 0.12;
    for (const [kx, ky, kr] of knots) { const d = Math.hypot(x - kx, (y - ky) * 2.2); if (d < kr) v *= 0.62 + 0.38 * (d / kr); }
    return v;
  };
  paint(ctx, T.WOOD, (x, y) => warm(woodGrain(x, y), 0.05));
  // PLANK: three planks with seams + nails.
  paint(ctx, T.PLANK, (x, y) => {
    const p = Math.floor(y / (S / 3)), yl = y % (S / 3);
    let v = woodGrain((x + p * 77) % S, (y * 1.3 + p * 40) % S);
    if (yl < 3 || yl > S / 3 - 3) v *= 0.45;
    for (const nx of [18, S - 18]) { const d = Math.hypot(x - nx, yl - S / 6); if (d < 6) v = d < 4 ? 0.35 : v * 0.7; }
    return warm(v, 0.05);
  });
  // LEATHER: mottled + edge stitching.
  paint(ctx, T.LEATHER, (x, y) => {
    let v = 0.72 + (n2(x, y) - 0.5) * 0.22 + (fine(x, y) - 0.5) * 0.1;
    const e = Math.min(x, y, S - 1 - x, S - 1 - y);
    if (e > 10 && e < 14 && ((x + y) % 14) < 8) v = 0.95;
    if (e < 5) v *= 0.8;
    return warm(v, 0.03);
  });
  // CLOTH: fine weave.
  paint(ctx, T.CLOTH, (x, y) => {
    const w = ((x >> 1) + (y >> 1)) % 2 ? 0.06 : -0.06;
    return grey(0.8 + w * (0.6 + 0.4 * Math.sin(x * 0.9)) + (n1(x, y) - 0.5) * 0.18);
  });
  // METAL: brushed streaks + soft highlight band.
  const streak = valueNoise(S, S, 3);
  paint(ctx, T.METAL, (x, y) => grey(0.74 + (streak(x * 0.05, y * 3) - 0.5) * 0.18 + Math.sin(y / S * Math.PI) * 0.1 + (n1(x, y) - 0.5) * 0.08));
  // RUST: pitted rough metal with rust spots (warm tint) and scratches.
  paint(ctx, T.RUST, (x, y) => {
    const r = n1(x, y), p = fine(x, y);
    let v = 0.66 + (n2(x, y) - 0.5) * 0.25 - (p > 0.78 ? 0.25 : 0);
    if ((x * 3 + y * 7) % 97 === 0) v += 0.2;
    const rust = Math.max(0, r - 0.55) * 1.6;
    return [v + rust * 0.25, v - rust * 0.05, v - rust * 0.3];
  });
  // SKIN: almost flat, tiny noise.
  paint(ctx, T.SKIN, (x, y) => grey(0.93 + (n2(x, y) - 0.5) * 0.06));
  // WRAP: diagonal bands (leather grip / bandage).
  paint(ctx, T.WRAP, (x, y) => { const b = ((x + y) % 32); return warm(b < 3 ? 0.5 : 0.82 + (b / 32) * 0.08 + (fine(x, y) - 0.5) * 0.08, 0.02); });
  // FUR: strokes.
  paint(ctx, T.FUR, (x, y) => grey(0.62 + 0.35 * Math.abs(Math.sin((x + n1(x, y) * 40) * 0.7)) * (0.6 + n2(x, y) * 0.4)));
  paint(ctx, T.PLAIN, () => grey(0.96));
  // STONE: rocky.
  paint(ctx, T.STONE, (x, y) => grey(0.62 + (n1(x, y) - 0.5) * 0.35 + (fine(x, y) - 0.5) * 0.15));
  paint(ctx, T.GLOW, () => grey(1));
  // RIVET: plate with rivets around the edge.
  paint(ctx, T.RIVET, (x, y) => {
    let v = 0.72 + (streak(x * 0.05, y * 3) - 0.5) * 0.12 + (n1(x, y) - 0.5) * 0.12;
    const e = Math.min(x, y, S - 1 - x, S - 1 - y);
    if (e < 6) v *= 0.7;
    for (let i = 0; i < 8; i++) for (const [rx, ry] of [[16 + i * 32, 18], [16 + i * 32, S - 18], [18, 16 + i * 32], [S - 18, 16 + i * 32]]) {
      const d = Math.hypot(x - rx, y - ry); if (d < 6) v = 0.55 + (1 - d / 6) * 0.45;
    }
    return grey(v);
  });
  // PATCH: cloth with stitched patches (scavenger clothes).
  paint(ctx, T.PATCH, (x, y) => {
    let v = 0.78 + (((x >> 1) + (y >> 1)) % 2 ? 0.04 : -0.04) + (n1(x, y) - 0.5) * 0.2;
    for (const [px, py, pw, ph, k] of [[30, 40, 80, 70, 0.82], [150, 140, 70, 90, 1.12]]) {
      if (x > px && x < px + pw && y > py && y < py + ph) {
        v *= k; const e = Math.min(x - px, y - py, px + pw - x, py + ph - y);
        if (e > 3 && e < 6 && ((x + y) % 10) < 5) v = 0.95;
      }
    }
    return warm(v, 0.02);
  });
  // CHAIN: rings.
  paint(ctx, T.CHAIN, (x, y) => {
    const cx = (x % 16) - 8, cy = ((y + ((Math.floor(x / 16) % 2) * 8)) % 16) - 8, d = Math.hypot(cx, cy);
    return grey(d > 4 && d < 7 ? 0.85 - Math.abs(d - 5.5) * 0.1 : 0.3);
  });
  // ROPE: twisted strands.
  paint(ctx, T.ROPE, (x, y) => warm(0.7 + 0.22 * Math.sin((x * 0.8 + y * 0.6)) + (fine(x, y) - 0.5) * 0.1, 0.06));

  const glow = document.createElement('canvas'); glow.width = glow.height = SIZE;
  const g = glow.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, SIZE, SIZE);
  g.fillStyle = '#fff'; g.fillRect((T.GLOW % N) * S, Math.floor(T.GLOW / N) * S, S, S);
  return { diff, glow };
}

// ---------------------------------------------------------------- shared materials (per scene)
const cache = new WeakMap<any, { diff: any; glow: any; mats: Map<string, any> }>();
let canvases: { diff: HTMLCanvasElement; glow: HTMLCanvasElement } | null = null;

function texFor(scene: any) {
  let c = cache.get(scene);
  if (c) return c;
  const BB = B();
  canvases ??= drawAtlas();
  const mk = (cv: HTMLCanvasElement, name: string) => {
    const t = new BB.DynamicTexture(name, cv, scene, true, BB.Texture.TRILINEAR_SAMPLINGMODE);
    t.update(true); t.wrapU = t.wrapV = BB.Texture.CLAMP_ADDRESSMODE; t.anisotropicFilteringLevel = 4;
    return t;
  };
  c = { diff: mk(canvases.diff, 'gfxAtlas'), glow: mk(canvases.glow, 'gfxGlow'), mats: new Map() };
  cache.set(scene, c);
  return c;
}

/**
 * Shared atlas material. `key` lets callers get separate instances where they must differ
 * (e.g. per character for the hit flash / telegraph glow, per rarity for the glow colour).
 */
export function atlasMaterial(scene: any, key = 'base', glow = '#ffffff') {
  const c = texFor(scene);
  let m = c.mats.get(key);
  if (m) return m;
  const BB = B();
  m = new BB.StandardMaterial('gfx_' + key, scene);
  m.diffuseTexture = c.diff;
  m.emissiveTexture = c.glow;
  m.emissiveColor = BB.Color3.FromHexString(glow);
  m.specularColor = new BB.Color3(0.16, 0.15, 0.13);
  m.specularPower = 24;
  c.mats.set(key, m);
  return m;
}
/** A private copy (shares the textures) — for per-character tinting. */
export function ownMaterial(scene: any, name: string) {
  const BB = B(), base = atlasMaterial(scene);
  // Not .clone(): cloning would copy the canvas textures as empty new ones. Share them instead.
  const m = new BB.StandardMaterial(name, scene);
  m.diffuseTexture = base.diffuseTexture; m.emissiveTexture = base.emissiveTexture;
  m.emissiveColor = base.emissiveColor.clone(); m.specularColor = base.specularColor.clone(); m.specularPower = base.specularPower;
  return m;
}
