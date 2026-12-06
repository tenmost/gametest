// Placeholder enemy models + readable attack telegraphs. Each enemy = 2 meshes (body + weapon arm) to keep draw calls low.
import type { Enemy } from '../sim/ai/EnemySystem';
import { ITEMS } from '../sim/items';
import type { World } from '../sim/World';

declare const BABYLON: any;
const B = () => BABYLON;

interface View { root: any; body: any; arm: any; mat: any; bar: any; barFg: any; ring: any; fall: number; flash: number }

const hex = (h: string) => { const c = B().Color3.FromHexString(h); return [c.r, c.g, c.b, 1]; };

export class EnemyViews {
  private views = new Map<number, View>();
  private ringMat: any; private barBg: any; private barFg: any; private barFgBoss: any;

  constructor(private scene: any, private world: World) {
    const BB = B();
    const m = (name: string, color: string, alpha = 1) => {
      const x = new BB.StandardMaterial(name, scene);
      x.diffuseColor = BB.Color3.FromHexString(color); x.emissiveColor = BB.Color3.FromHexString(color); x.disableLighting = true;
      x.specularColor = BB.Color3.Black(); if (alpha < 1) { x.alpha = alpha; x.backFaceCulling = false; }
      return x;
    };
    this.ringMat = m('enemyRing', '#ff3b30', 0.38);
    this.barBg = m('ebarBg', '#1a1a1a'); this.barFg = m('ebarFg', '#e74c3c'); this.barFgBoss = m('ebarFgBoss', '#ff9f1a');
    for (const e of world.ai.enemies) this.build(e);
  }

  /** Box with a vertex colour, positioned relative to the enemy root. */
  private part(w: number, h: number, d: number, x: number, y: number, z: number, color: string, sphere = false) {
    const BB = B();
    const m = sphere ? BB.MeshBuilder.CreateSphere('ep', { diameter: w, segments: 6 }, this.scene) : BB.MeshBuilder.CreateBox('ep', { width: w, height: h, depth: d }, this.scene);
    m.position.set(x, y, z);
    const n = m.getTotalVertices(), c = hex(color), cols: number[] = [];
    for (let i = 0; i < n; i++) cols.push(...c);
    m.setVerticesData(BB.VertexBuffer.ColorKind, cols);
    return m;
  }

  private build(e: Enemy) {
    const BB = B(), t = e.type;
    const root = new BB.TransformNode(`enemy${e.id}`, this.scene);
    root.scaling.set(t.scale, t.scale, t.scale);
    const P = (w: number, h: number, d: number, x: number, y: number, z: number, col: string, sph = false) => this.part(w, h, d, x, y, z, col, sph);
    const dark = '#2b2b2b';
    const parts = [
      P(0.5, 0.6, 0.3, 0, 1.15, 0, t.color), P(0.2, 0.85, 0.22, -0.13, 0.425, 0, dark), P(0.2, 0.85, 0.22, 0.13, 0.425, 0, dark),
      P(0.14, 0.62, 0.16, -0.34, 1.13, 0, t.color), P(0.3, 0, 0, 0, 1.62, 0, '#c9a27e', true),
    ];
    if (e.armor.armor) parts.push(...this.chest(ITEMS[e.armor.armor.def].material ?? 'leather', ITEMS[e.armor.armor.def].color));
    if (e.armor.helmet) parts.push(...this.helm(ITEMS[e.armor.helmet.def].material ?? 'leather', ITEMS[e.armor.helmet.def].color));
    // Boss marker: shoulder plates.
    if (t.boss) parts.push(P(0.75, 0.12, 0.38, 0, 1.47, 0, '#1c1c1c'));
    const body = BB.Mesh.MergeMeshes(parts, true, true);
    const mat = new BB.StandardMaterial(`emat${e.id}`, this.scene);
    mat.specularColor = BB.Color3.Black(); mat.diffuseColor = BB.Color3.White();
    body.material = mat; body.parent = root; body.isPickable = false; body.useVertexColors = true;
    // Weapon arm (pivot at the shoulder so it can be raised during windups).
    const arm = new BB.TransformNode(`earm${e.id}`, this.scene);
    arm.parent = root; arm.position.set(0.34, 1.42, 0);
    // The weapon in hand is the weapon it fights with (and drops).
    const wdef = e.weapon?.def;
    const armParts = [P(0.14, 0.62, 0.16, 0, -0.29, 0, t.color)];
    if (wdef === 'stone_shooter') armParts.push(P(0.05, 0.22, 0.05, 0, -0.66, 0.12, '#8a5a32'), P(0.05, 0.16, 0.05, -0.05, -0.84, 0.12, '#8a5a32'), P(0.05, 0.16, 0.05, 0.05, -0.84, 0.12, '#8a5a32'));
    else if (wdef === 'bow') armParts.push(P(0.04, 0.9, 0.06, 0, -0.62, 0.12, '#6b4426'));
    else if (t.boss) armParts.push(P(0.06, 0.8, 0.06, 0, -0.7, 0.1, '#5a4636'), P(0.08, 0.3, 0.36, 0, -1.02, 0.22, '#7d858c'));
    else armParts.push(P(0.05, 0.55, 0.05, 0, -0.6, 0.1, '#5a4636'), P(0.03, 0.12, 0.18, 0, -0.85, 0.15, '#9aa3ab'));
    const armMesh = BB.Mesh.MergeMeshes(armParts, true, true);
    armMesh.material = mat; armMesh.parent = arm; armMesh.isPickable = false; armMesh.useVertexColors = true;
    // Health bar (billboard) and telegraph ring.
    const bar = BB.MeshBuilder.CreatePlane(`ebar${e.id}`, { width: 0.9, height: 0.08 }, this.scene);
    bar.billboardMode = BB.Mesh.BILLBOARDMODE_ALL; bar.material = this.barBg; bar.parent = root; bar.position.y = 2.15; bar.isPickable = false;
    const barFg = BB.MeshBuilder.CreatePlane(`ebarf${e.id}`, { width: 0.88, height: 0.06 }, this.scene);
    barFg.parent = bar; barFg.position.z = -0.005; barFg.material = t.boss ? this.barFgBoss : this.barFg; barFg.isPickable = false;
    const ring = BB.MeshBuilder.CreateDisc(`ering${e.id}`, { radius: 1, tessellation: 32 }, this.scene);
    ring.rotation.x = Math.PI / 2; ring.material = this.ringMat; ring.isPickable = false; ring.setEnabled(false);
    this.views.set(e.id, { root, body, arm, mat, bar, barFg, ring, fall: 0, flash: 0 });
  }

  /** Bucket helmet: tall shell, darker eye-slit band, rim. Steel gets a crest, wood a plank seam. */
  private helm(mat: string, col: string) {
    const P = this.part.bind(this), dark = '#1a1a1a';
    const out = [P(0.36, 0.28, 0.36, 0, 1.68, 0, col), P(0.4, 0.035, 0.4, 0, 1.55, 0, col), P(0.26, 0.03, 0.02, 0, 1.69, 0.185, dark)];
    if (mat === 'steel') out.push(P(0.04, 0.06, 0.36, 0, 1.84, 0, '#c4cad0'));
    if (mat === 'wood') out.push(P(0.37, 0.02, 0.37, 0, 1.75, 0, '#7d5631'));
    return out;
  }

  /** Chest armour: front plate + shoulder straps; steel adds rivets and a belly plate, wood adds plank lines. */
  private chest(mat: string, col: string) {
    const P = this.part.bind(this), strap = '#3b2a1c';
    const out = [P(0.56, 0.5, 0.36, 0, 1.18, 0, col), P(0.07, 0.04, 0.38, -0.17, 1.44, 0, strap), P(0.07, 0.04, 0.38, 0.17, 1.44, 0, strap)];
    if (mat === 'steel') {
      out.push(P(0.5, 0.14, 0.38, 0, 0.95, 0, '#7b8288'));
      for (const x of [-0.2, 0.2]) for (const y of [1.05, 1.32]) out.push(P(0.035, 0.035, 0.02, x, y, 0.185, '#d8dde2'));
    } else if (mat === 'wood') {
      for (const y of [1.06, 1.2, 1.34]) out.push(P(0.57, 0.015, 0.37, 0, y, 0, '#7d5631'));
    } else out.push(P(0.58, 0.05, 0.38, 0, 0.97, 0, strap)); // leather belt
    return out;
  }

  flash(id: number) { const v = this.views.get(id); if (v) v.flash = 0.12; }

  sync(alpha: number, dt: number, cam: { x: number; z: number }) {
    const BB = B();
    for (const e of this.world.ai.enemies) {
      const v = this.views.get(e.id);
      if (!v) continue;
      const dist = Math.hypot(e.pos.x - cam.x, e.pos.z - cam.z);
      const visible = dist < 150;
      v.root.setEnabled(visible);
      if (!visible) continue;
      v.root.position.set(e.prevPos.x + (e.pos.x - e.prevPos.x) * alpha, e.pos.y, e.prevPos.z + (e.pos.z - e.prevPos.z) * alpha);
      v.root.rotation.y = e.yaw;
      const dead = e.state === 'dead';
      v.fall += ((dead ? 1 : 0) - v.fall) * Math.min(1, dt * 6);
      v.root.rotation.x = -v.fall * Math.PI / 2;
      // Telegraph: glow orange → red during windup; arm raises; ring shows slam / charge area.
      let glow = 0, red = 0, yellow = 0, armX = 0;
      const a = e.attack;
      if (a && !dead) {
        const k = a.phase === 'windup' ? Math.min(1, a.t / a.def.windup) : 1;
        const ranged = a.def.kind === 'ranged';
        if (a.phase === 'windup') { glow = 0.25 + 0.75 * k; red = k > 0.7 ? 1 : 0; armX = ranged ? -1.55 * Math.min(1, k * 2) : -2.6 * k; }
        else if (a.phase === 'active') { glow = 1; red = 1; armX = ranged ? -1.55 : 0.5; }
        else { armX = ranged ? -0.6 : 0.3; }
        const showRing = (a.def.kind === 'slam' || a.def.kind === 'charge') && a.phase === 'windup';
        v.ring.setEnabled(showRing);
        if (showRing) {
          const r = a.def.kind === 'slam' ? a.def.radius! * (0.35 + 0.65 * k) : 1.3;
          v.ring.position.set(v.root.position.x, 0.05, v.root.position.z);
          v.ring.scaling.set(r, r, 1);
        }
      } else v.ring.setEnabled(false);
      if (e.stunT > 0 && !dead) { yellow = 0.6 + 0.4 * Math.sin(performance.now() / 90); armX = 0.4; }
      v.arm.rotation.x += (armX - v.arm.rotation.x) * Math.min(1, dt * 14);
      v.flash = Math.max(0, v.flash - dt);
      const f = v.flash > 0 ? 0.8 : 0;
      v.mat.emissiveColor = new BB.Color3(Math.max(glow * (0.9 + red * 0.1), yellow, f), Math.max(glow * 0.35 * (1 - red), yellow * 0.85, f), f);
      // Health bar when hurt or fighting.
      const showBar = !dead && dist < 45 && (e.engaged || e.hp < e.maxHp);
      v.bar.setEnabled(showBar);
      if (showBar) { const r = e.hp / e.maxHp; v.barFg.scaling.x = Math.max(0.001, r); v.barFg.position.x = -(1 - r) * 0.44; }
    }
  }
}
