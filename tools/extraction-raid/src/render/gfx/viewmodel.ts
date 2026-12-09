// FIRST-PERSON VIEW: the weapon you really hold (its rarity look) + your arms (sleeves, gloves and the
// bracers of the armour you wear). Rebuilt only when the weapon or armour changes. Everything is parented
// to the camera and drawn in the viewmodel rendering group (never clips into walls).
//  • Axe: right hand on the haft, windup → strike → recover from the sim's swing timer.
//  • Arrow Thrower + Stone Thrower: both hands (rear grip + front peg); a tap fires at once: the body kicks
//    back, the side lever / crank whirls and the Stone Thrower's gear wheels spin; the Arrow Thrower's drum
//    turns one notch and the next arrow appears on the rail when it is ready to fire again.
import { Geo } from './geo';
import { T, atlasMaterial } from './atlas';
import { buildWeapon, buildHammerGeo, PIVOTS, AKR_IRON_Y, GUN_SIGHT, GUN_IDS, type WeaponId } from './weapons';
import { gearOf } from './character';
import { RARITY_ACCENT, tierOf } from './outfits';
import type { ItemStack } from '../../sim/items';
declare const BABYLON: any;

const GLOW = ['#ffffff', '#7dff8a', '#6cb4ff', '#c78cff', '#ffcf5a'];
const lerp = (a: number, b: number, t: number) => a + (b - a) * Math.min(1, Math.max(0, t));
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

/** One arm: fist at the origin, forearm along +Y up to the elbow. */
function armGeo(armor: ItemStack | null, left: boolean): Geo {
  const g = new Geo(), look = gearOf(armor);
  const sleeve = '#55603d', glove = '#3a2a1e', cuff = '#2b2016';
  g.box(0.085, 0.36, 0.08, { p: [0, 0.22, 0] }, { c: sleeve, t: T.CLOTH }, { bev: 0.018, top: [1.12, 1.12] });
  g.box(0.08, 0.05, 0.075, { p: [0, 0.05, 0] }, { c: cuff, t: T.LEATHER }, { bev: 0.012 });
  g.box(0.085, 0.075, 0.07, { p: [0, -0.015, 0] }, { c: glove, t: T.LEATHER }, { bev: 0.016 });
  for (let i = 0; i < 4; i++) g.box(0.02, 0.03, 0.03, { p: [-0.03 + i * 0.02, -0.06, 0.03] }, { c: glove, t: T.LEATHER }, { bev: 0.007 });
  g.box(0.025, 0.05, 0.026, { p: [left ? 0.048 : -0.048, -0.02, 0.03], r: [0, 0, left ? -0.4 : 0.4] }, { c: glove, t: T.LEATHER }, { bev: 0.008 });
  if (look) {
    const t = look.tier, acc = RARITY_ACCENT[t];
    if (look.variant === 'foreman') { // The Foreman's bracer: dark rounded steel + yellow band + bolts
      g.box(0.104, 0.17, 0.1, { p: [0, 0.17, 0] }, { c: '#575c63', t: T.METAL }, { bev: 0.03, top: [1.1, 1.1] });
      g.box(0.108, 0.03, 0.104, { p: [0, 0.22, 0] }, { c: '#f2b21c', t: T.PLAIN }, { bev: 0.008 });
      for (const y of [0.12, 0.27]) g.ball(0.011, 0.011, 0.011, { p: [0, y, 0.052] }, { c: t >= 4 ? '#ffd36a' : '#3f4349', t: T.METAL }, { seg: 5 });
    } else if (look.variant === 'drain') { // The Drainkeeper's bracer: weathered dark steel, green band, rust spot
      g.box(0.104, 0.17, 0.1, { p: [0, 0.17, 0] }, { c: '#4a524c', t: T.METAL }, { bev: 0.03, top: [1.1, 1.1] });
      g.box(0.108, 0.026, 0.104, { p: [0, 0.22, 0] }, { c: '#7fae4a', t: T.PLAIN }, { bev: 0.008 });
      g.ball(0.022, 0.016, 0.008, { p: [0.02, 0.13, 0.052] }, { c: '#9a5a32', t: T.RUST }, { seg: 5 });
      for (const y of [0.12, 0.27]) g.ball(0.011, 0.011, 0.011, { p: [-0.02, y, 0.052] }, { c: t >= 4 ? '#ffd36a' : '#3a3f3a', t: T.METAL }, { seg: 5 });
    } else if (look.material === 'steel') {
      g.box(0.1, 0.16, 0.095, { p: [0, 0.17, 0] }, { c: t >= 4 ? '#d8c070' : '#9aa3ab', t: T.METAL }, { bev: 0.02, top: [1.1, 1.1] });
      g.box(0.104, 0.02, 0.1, { p: [0, 0.25, 0] }, { c: t >= 2 ? acc : '#6e757c', t: T.METAL }, { bev: 0.006 });
      for (const y of [0.12, 0.21]) g.ball(0.008, 0.008, 0.008, { p: [0, y, 0.05] }, { c: '#e0e4e8', t: T.RIVET }, { seg: 5 });
    } else if (look.material === 'leather') {
      g.box(0.098, 0.14, 0.092, { p: [0, 0.16, 0] }, { c: '#6a4426', t: T.LEATHER }, { bev: 0.018 });
      for (const y of [0.11, 0.2]) g.box(0.1, 0.014, 0.096, { p: [0, y, 0] }, { c: t >= 2 ? acc : '#3a2616', t: T.LEATHER }, { bev: 0.004 });
    } else {
      g.box(0.096, 0.13, 0.09, { p: [0, 0.16, 0] }, { c: '#9a7048', t: T.PLANK }, { bev: 0.01 });
      g.box(0.1, 0.016, 0.094, { p: [0, 0.16, 0] }, { c: '#b09a70', t: T.ROPE }, { bev: 0.004 });
    }
  }
  return g;
}

export interface FPState {
  weapon: ItemStack | null; armor: ItemStack | null;
  kind: 'axe' | 'bow' | 'shooter' | 'build' | null;
  draw: number; swing: number; // swing 0..1 (1 = idle)
  cooldown: number; hasAmmo: boolean; aim: number; bobY: number; dt: number;
  /** firearms: 0..1 through a reload, -1 when not reloading */ reload?: number;
}

export class FirstPerson {
  private root: any; private key = '';
  private meshes: any[] = [];
  private w: any = null; private spin: any = null; private lever: any = null;
  private armR: any = null; private armL: any = null; private arrow: any = null;
  private spinV = 0; private spinA = 0; private kick = 0; private leverK = 0; private prevCd = 0;
  private drum = 0; private drumT = 0; private hammer = false; private idleT = 0;
  private gun = false; private sightY = AKR_IRON_Y; private flash: any = null; private flashT = 0; private kickYaw = 0; private recoil = 0;

  constructor(private scene: any, camera: any, private layer: number, private arrowTemplate: any, private keyLight?: any) {
    this.root = new BABYLON.TransformNode('fpRoot', scene);
    this.root.parent = camera;
  }

  private add(m: any) {
    m.renderingGroupId = this.layer; m.isPickable = false; this.meshes.push(m);
    this.keyLight?.includedOnlyMeshes.push(m);
    return m;
  }

  private clear() {
    if (this.keyLight) this.keyLight.includedOnlyMeshes = this.keyLight.includedOnlyMeshes.filter((m: any) => !this.meshes.includes(m));
    for (const m of this.meshes) m.dispose();
    for (const n of [this.w, this.armR, this.armL]) n?.dispose();
    this.meshes = []; this.w = this.spin = this.lever = this.armR = this.armL = this.arrow = this.flash = null;
  }

  private rebuild(s: FPState) {
    this.clear();
    const BB = BABYLON, sc = this.scene;
    if (s.kind === 'build') { // the build hammer (Dec 2026): right hand on the grip, swings when you place a piece
      const base = atlasMaterial(sc);
      this.w = new BB.TransformNode('fpBuild', sc); this.w.parent = this.root;
      const body = this.add(buildHammerGeo().toMesh('fpBuildH', sc, base)); body.parent = this.w;
      const n = new BB.TransformNode('fpArmR', sc);
      const m = this.add(armGeo(s.armor, false).toMesh('fpArmRm', sc, base)); m.parent = n; n.parent = this.w;
      this.armR = n; this.place(this.armR, [0, -0.03, 0], [0.25, -0.6, -0.75]);
      return;
    }
    if (!s.kind || !s.weapon) { // no weapon in hand (v1.122.0): two fists, the right one punches
      const base = atlasMaterial(sc);
      this.w = new BB.TransformNode('fpFists', sc); this.w.parent = this.root;
      const arm = (left: boolean) => {
        const n = new BB.TransformNode(left ? 'fpArmL' : 'fpArmR', sc);
        const m = this.add(armGeo(s.armor, left).toMesh(left ? 'fpArmLm' : 'fpArmRm', sc, base)); m.parent = n;
        n.parent = this.w;
        return n;
      };
      this.armR = arm(false); this.armL = arm(true);
      return;
    }
    const hammer = s.weapon.def === 'factory_hammer', gun = GUN_IDS.includes(s.weapon.def as WeaponId), id: WeaponId = hammer ? 'hammer' : gun ? s.weapon.def as WeaponId : s.kind === 'shooter' ? 'stone_shooter' : s.kind;
    const sights = GUN_SIGHT[id];
    this.hammer = hammer; this.gun = gun; this.sightY = sights ? sights[tierOf(s.weapon.rarity) >= 4 ? 1 : 0] : AKR_IRON_Y;
    const tier = tierOf(s.weapon.rarity);
    const mat = atlasMaterial(sc, 'w' + tier, GLOW[tier]);
    const base = atlasMaterial(sc);
    const p = buildWeapon(id, tier);
    this.w = new BB.TransformNode('fpW', sc); this.w.parent = this.root;
    const body = this.add(p.body.toMesh('fpBody', sc, mat)); body.parent = this.w;
    const pv = PIVOTS[id];
    if (p.spin && pv) { this.spin = this.add(p.spin.toMesh('fpSpin', sc, mat)); this.spin.parent = this.w; this.spin.position.set(...pv.spin); }
    if (p.lever && pv) { this.lever = this.add(p.lever.toMesh('fpLever', sc, mat)); this.lever.parent = this.w; this.lever.position.set(...pv.lever); }
    if (gun && pv) { // muzzle flash: a small glowing star, shown for a moment after each shot
      const f = new Geo();
      f.ball(0.05, 0.05, 0.16, { p: [0, 0, 0.09] }, { c: '#ffe08a', t: T.GLOW }, { seg: 6 });
      for (const r of [0, Math.PI / 3, -Math.PI / 3]) f.box(0.016, 0.2, 0.016, { p: [0, 0, 0.04], r: [0, 0, r] }, { c: '#ffb43a', t: T.GLOW });
      this.flash = this.add(f.toMesh('fpFlash', sc, mat)); this.flash.parent = this.w; this.flash.position.set(...pv.muzzle); this.flash.isVisible = false;
    }
    if (s.kind === 'bow') { // the next arrow lies in the groove (tip at the front, scaled to the weapon)
      this.arrow = this.add(this.arrowTemplate.clone('fpArrow')); this.arrow.isVisible = true; this.arrow.parent = this.w;
      this.arrow.position.set(0, 0.135, 0.5); this.arrow.scaling.setAll(0.55);
    }
    const arm = (left: boolean) => {
      const n = new BB.TransformNode(left ? 'fpArmL' : 'fpArmR', sc);
      const m = this.add(armGeo(s.armor, left).toMesh(left ? 'fpArmLm' : 'fpArmRm', sc, base)); m.parent = n;
      n.parent = this.w;
      return n;
    };
    this.armR = arm(false); this.armL = arm(true);
    if (hammer) { // two hands on the haft: right low on the grip, left up near the second wrap
      this.place(this.armR, [0, -0.02, 0], [0.35, -0.55, -0.75]);
      this.place(this.armL, [0, 0.42, 0], [-0.55, -0.45, -0.7]);
    } else if (gun) { // right hand on the pistol grip, left hand under the handguard
      this.place(this.armR, [0, -0.06, -0.035], [0.3, -0.55, -0.8]);
      this.place(this.armL, [0, 0.02, 0.31], [-0.6, -0.55, -0.6]);
    } else if (s.kind === 'axe') {
      this.place(this.armR, [0, -0.03, 0], [0.25, -0.6, -0.75]);
      this.armL.setEnabled(false);
    } else {
      this.place(this.armR, [0, -0.06, -0.03], [0.3, -0.55, -0.8]);
      this.place(this.armL, [0, -0.1, 0.27], [-0.55, -0.55, -0.65]);
    }
  }

  /** Put an arm's fist at p with its forearm pointing along dir (weapon space). */
  private place(n: any, p: [number, number, number], dir: [number, number, number]) {
    const BB = BABYLON, d = new BB.Vector3(...dir).normalize();
    n.position.set(...p);
    if (!n.rotationQuaternion) n.rotationQuaternion = BB.Quaternion.Identity();
    BB.Quaternion.FromUnitVectorsToRef(BB.Vector3.Up(), d, n.rotationQuaternion);
  }

  /** Call every frame. Returns true while something is shown. */
  update(s: FPState) {
    const key = s.kind === 'build' ? `build|${s.armor?.def ?? '-'}|${s.armor?.rarity ?? ''}` : s.kind && s.weapon ? `${s.kind}|${s.weapon.uid ?? s.weapon.def}|${s.weapon.rarity}|${s.armor?.def ?? '-'}|${s.armor?.rarity ?? ''}` : `fist|${s.armor?.def ?? '-'}`;
    if (key !== this.key) { this.key = key; this.rebuild(s); }
    if (!this.w) return false;
    const w = this.w, dt = s.dt, bob = s.bobY * 0.5;
    if (!s.kind) { // fists: guard up; a punch drives the right fist forward and back
      const t = s.swing, p = t >= 1 ? 0 : t < 0.3 ? ease(t / 0.3) : 1 - ease(Math.min(1, (t - 0.3) / 0.7));
      w.position.set(0, bob, 0); w.rotation.set(0, 0, 0); w.scaling.setAll(1);
      this.place(this.armR, [0.22 - 0.12 * p, -0.27 + 0.1 * p, 0.42 + 0.3 * p], [0.3 - 0.22 * p, -0.8 + 0.5 * p, -0.5 - 0.4 * p]);
      this.place(this.armL, [-0.23, -0.29 - 0.03 * p, 0.4 - 0.04 * p], [-0.3, -0.8, -0.5]);
      return true;
    }
    if (s.kind === 'build') { // tap: a quick knock forward and down, then back
      const t = s.swing, k = t >= 1 ? 0 : Math.sin(Math.min(1, t) * Math.PI);
      w.position.set(0.3 - 0.05 * k, -0.36 + bob - 0.04 * k, 0.5 + 0.05 * k);
      w.rotation.set(0.35 + 0.9 * k, -0.35, 0.3);
      w.scaling.setAll(0.6);
      return true;
    }
    if (s.kind === 'axe' && this.hammer) {
      // HEAVY SWING (v1.164.0): long windup lifting the hammer up and back over the shoulder, a hard smash down
      // through the centre of the view (hit ≈ 0.46 of the swing), then a slow heave back to the rest pose.
      const t = s.swing, HIT = 0.46;
      // k: 0 rest → 1 lifted (windup) ; m: 0 → 1 smash (down into the middle of the view) ; then back to rest
      const lift = t >= 1 ? 0 : t < HIT ? ease(t / HIT) : t < 0.58 ? 1 - (t - HIT) / 0.12 : 0;
      const m = t >= 1 ? 0 : t < HIT ? 0 : t < 0.58 ? Math.pow((t - HIT) / 0.12, 2) : 1 - ease((t - 0.58) / 0.42);
      const sway = t >= 1 ? Math.sin(this.idleT * 1.6) * 0.012 : 0;
      w.position.set(0.34 + 0.1 * lift - 0.24 * m, -0.46 + bob + 0.3 * lift - 0.16 * m + sway, 0.62 - 0.06 * lift + 0.14 * m);
      w.rotation.set(0.15 - 0.6 * lift + 1.25 * m, -0.45 + 0.35 * m, 0.28 + 0.22 * lift - 0.25 * m);
      w.scaling.setAll(0.56);
      this.idleT += dt;
    } else if (s.kind === 'axe') {
      // idle: haft tilted forward, head up; windup pulls it back over the shoulder, strike chops down-left
      const t = s.swing;
      const rx = t < 0.25 ? lerp(0.35, -0.55, ease(t / 0.25)) : t < 0.45 ? lerp(-0.55, 1.45, (t - 0.25) / 0.2) : lerp(1.45, 0.35, ease((t - 0.45) / 0.55));
      const strike = t > 0.25 && t < 0.7 ? Math.sin(((t - 0.25) / 0.45) * Math.PI) : 0;
      w.position.set(0.3 - 0.14 * strike, -0.33 + bob + (t < 0.25 ? 0.06 * ease(t / 0.25) : 0), 0.5);
      w.rotation.set(rx, -0.35, 0.3 + 0.4 * strike);
      w.scaling.setAll(0.6);
    } else if (this.gun) {
      // RIFLE (Dec 2026): each shot kicks the gun back + up with a little sideways jitter and flashes the muzzle;
      // aiming brings the sight to the middle of the view; a reload tilts the gun, drops the magazine and puts a new one in.
      const fired = s.cooldown > this.prevCd + 0.01;
      this.prevCd = s.cooldown;
      this.kick = Math.max(0, this.kick - dt * 14);
      this.recoil = Math.max(0, this.recoil - dt * 2.2);
      this.flashT -= dt;
      if (fired) { this.kick = 1; this.flashT = 0.06; this.kickYaw = (Math.random() - 0.5) * 0.05; this.recoil = Math.min(1, this.recoil + 0.18); } // after the fade, so a slow frame still shows it
      if (this.flash) { this.flash.isVisible = this.flashT > 0; this.flash.rotation.z = Math.random() * Math.PI; this.flash.scaling.setAll(0.8 + Math.random() * 0.5); }
      const k = ease(s.aim), r = s.reload ?? -1, rl = r < 0 ? 0 : Math.sin(Math.min(1, r) * Math.PI);
      const kb = this.kick * this.kick, sway = Math.sin(this.idleT * 1.4) * 0.006 * (1 - k);
      this.idleT += dt;
      const SC = 0.62;
      w.position.set(lerp(0.2, 0, k) + sway, lerp(-0.235, -this.sightY * SC, k) + bob * (1 - k * 0.7) - 0.02 * rl, lerp(0.47, 0.3, k) - kb * 0.04 - this.recoil * 0.015);
      w.rotation.set(lerp(0.02, 0, k) - kb * 0.06 - this.recoil * 0.05 + 0.18 * rl, lerp(-0.05, 0, k) + this.kickYaw * kb, lerp(-0.06, 0, k) - 0.32 * rl);
      w.scaling.setAll(SC);
      if (this.lever) { // magazine: out and down between 15 % and 45 % of the reload, a new one comes up 55 %–85 %
        const out = r < 0 ? 0 : r < 0.15 ? 0 : r < 0.45 ? ease((r - 0.15) / 0.3) : r < 0.55 ? 1 : 1 - ease((r - 0.55) / 0.3);
        this.lever.position.set(0, 0.032 - 0.32 * out, 0.13 - 0.04 * out);
        this.lever.rotation.x = 0.4 * out;
        this.lever.isVisible = out < 0.98;
      }
    } else {
      const k = Math.max(Math.min(1, s.draw * 2), s.aim);
      const fired = s.cooldown > this.prevCd + 0.01;
      if (fired) { this.spinV = 28; this.kick = 1; this.leverK = 0; this.drumT += Math.PI / 3; }
      this.prevCd = s.cooldown;
      this.kick = Math.max(0, this.kick - dt * 5);
      this.spinV += (0 - this.spinV) * Math.min(1, dt * 2.5);
      this.spinA += this.spinV * dt;
      if (s.kind === 'bow') {
        // drum clicks round one notch, the crank wheel whirls; the next arrow shows once it can fire again
        this.drum += (this.drumT - this.drum) * Math.min(1, dt * 10);
        this.spin.rotation.z = this.drum;
        this.lever.rotation.x = this.spinA * 0.6;
        if (this.arrow) this.arrow.isVisible = s.hasAmmo && s.cooldown === 0;
      } else {
        this.leverK = Math.max(0, this.leverK - dt * 9);
        this.spin.rotation.x = this.spinA;
        this.lever.rotation.x = -1.4 * this.leverK + 0.5 * this.kick;
      }
      const kb = ease(this.kick);
      w.position.set(lerp(0.27, 0.1, k), lerp(-0.3, -0.29, k) + bob + kb * 0.02, lerp(0.62, 0.55, k) - kb * 0.07);
      w.rotation.set(lerp(-0.32, -0.08, k) + kb * 0.18, lerp(-0.32, -0.06, k), lerp(-0.08, 0, k));
      w.scaling.setAll(0.8);
    }
    return true;
  }
  /** Test hook: current fire animation state. */
  debug() { return { spinV: this.spinV, kick: this.kick, lever: this.leverK, key: this.key }; }
  /** v1.237.0: hidden while looking through a scope */
  setHidden(h: boolean) { this.root.setEnabled(!h); }
  dispose() { this.clear(); this.root.dispose(); }
}
