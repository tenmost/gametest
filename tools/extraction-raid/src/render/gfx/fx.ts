// Small pooled impact effects (no allocations while playing): stone chips that bounce + a dust puff.
// Chips = instances of one mesh (1 draw call), dust = a few billboard planes sharing one material.
import { Geo } from './geo';
import { T, atlasMaterial } from './atlas';
declare const BABYLON: any;

interface Chip { m: any; vx: number; vy: number; vz: number; t: number; spin: number }
interface Puff { m: any; t: number; life: number; s0: number }

export function stoneGeo(size = 0.042, seed = 1) {
  const g = new Geo();
  g.ball(size, size * 0.82, size * 1.08, { p: [0, 0, 0], r: [seed, seed * 2, 0] }, { c: '#8f8b82', t: T.STONE }, { seg: 5, smooth: false });
  return g;
}

export class ImpactFX {
  private chips: Chip[] = []; private puffs: Puff[] = []; private ci = 0; private pi = 0;
  private dustMat: any;
  constructor(private scene: any) {
    const BB = BABYLON;
    const chipT = new Geo();
    chipT.ball(0.016, 0.012, 0.018, { p: [0, 0, 0] }, { c: '#8a857a', t: T.STONE }, { seg: 4, smooth: false });
    const chipM = chipT.toMesh('fxChip', scene, atlasMaterial(scene));
    chipM.isVisible = false;
    for (let i = 0; i < 36; i++) {
      const m = chipM.createInstance('chip' + i); m.isPickable = false; m.setEnabled(false);
      this.chips.push({ m, vx: 0, vy: 0, vz: 0, t: 0, spin: 0 });
    }
    // soft round dust sprite drawn on a small canvas
    const tex = new BB.DynamicTexture('fxDust', { width: 64, height: 64 }, scene, false);
    const c = tex.getContext(); const gr = c.createRadialGradient(32, 32, 2, 32, 32, 31);
    gr.addColorStop(0, 'rgba(200,188,165,0.9)'); gr.addColorStop(0.6, 'rgba(170,158,135,0.45)'); gr.addColorStop(1, 'rgba(150,140,120,0)');
    c.fillStyle = gr; c.fillRect(0, 0, 64, 64); tex.update(); tex.hasAlpha = true;
    const mat = (this.dustMat = new BB.StandardMaterial('fxDustMat', scene));
    mat.diffuseTexture = tex; mat.opacityTexture = tex; mat.emissiveColor = new BB.Color3(0.75, 0.72, 0.66);
    mat.disableLighting = true; mat.backFaceCulling = false; mat.specularColor = BB.Color3.Black();
    for (let i = 0; i < 8; i++) {
      const m = BB.MeshBuilder.CreatePlane('dust' + i, { size: 1 }, scene);
      m.billboardMode = BB.Mesh.BILLBOARDMODE_ALL; m.material = mat; m.isPickable = false; m.setEnabled(false);
      m.visibility = 0;
      this.puffs.push({ m, t: 0, life: 0.6, s0: 0.3 });
    }
  }

  /** Stone hits something: chips fly out against `dir` (the travel direction), plus a dust puff. */
  stone(x: number, y: number, z: number, dir: { x: number; y: number; z: number }, big = 1) {
    const L = Math.hypot(dir.x, dir.y, dir.z) || 1, bx = -dir.x / L, bz = -dir.z / L;
    for (let i = 0; i < 6; i++) {
      const c = this.chips[this.ci++ % this.chips.length];
      const a = Math.random() * Math.PI * 2, s = 1.2 + Math.random() * 2.2;
      c.vx = (bx * 0.8 + Math.cos(a) * 0.7) * s; c.vz = (bz * 0.8 + Math.sin(a) * 0.7) * s; c.vy = 1.5 + Math.random() * 2.2;
      c.t = 0.7 + Math.random() * 0.4; c.spin = (Math.random() - 0.5) * 20;
      c.m.position.set(x, y, z); c.m.scaling.setAll((0.7 + Math.random() * 0.8) * big); c.m.setEnabled(true);
    }
    const p = this.puffs[this.pi++ % this.puffs.length];
    p.t = 0; p.life = 0.6; p.s0 = 0.4 * big; p.m.position.set(x + bx * 0.05, y, z + bz * 0.05); p.m.setEnabled(true);
  }

  /** Firearms (Dec 2026): a bullet hits the world — a few small chips and a little dust puff. */
  bullet(x: number, y: number, z: number) {
    for (let i = 0; i < 3; i++) {
      const c = this.chips[this.ci++ % this.chips.length];
      const a = Math.random() * Math.PI * 2, sp = 0.8 + Math.random() * 1.6;
      c.vx = Math.cos(a) * sp; c.vz = Math.sin(a) * sp; c.vy = 1 + Math.random() * 1.8;
      c.t = 0.4 + Math.random() * 0.3; c.spin = (Math.random() - 0.5) * 20;
      c.m.position.set(x, y, z); c.m.scaling.setAll(0.45 + Math.random() * 0.4); c.m.setEnabled(true);
    }
    const p = this.puffs[this.pi++ % this.puffs.length];
    p.t = 0; p.life = 0.4; p.s0 = 0.15; p.m.position.set(x, y, z); p.m.setEnabled(true);
  }

  update(dt: number) {
    for (const c of this.chips) {
      if (c.t <= 0) continue;
      c.t -= dt;
      const m = c.m;
      c.vy -= 12 * dt;
      m.position.x += c.vx * dt; m.position.y += c.vy * dt; m.position.z += c.vz * dt;
      if (m.position.y < 0.02) { m.position.y = 0.02; c.vy = -c.vy * 0.35; c.vx *= 0.6; c.vz *= 0.6; }
      m.rotation.x += c.spin * dt; m.rotation.z += c.spin * 0.7 * dt;
      if (c.t <= 0) m.setEnabled(false);
    }
    for (const p of this.puffs) {
      if (p.t >= p.life) continue;
      p.t += dt;
      const k = Math.min(1, p.t / p.life);
      p.m.scaling.setAll(p.s0 + k * 0.7);
      p.m.position.y += dt * 0.35;
      p.m.visibility = 1 - k * k;
      if (k >= 1) p.m.setEnabled(false);
    }
  }
}
