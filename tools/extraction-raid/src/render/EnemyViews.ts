// Enemy models = full CharacterViews (skinned body with the class outfit, the armour/helmet they really
// wear and the weapon they really fight with) driven by the procedural Animator from the AI state.
// Telegraphs: body overlay glows orange → red during a windup, a ground ring shows slam / charge areas.
// LOD: animation runs every frame up close, every 2nd frame from 25 m, every 4th from 55 m; hidden past 150 m.
import type { Enemy } from '../sim/ai/EnemySystem';
import type { World } from '../sim/World';
import { CharacterView } from './gfx/character';
import { bolasWrap } from './gfx/bolas';
import type { ClassKey } from './gfx/outfits';
import type { AnimInput } from './gfx/anim';

declare const BABYLON: any;
const B = () => BABYLON;

interface View { ch: CharacterView; bar: any; barFg: any; ring: any; acc: number; frame: number; wasDead: boolean; weaponDef: string | null; wrap?: any }

const CLS: Record<string, ClassKey> = { scavenger: 'scavenger', bandit: 'bandit', elite: 'elite', miniboss: 'brute', boss: 'boss' };

export class EnemyViews {
  private views = new Map<number, View>();
  private ringMat: any; private barBg: any; private barFg: any; private barFgBoss: any;
  private n = 0;
  /** v1.180.0: draw distance (phones: Low 85 m, Medium 115 m, High 150 m) — past it the fog hides them anyway. */
  far = 150;

  constructor(private scene: any, private world: World, private keyLight?: any) {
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

  private build(e: Enemy) {
    const BB = B(), t = e.type;
    const ch = new CharacterView(this.scene, {
      cls: CLS[e.kind] ?? 'scavenger', seed: e.id * 7 + 3, helmet: e.armor.helmet, armor: e.armor.armor,
      weapon: e.weapon, scale: t.scale, heavy: !!t.boss,
    }, this.keyLight);
    const root = ch.rig.root;
    const bar = BB.MeshBuilder.CreatePlane(`ebar${e.id}`, { width: 0.9, height: 0.08 }, this.scene);
    bar.billboardMode = BB.Mesh.BILLBOARDMODE_ALL; bar.material = this.barBg; bar.parent = root; bar.position.y = 2.2; bar.isPickable = false;
    const barFg = BB.MeshBuilder.CreatePlane(`ebarf${e.id}`, { width: 0.88, height: 0.06 }, this.scene);
    barFg.parent = bar; barFg.position.z = -0.005; barFg.material = t.boss ? this.barFgBoss : this.barFg; barFg.isPickable = false;
    const ring = BB.MeshBuilder.CreateDisc(`ering${e.id}`, { radius: 1, tessellation: 32 }, this.scene);
    ring.rotation.x = Math.PI / 2; ring.material = this.ringMat; ring.isPickable = false; ring.setEnabled(false);
    this.views.set(e.id, { ch, bar, barFg, ring, acc: 0, frame: e.id, wasDead: false, weaponDef: e.weapon ? e.weapon.uid ?? e.weapon.def : null });
  }

  /** Hit flash + recoil. */
  flash(id: number) { this.views.get(id)?.ch.hit(1); }

  /** Animation input for this enemy right now (exported for tests). */
  static input(e: Enemy, w: World): AnimInput {
    const dead = e.state === 'dead';
    let aimYaw: number | null = null, aimPitch = 0;
    const a = e.attack;
    const tgt = a ? a.aim : e.target !== null && e.seesTarget ? w.players.get(e.target)?.pos : null;
    if (tgt) {
      const dx = tgt.x - e.pos.x, dz = tgt.z - e.pos.z;
      aimYaw = Math.atan2(dx, dz);
      aimPitch = -Math.atan2((tgt.y ?? e.pos.y) - e.pos.y, Math.hypot(dx, dz) || 1) * 0.6;
    }
    let attack: AnimInput['attack'] = null;
    if (a && !dead) {
      const dur = a.phase === 'windup' ? a.def.windup : a.phase === 'recovery' ? a.def.recovery : 0.18;
      attack = { kind: a.def.kind, phase: a.phase, k: Math.min(1, a.t / Math.max(0.01, dur)) };
    }
    return { vx: e.vel.x, vz: e.vel.z, yaw: e.yaw, aimYaw, aimPitch, weapon: 'none', attack, stunned: e.stunT > 0, dead };
  }

  /** `seen` (optional) = room culling: enemies behind the warehouse walls are hidden and not animated. */
  sync(alpha: number, dt: number, cam: { x: number; z: number }, seen?: (e: Enemy) => boolean) {
    this.n++;
    for (const e of this.world.ai.enemies) {
      let v = this.views.get(e.id);
      if (!v) { this.build(e); v = this.views.get(e.id); if (!v) continue; } // v1.215.0: purge raiders arrive mid-raid
      const ch = v.ch, root = ch.rig.root;
      const dist = Math.hypot(e.pos.x - cam.x, e.pos.z - cam.z);
      const visible = dist < this.far && (!seen || seen(e));
      ch.setEnabled(visible);
      const dead = e.state === 'dead';
      if (!visible) { v.ring.setEnabled(false); v.bar.setEnabled(false); v.wrap?.setEnabled(false); v.acc = Math.min(0.1, v.acc + dt); continue; }
      // bolas round the legs (v1.181.0)
      const tangled = !dead && (e.tangleT ?? 0) > 0;
      if (tangled && !v.wrap) { v.wrap = bolasWrap(this.scene, `ewrap${e.id}`); v.wrap.parent = root; }
      v.wrap?.setEnabled(tangled);
      // the weapon can change (dev tools / tests)
      const wd = e.weapon ? e.weapon.uid ?? e.weapon.def : null;
      if (wd !== v.weaponDef) { ch.setWeapon(e.weapon); v.weaponDef = wd; }
      root.position.set(e.prevPos.x + (e.pos.x - e.prevPos.x) * alpha, e.pos.y, e.prevPos.z + (e.pos.z - e.prevPos.z) * alpha);
      root.rotation.y = e.yaw;
      // Telegraph tint: orange → red during the windup; yellow wobble while stunned.
      let tint: [number, number, number, number] | null = null;
      const a = e.attack;
      if (a && !dead) {
        const k = a.phase === 'windup' ? Math.min(1, a.t / a.def.windup) : 1;
        if (a.phase === 'windup') tint = k > 0.7 ? [1, 0.12, 0.05, 0.42] : [1, 0.45, 0.05, 0.1 + 0.3 * k];
        else if (a.phase === 'active') tint = [1, 0.1, 0.05, 0.45];
        const showRing = (a.def.kind === 'slam' || a.def.kind === 'charge') && a.phase === 'windup';
        v.ring.setEnabled(showRing);
        if (showRing) {
          const r = a.def.kind === 'slam' ? a.def.radius! * (0.35 + 0.65 * k) : 1.3;
          v.ring.position.set(root.position.x, 0.05, root.position.z);
          v.ring.scaling.set(r, r, 1);
        }
      } else v.ring.setEnabled(false);
      if (e.stunT > 0 && !dead) tint = [1, 0.9, 0.2, 0.25 + 0.2 * Math.sin(performance.now() / 90)];
      // LOD: skip animation frames far away (dt is accumulated so motion stays correct).
      v.acc += dt;
      const every = dist < 25 || (a && !dead) ? 1 : dist < 55 ? 2 : 4;
      if ((this.n + v.frame) % every === 0 || dead !== v.wasDead) {
        const inp = EnemyViews.input(e, this.world);
        inp.weapon = ch.weaponKind;
        ch.update(Math.min(0.1, v.acc), inp, tint);
        v.acc = 0;
      }
      v.wasDead = dead;
      // Health bar when hurt or fighting.
      const showBar = !dead && dist < 45 && (e.engaged || e.hp < e.maxHp);
      v.bar.setEnabled(showBar);
      if (showBar) { const r = e.hp / e.maxHp; v.barFg.scaling.x = Math.max(0.001, r); v.barFg.position.x = -(1 - r) * 0.44; }
    }
  }

  /** Test/debug: the character view of an enemy. */
  view(id: number) { return this.views.get(id)?.ch; }
}
