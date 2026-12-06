// Babylon side of the surroundings: one static mesh per material (unlit, baked vertex light) + a sky dome
// with painted clouds. Built once per raid; nothing updates per frame (the dome follows the camera via
// infiniteDistance). Far scenery and the sky are not fogged — their haze is baked in.
import { type Quality, envTexture, type EnvTex } from '../gfx/envTextures';
import { HAZE, type SMat, buildSurroundings } from './layout';

declare const BABYLON: any;

const TEX: Partial<Record<SMat, EnvTex>> = { rock: 'rock', facade: 'facade', farcity: 'facade', concrete: 'concrete_wall', metal: 'industrial_metal', ground: 'ground_out', road: 'ground_out' };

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
  const ZEN = [0.3, 0.4, 0.56], HZ = HAZE, WARM = [0.98, 0.74, 0.58];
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
      const cover = Math.max(0, Math.min(1, (n - 0.47) * 3.2)) * Math.min(1, elev * 7) * 0.92;
      if (cover > 0) {
        const lit = Math.max(0, Math.min(1, 0.55 + (cloud(px * 0.11 + 7.3 - 0.02, pz * 0.11 + 3.1 - 0.02) - n) * 12));
        const cr = 0.56 + 0.36 * lit + sunW * 0.3, cg = 0.57 + 0.31 * lit + sunW * 0.1, cb = 0.62 + 0.27 * lit;
        r += (cr - r) * cover; gg += (cg - gg) * cover; b += (cb - b) * cover;
      }
      // horizon band always matches the fog/haze exactly (no seam with the fogged ground)
      const hz = Math.max(0, 1 - elev / 0.045);
      r += (HZ[0] - r) * hz; gg += (HZ[1] - gg) * hz; b += (HZ[2] - b) * hz;
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, r * 255); d[i + 1] = Math.min(255, gg * 255); d[i + 2] = Math.min(255, b * 255); d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  skyCache.set(N, c);
  return c;
}
