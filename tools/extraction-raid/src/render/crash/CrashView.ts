// Moving parts of the UFO crash site (the static buildings, vehicles and props are baked into DistrictView):
// fires (flickering flames + glow + dark smoke), the saucer's pulsing purple rim lights + purple smoke,
// flashing red/blue FBI light bars, flood light halos. All billboards are instances of a few planes with an
// instanced colour (≈8 draw calls); nothing is updated when the camera is far away.
import type { MapData } from '../../sim/mapData';
import { PAD_H } from '../../sim/crashSite';
import { toWorld } from '../../sim/district';

declare const BABYLON: any;
type RGBA = [number, number, number, number];

let texCache: Record<string, HTMLCanvasElement> | null = null;
function paint(): Record<string, HTMLCanvasElement> {
  const mk = (w: number, h: number, f: (g: CanvasRenderingContext2D) => void) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d')!); return c; };
  return {
    glow: mk(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }),
    flame: mk(64, 128, (g) => {
      // teardrop: white-yellow core, orange body, red tip; alpha in the shape only
      const body = (s: number, col: string) => { g.fillStyle = col; g.beginPath(); g.moveTo(32, 128 - 120 * s); g.bezierCurveTo(32 + 30 * s, 128 - 70 * s, 32 + 26 * s, 126, 32, 126); g.bezierCurveTo(32 - 26 * s, 126, 32 - 30 * s, 128 - 70 * s, 32, 128 - 120 * s); g.fill(); };
      g.filter = 'blur(3px)'; body(1, 'rgba(255,70,10,.85)'); body(0.75, 'rgba(255,150,30,.95)'); body(0.45, 'rgba(255,235,150,1)'); g.filter = 'none';
    }),
    smoke: mk(64, 64, (g) => { for (let k = 0; k < 7; k++) { const x = 20 + Math.random() * 24, y = 20 + Math.random() * 24, r = 10 + Math.random() * 12; const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); } }),
  };
}

interface Bb { inst: any; base: RGBA }

export class CrashView {
  private meshes: any[] = [];
  private flames: { inst: any; x: number; y: number; z: number; w: number; h: number; ph: number }[] = [];
  private glows: { inst: any; base: RGBA; size: number; kind: 'fire' | 'ufo' | 'flood'; ph: number }[] = [];
  private bars: { inst: any; red: boolean; ph: number; size: number }[] = [];
  private pools: { inst: any; red: boolean; ph: number }[] = [];
  private smoke: { inst: any; x: number; y: number; z: number; t: number; life: number; size: number; rise: number; drift: number; col: RGBA }[] = [];
  private t = 0;
  private centres: { x: number; z: number }[] = [];

  constructor(scene: any, map: MapData, q: 0 | 1 | 2) {
    const BB = BABYLON, c = map.crash;
    texCache ??= paint();
    const tex = (k: string) => { const cv = texCache![k], t = new BB.DynamicTexture('crash_' + k, { width: cv.width, height: cv.height }, scene, true); t.getContext().drawImage(cv, 0, 0); t.update(); t.hasAlpha = true; return t; };
    const mat = (name: string, t: any, add: boolean) => {
      const m = new BB.StandardMaterial('crashfx_' + name, scene);
      m.disableLighting = true; m.diffuseColor = BB.Color3.Black(); m.specularColor = BB.Color3.Black(); m.emissiveColor = BB.Color3.White();
      m.emissiveTexture = t; m.opacityTexture = t; m.backFaceCulling = false; m.disableDepthWrite = true;
      m.alphaMode = add ? BB.Engine.ALPHA_ADD : BB.Engine.ALPHA_COMBINE; m.fogEnabled = !add;
      return m;
    };
    const plane = (name: string, m: any, bill: number, flat = false) => {
      const p = BB.MeshBuilder.CreatePlane('crashfx_' + name, { size: 1 }, scene);
      if (flat) p.rotation.x = Math.PI / 2;
      if (flat) p.bakeCurrentTransformIntoVertices();
      p.material = m; p.isPickable = false; p.billboardMode = bill; p.alwaysSelectAsActiveMesh = true;
      p.registerInstancedBuffer('color', 4); p.instancedBuffers.color = new BB.Color4(1, 1, 1, 1);
      p.isVisible = false; // only its instances are drawn
      this.meshes.push(p);
      return p;
    };
    const glowT = tex('glow'), flameT = tex('flame'), smokeT = tex('smoke');
    const flameP = plane('flame', mat('flame', flameT, true), BB.Mesh.BILLBOARDMODE_Y);
    const glowP = plane('glow', mat('glow', glowT, true), BB.Mesh.BILLBOARDMODE_ALL);
    const poolP = plane('pool', mat('pool', glowT, true), BB.Mesh.BILLBOARDMODE_NONE, true);
    const smokeP = plane('smoke', mat('smoke', smokeT, false), BB.Mesh.BILLBOARDMODE_ALL);
    const add = (p: any, x: number, y: number, z: number, sx: number, sy: number, col: RGBA) => {
      const i = p.createInstance('i' + this.meshes.length + '_' + Math.random().toString(36).slice(2, 6));
      i.position.set(x, y, z); i.scaling.set(sx, sy, 1); i.isPickable = false; i.alwaysSelectAsActiveMesh = true;
      i.instancedBuffers.color = new BB.Color4(...col);
      this.meshes.push(i);
      return i;
    };
    const Y0 = PAD_H;
    this.centres.push({ x: (c.pad[0] + c.pad[2]) / 2, z: (c.pad[1] + c.pad[3]) / 2 });
    if (map.heli) this.centres.push({ x: (map.heli.area.min.x + map.heli.area.max.x) / 2, z: (map.heli.area.min.z + map.heli.area.max.z) / 2 });
    // fires (crash site on the forecourt + v1.148.0 the crashed helicopter: on the grass, one up on its engine)
    const nf = q === 0 ? 2 : 4;
    const allFires = [...c.fires.map((f) => ({ ...f, y: Y0, pool: true })), ...(map.heli?.fires ?? []).map((f) => ({ ...f, y: f.y ?? 0, pool: !f.y }))];
    for (const f of allFires) {
      const fy = f.y;
      for (let k = 0; k < nf; k++) {
        const a = (k / nf) * Math.PI * 2, d = f.r * (k ? 0.45 : 0.1), w = f.r * (k ? 1.0 : 1.4), h = f.h * (k ? 0.8 : 1.15);
        const x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d;
        this.flames.push({ inst: add(flameP, x, fy + h / 2, z, w, h, [1, 1, 1, 1]), x, y: fy, z, w, h, ph: Math.random() * 10 });
      }
      this.glows.push({ inst: add(glowP, f.x, fy + f.h * 0.5, f.z, f.r * 4, f.r * 4, [1, 0.45, 0.12, 1]), base: [1, 0.45, 0.12, 1], size: f.r * 4, kind: 'fire', ph: Math.random() * 10 });
      if (f.pool) add(poolP, f.x, fy + 0.03, f.z, f.r * 6, f.r * 6, [0.7, 0.3, 0.08, 1]);
      const ns = q === 0 ? 3 : 6;
      for (let k = 0; k < ns; k++) this.smoke.push({ inst: add(smokeP, f.x, fy, f.z, 1, 1, [0.1, 0.09, 0.09, 0.8]), x: f.x, y: fy + f.h, z: f.z, t: k / ns, life: 5, size: f.r * 2.2, rise: 1.6, drift: 0.5, col: [0.12, 0.11, 0.11, 0.75] });
    }
    // the saucer: purple rim lights (tilted disc), core glow, purple smoke
    { const u = c.ufo, n = q === 0 ? 10 : 16;
      const cr = Math.cos(u.roll), sr = Math.sin(u.roll), cp = Math.cos(u.pitch), sp = Math.sin(u.pitch);
      const P = (lx: number, ly: number, lz: number) => { let X = lx * cr - ly * sr, Y = lx * sr + ly * cr, Z = lz; const Y2 = Y * cp - Z * sp, Z2 = Y * sp + Z * cp; Y = Y2; Z = Z2; return [u.x + X, u.y + Y, u.z + Z]; };
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, [x, y, z] = P(Math.cos(a) * (u.r - 0.25), 0.2, Math.sin(a) * (u.r - 0.25));
        this.glows.push({ inst: add(glowP, x, y, z, 1.1, 1.1, [0.75, 0.25, 1, 1]), base: [0.75, 0.25, 1, 1], size: 1.1, kind: 'ufo', ph: k * 0.6 });
      }
      const [cx, cy, cz] = P(0, 1.6, 0);
      this.glows.push({ inst: add(glowP, cx, cy, cz, 5, 5, [0.55, 0.2, 0.9, 1]), base: [0.55, 0.2, 0.9, 1], size: 5, kind: 'ufo', ph: 0 });
      add(poolP, u.x - 2.5, Y0 + 0.04, u.z - 1, 13, 11, [0.35, 0.1, 0.5, 1]);
      const ns = q === 0 ? 5 : 10;
      for (let k = 0; k < ns; k++) this.smoke.push({ inst: add(smokeP, cx, cy, cz, 1, 1, [0.6, 0.3, 0.8, 0.5]), x: cx - 1.5 + Math.random() * 3, y: cy, z: cz - 1 + Math.random() * 2, t: k / ns, life: 7, size: 3.2, rise: 1.4, drift: 0.9, col: [0.62, 0.32, 0.85, 0.42] });
    }
    // FBI light bars (SUVs on the roof, the sedan on the dashboard) + red/blue light on the ground
    for (const v of c.vehicles) {
      if (v.kind === 'tanker' || v.kind === 'tank') continue;
      const y = (v.y ?? 0) + (v.kind === 'suv' ? 1.93 : 1.0), lz = v.kind === 'suv' ? -0.03 : 0.75;
      for (const lx of [-0.38, 0.38]) {
        const [x, z] = toWorld(v.x, v.z, v.yaw, lx, lz), red = lx < 0;
        this.bars.push({ inst: add(glowP, x, y, z, 0.8, 0.8, red ? [1, 0.1, 0.1, 1] : [0.15, 0.35, 1, 1]), red, ph: v.x * 0.37, size: 0.8 });
      }
      for (const red of [true, false]) this.pools.push({ inst: add(poolP, v.x, (v.y ?? 0) + 0.05, v.z, 8, 8, red ? [0.8, 0.05, 0.05, 1] : [0.08, 0.2, 0.9, 1]), red, ph: v.x * 0.37 });
    }
    // flood lights: halo at the head + a warm pool on the ground in front
    for (const f of c.floods) {
      const [x, z] = toWorld(f.x, f.z, f.yaw, 0, -0.2), [gx, gz] = toWorld(f.x, f.z, f.yaw, 0, -3.2);
      this.glows.push({ inst: add(glowP, x, Y0 + 2.58, z, 2.6, 2.6, [1, 0.95, 0.8, 1]), base: [1, 0.95, 0.8, 1], size: 2.6, kind: 'flood', ph: 0 });
      add(poolP, gx, Y0 + 0.035, gz, 7, 7, [0.55, 0.5, 0.38, 1]);
    }
    // v1.149.0: FBI camp — glowing alien fragments + shards, the sample in the containment pod, purple goo, light tower
    { const C = c.camp;
      C.frags.forEach((f, i) => this.glows.push({ inst: add(glowP, f.x, Y0 + f.h * 0.55, f.z, f.h * 1.5, f.h * 1.5, [0.7, 0.3, 1, 1]), base: [0.7, 0.3, 1, 1], size: f.h * 1.5, kind: 'ufo', ph: i * 1.3 }));
      if (q > 0) C.shards.forEach((f, i) => this.glows.push({ inst: add(glowP, f.x, Y0 + f.h * 0.5, f.z, 0.7, 0.7, [0.6, 0.25, 0.95, 1]), base: [0.6, 0.25, 0.95, 1], size: 0.7, kind: 'ufo', ph: i * 0.7 }));
      this.glows.push({ inst: add(glowP, C.pod.x, Y0 + 1.15, C.pod.z, 1.3, 1.3, [0.75, 0.3, 1, 1]), base: [0.75, 0.3, 1, 1], size: 1.3, kind: 'ufo', ph: 0.4 });
      for (const [x, z, rx, rz] of C.goo) add(poolP, x, Y0 + 0.04, z, rx * 3.2, rz * 3.2, [0.35, 0.1, 0.55, 1]);
      const t = C.tower;
      for (const lx of [-0.66, -0.22, 0.22, 0.66]) { const [x, z] = toWorld(t.x, t.z, t.yaw, lx, -0.25); this.glows.push({ inst: add(glowP, x, Y0 + 6.41, z, 1.5, 1.5, [1, 0.95, 0.8, 1]), base: [1, 0.95, 0.8, 1], size: 1.5, kind: 'flood', ph: 0 }); }
      { const [x, z] = toWorld(t.x, t.z, t.yaw, 0, 6); add(poolP, x, Y0 + 0.035, z, 9, 9, [0.5, 0.46, 0.36, 1]); }
    }
    // sort order: pools first, then smoke, then the bright additive bits
    poolP.renderingGroupId = 0; smokeP.alphaIndex = 1; glowP.alphaIndex = 2; flameP.alphaIndex = 3;
  }

  update(dt: number, cam: { x: number; z: number }) {
    if (this.centres.every((c) => Math.hypot(cam.x - c.x, cam.z - c.z) > 160)) return;
    this.t += dt;
    const t = this.t, C = BABYLON.Color4;
    for (const f of this.flames) {
      const n = 0.82 + 0.18 * Math.sin(t * 11 + f.ph) + 0.1 * Math.sin(t * 23 + f.ph * 2);
      const h = f.h * n, w = f.w * (0.9 + 0.1 * Math.sin(t * 7 + f.ph));
      f.inst.scaling.set(w, h, 1); f.inst.position.y = f.y + h / 2;
    }
    for (const g of this.glows) {
      const k = g.kind === 'fire' ? 0.75 + 0.25 * Math.sin(t * 13 + g.ph) * Math.sin(t * 5.3 + g.ph)
        : g.kind === 'ufo' ? 0.55 + 0.45 * Math.max(0, Math.sin(t * 2.2 - g.ph)) : 1;
      g.inst.instancedBuffers.color = new C(g.base[0] * k, g.base[1] * k, g.base[2] * k, 1);
    }
    // police pattern: red/blue alternate in quick double flashes
    const on = (red: boolean, ph: number) => { const c = ((t * 2.2 + ph) % 1 + 1) % 1, a = red ? c < 0.5 : c >= 0.5, s = (c % 0.5) / 0.5; return a && (s < 0.18 || (s > 0.3 && s < 0.48)) ? 1 : 0.08; };
    for (const b of this.bars) { const k = on(b.red, b.ph); b.inst.instancedBuffers.color = b.red ? new C(1 * k, 0.1 * k, 0.1 * k, 1) : new C(0.15 * k, 0.35 * k, 1 * k, 1); b.inst.scaling.setAll(b.size * (0.6 + 0.6 * k)); }
    for (const p of this.pools) { const k = on(p.red, p.ph) * 0.9; p.inst.instancedBuffers.color = p.red ? new C(0.8 * k, 0.05 * k, 0.05 * k, 1) : new C(0.08 * k, 0.2 * k, 0.9 * k, 1); }
    for (const s of this.smoke) {
      s.t = (s.t + dt / s.life) % 1;
      const a = s.t, fade = Math.sin(Math.PI * a);
      s.inst.position.set(s.x + Math.sin(a * 3 + s.x) * s.drift * a * 2, s.y + a * s.rise * s.life * 0.6, s.z + a * s.drift * 1.5);
      s.inst.scaling.setAll(s.size * (0.5 + a * 1.6));
      s.inst.instancedBuffers.color = new C(s.col[0], s.col[1], s.col[2], s.col[3] * fade);
    }
  }

  dispose() { for (const m of this.meshes) m.dispose(); this.meshes = []; }
}
