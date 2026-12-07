// Babylon side of the surroundings: one static mesh per material (unlit, baked vertex light) + a sky dome
// with painted clouds. Built once per raid; nothing updates per frame (the dome follows the camera via
// infiniteDistance). Far scenery and the sky are not fogged — their haze is baked in.
import { type Quality, envTexture, type EnvTex } from '../gfx/envTextures';
import { toonTexture, type ToonTex } from '../toon/toonTex';
import { HAZE, type SMat, buildSurroundings } from './layout';

declare const BABYLON: any;

const TEX: Partial<Record<SMat, EnvTex>> = { rock: 'rock', facade: 'facade', farcity: 'facade', concrete: 'concrete_wall', metal: 'industrial_metal', ground: 'ground_out', road: 'asphalt', corr: 'corrugated', roofc: 'roof_corr' };
const TOONTEX: Partial<Record<SMat, ToonTex>> = { leaf: 'leaf', brick: 'brick', wood: 'planks' };

/** layout.ts writes triangles counter-clockwise around the outward normal (right-handed maths); Babylon's
 *  left-handed front face is the other order, so swap two corners of every triangle on upload. */
function flip(i: number[]) { const o = i.slice(); for (let k = 0; k < o.length; k += 3) { const t = o[k + 1]; o[k + 1] = o[k + 2]; o[k + 2] = t; } return o; }

export class Surroundings {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };

  constructor(scene: any, size: { w: number; d: number }, q: Quality) {
    const BB = BABYLON;
    const geo = buildSurroundings({ hw: size.w / 2, hd: size.d / 2, quality: q });
    for (const [m, b] of geo.bufs) {
      if (!b.i.length) continue;
      const mesh = new BB.Mesh('env_' + m, scene);
      const vd = new BB.VertexData();
      vd.positions = b.p; vd.normals = b.n; vd.uvs = b.uv; vd.colors = b.c; vd.indices = flip(b.i);
      vd.applyToMesh(mesh, false);
      const mt = new BB.StandardMaterial('envm_' + m, scene);
      mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
      const t = TEX[m];
      if (t) mt.diffuseTexture = envTexture(scene, t, q);
      else if (TOONTEX[m]) mt.diffuseTexture = toonTexture(scene, TOONTEX[m]!, q);
      if (m === 'far' || m === 'farcity' || m === 'glow') mt.fogEnabled = false;
      if (m === 'road') mt.zOffset = -2; // lies 3 cm over the ground: a small bias keeps it on top far away
      mt.freeze();
      mesh.material = mt;
      mesh.isPickable = false; mesh.doNotSyncBoundingInfo = false; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true;
      this.meshes.push(mesh);
      this.stats.triangles += b.i.length / 3;
    }
    this.meshes.push(this.sky(scene, q));
    this.stats.drawCalls = this.meshes.length;
  }

  /** Sky dome: gradient + warm low sun glow + soft clouds painted into one texture (u = direction, v = height).
   *  Created LAST so its material sorts last: the sky is drawn after the scene and only fills uncovered pixels. */
  private sky(scene: any, q: Quality) {
    const BB = BABYLON;
    const cv = skyCanvas(skySize(q));
    const tex = new BB.DynamicTexture('env_sky', cv, scene, true, BB.Texture.BILINEAR_SAMPLINGMODE);
    tex.update(true, false, true);
    tex.wrapU = BB.Texture.WRAP_ADDRESSMODE; tex.wrapV = BB.Texture.CLAMP_ADDRESSMODE;
    // dome: rings from 8° below the horizon to the top; u around, v by height
    const R = 1000, SEG = 48, rings = [-8, 0, 4, 10, 18, 30, 45, 62, 80, 90];
    const p: number[] = [], uv: number[] = [], ind: number[] = [];
    rings.forEach((deg) => {
      const e = (deg * Math.PI) / 180;
      for (let k = 0; k <= SEG; k++) {
        const a = (k / SEG) * Math.PI * 2;
        p.push(Math.sin(a) * Math.cos(e) * R, Math.sin(e) * R, Math.cos(a) * Math.cos(e) * R);
        uv.push(k / SEG, Math.max(0, deg) / 90);
      }
    });
    for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < SEG; k++) {
      const a = r * (SEG + 1) + k, b = a + 1, c = a + SEG + 1, d = c + 1;
      ind.push(a, b, c, b, d, c); // front side faces the centre (Babylon: left-handed winding)
    }
    const m = new BB.Mesh('env_sky', scene), vd = new BB.VertexData();
    vd.positions = p; vd.uvs = uv; vd.indices = ind; vd.normals = p.map((v) => -v / R);
    vd.colors = Array.from({ length: (p.length / 3) * 4 }, (_, i) => (i % 4 === 3 ? 1 : SKY_K)); // undo the /SKY_K in the picture
    vd.applyToMesh(m, false);
    const mt = new BB.StandardMaterial('envm_sky', scene);
    mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
    mt.diffuseTexture = tex; mt.fogEnabled = false; mt.backFaceCulling = true; mt.disableDepthWrite = true;
    mt.freeze();
    m.material = mt; m.infiniteDistance = true; m.isPickable = false;
    m.alwaysSelectAsActiveMesh = true;
    return m;
  }

  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}

// ------------------------------------------------------------------ sky painting (cached per session)
export const skySize = (q: Quality) => (q === 0 ? 512 : 1024);
/** Paint the sky in idle time while the player is in the lobby, so entering a raid is instant. */
export function prewarmSky(q: Quality) {
  const idle: (cb: () => void) => void = (window as any).requestIdleCallback ? (cb) => (window as any).requestIdleCallback(cb, { timeout: 3000 }) : (cb) => setTimeout(cb, 200);
  idle(() => skyCanvas(skySize(q)));
}
let skyCache: Map<number, HTMLCanvasElement> | null = null;
/** Direction of the low sun (west-south-west), as u on the dome (u = angle / 2π, angle from +z towards +x). */
const SUN_U = (Math.atan2(-0.55, -0.32) / (Math.PI * 2) + 1) % 1;

/** The sky picture holds colours / SKY_K (values over 1 fit in 8 bits); the dome material multiplies them back. */
export const SKY_K = 1.25;
export function skyCanvas(N: number): HTMLCanvasElement {
  skyCache ??= new Map();
  const hit = skyCache.get(N);
  if (hit) return hit;
  const W = N, H = N / 2, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, img = g.createImageData(W, H), d = img.data;
  // tileable value noise in u (period = width)
  const rnd = (s: number) => { let a = s >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
  const grid = (px: number, py: number, seed: number) => { const r = rnd(seed); return { px, py, v: Array.from({ length: px * py }, () => r()) }; };
  const sample = (G: { px: number; py: number; v: number[] }, u: number, v: number) => {
    const x = u * G.px, y = v * G.py, i = Math.floor(x), j = Math.floor(y), tx = x - i, ty = y - j;
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const at = (a: number, b: number) => G.v[(((b % G.py) + G.py) % G.py) * G.px + (((a % G.px) + G.px) % G.px)];
    const a = at(i, j), b = at(i + 1, j), cc = at(i, j + 1), dd = at(i + 1, j + 1);
    return a + (b - a) * sx + (cc - a) * sy + (a - b - cc + dd) * sx * sy;
  };
  const oct = [grid(64, 64, 1), grid(64, 64, 2), grid(64, 64, 3), grid(64, 64, 4)];
  const cloud = (x: number, y: number) => { let a = 0, w = 0.5, f = 1 / 64; for (const G of oct) { a += sample(G, x * f, y * f) * w; w *= 0.5; f *= 2.1; } return a / 0.9375; };
  const ZEN = [0.34, 0.66, 1.2], HZ = HAZE, WARM = [1.2, 0.98, 0.8]; // vivid cartoon blue, soft peach sun glow
  for (let y = 0; y < H; y++) {
    const v = 1 - y / (H - 1); // canvas top = zenith (v 1)
    const elev = v;
    for (let x = 0; x < W; x++) {
      const u = x / W;
      let du = Math.abs(u - SUN_U); du = Math.min(du, 1 - du);
      const sunW = Math.exp(-du * du * 40) * Math.exp(-elev * 5); // warm glow near the low sun
      const t = Math.pow(elev, 0.55);
      let r = HZ[0] + (ZEN[0] - HZ[0]) * t, gg = HZ[1] + (ZEN[1] - HZ[1]) * t, b = HZ[2] + (ZEN[2] - HZ[2]) * t;
      r += (WARM[0] - r) * sunW * 0.75; gg += (WARM[1] - gg) * sunW * 0.75; b += (WARM[2] - b) * sunW * 0.75;
      // clouds: a flat cloud layer seen from below (direction → point on the layer), thinner near the horizon
      const ang = u * Math.PI * 2, e = elev * Math.PI / 2, ce = Math.cos(e), se = Math.sin(e) + 0.06;
      const px = (Math.sin(ang) * ce) / se, pz = (Math.cos(ang) * ce) / se;
      const n = cloud(px * 0.11 + 7.3, pz * 0.11 + 3.1);
      // cartoon clouds: crisp puffy edges, bright white tops, soft lavender-blue undersides
      const cover = Math.max(0, Math.min(1, (n - 0.43) * 7)) * Math.min(1, elev * 7) * 0.97;
      if (cover > 0) {
        const lit = Math.max(0, Math.min(1, 0.6 + (cloud(px * 0.11 + 7.3 - 0.02, pz * 0.11 + 3.1 - 0.02) - n) * 16));
        const cr = 0.86 + 0.4 * lit + sunW * 0.2, cg = 0.9 + 0.36 * lit + sunW * 0.08, cb = 1.08 + 0.2 * lit;
        r += (cr - r) * cover; gg += (cg - gg) * cover; b += (cb - b) * cover;
      }
      // horizon band always matches the fog/haze exactly (no seam with the fogged ground)
      const hz = Math.max(0, 1 - elev / 0.045);
      r += (HZ[0] - r) * hz; gg += (HZ[1] - gg) * hz; b += (HZ[2] - b) * hz;
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, r * 255 / SKY_K); d[i + 1] = Math.min(255, gg * 255 / SKY_K); d[i + 2] = Math.min(255, b * 255 / SKY_K); d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // cartoon puffy clouds: clusters of round puffs, white tops, lavender-blue bottoms (seeded, wrap around in u)
  { const r = rnd(77), K = SKY_K;
    const col = (rr: number, gg2: number, bb: number) => `rgb(${Math.min(255, rr * 255 / K)},${Math.min(255, gg2 * 255 / K)},${Math.min(255, bb * 255 / K)})`;
    for (let k = 0; k < 16; k++) {
      const cx = r() * W, elev = 0.07 + r() * 0.38, cy = H * (1 - elev), sc = W / 160 * (0.6 + r() * 0.9) * (1.2 - elev);
      const puffs = Array.from({ length: 5 + Math.floor(r() * 5) }, () => [(r() - 0.5) * 9 * sc, -r() * 2.6 * sc, (1.4 + r() * 1.8) * sc] as [number, number, number]);
      for (const dx of [-W, 0, W]) for (const pass of [0, 1, 2]) for (const [px, py, pr] of puffs) {
        g.fillStyle = pass === 0 ? col(0.8, 0.86, 1.08) : pass === 1 ? col(1.22, 1.22, 1.24) : col(1.3, 1.28, 1.26);
        const oy = pass === 0 ? pr * 0.35 : pass === 2 ? -pr * 0.25 : 0, rr = pass === 2 ? pr * 0.6 : pr;
        g.beginPath(); g.ellipse(cx + dx + px, cy + py + oy, rr * 1.25, rr, 0, 0, Math.PI * 2); g.fill();
      }
    }
  }
  skyCache.set(N, c);
  return c;
}
