// FIRST-PERSON VIEW: the weapon you really hold (its rarity look) + your arms (sleeves, gloves and the
// bracers of the armour you wear). Rebuilt only when the weapon or armour changes. Everything is parented
// to the camera and drawn in the viewmodel rendering group (never clips into walls).
//  • Axe: right hand on the haft, windup → strike → recover from the sim's swing timer.
//  • Bow: left hand on the grip, right hand pulls the string back with the draw, arrow on the string.
//  • Stone Thrower: both hands (rear grip + front peg); drawing cranks the lever back and turns the gear
//    wheels; firing snaps the lever, whirls the wheels and kicks the body back.
import { Geo } from './geo';
import { T, atlasMaterial } from './atlas';
import { buildWeapon, THROWER_PIVOTS, type WeaponId } from './weapons';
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
    if (look.material === 'steel') {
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
  kind: 'axe' | 'bow' | 'shooter' | null;
  draw: number; swing: number; // swing 0..1 (1 = idle)
  cooldown: number; hasAmmo: boolean; aim: number; bobY: number; dt: number;
}

export class FirstPerson {
  private root: any; private key = '';
  private meshes: any[] = [];
  private w: any = null; private spin: any = null; private lever: any = null; private string: any = null;
  private armR: any = null; private armL: any = null; private arrow: any = null; private str: any = null;
  private spinV = 0; private spinA = 0; private kick = 0; private leverK = 0; private prevCd = 0;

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
    this.meshes = []; this.w = this.spin = this.lever = this.string = this.armR = this.armL = this.arrow = this.str = null;
  }

  private rebuild(s: FPState) {
    this.clear();
    const BB = BABYLON, sc = this.scene;
    if (!s.kind || !s.weapon) return;
    const id: WeaponId = s.kind === 'shooter' ? 'stone_shooter' : s.kind;
    const tier = tierOf(s.weapon.rarity);
    const mat = atlasMaterial(sc, 'w' + tier, GLOW[tier]);
    const base = atlasMaterial(sc);
    const p = buildWeapon(id, tier);
    this.w = new BB.TransformNode('fpW', sc); this.w.parent = this.root;
    const body = this.add(p.body.toMesh('fpBody', sc, mat)); body.parent = this.w;
    if (p.spin) { this.spin = this.add(p.spin.toMesh('fpSpin', sc, mat)); this.spin.parent = this.w; this.spin.position.set(...THROWER_PIVOTS.spin); }
    if (p.lever) { this.lever = this.add(p.lever.toMesh('fpLever', sc, mat)); this.lever.parent = this.w; this.lever.position.set(...THROWER_PIVOTS.lever); }
    if (p.string) {
      this.str = p.string;
      this.string = this.add(BB.MeshBuilder.CreateLines('fpString', { points: this.stringPts(0), updatable: true }, sc));
      this.string.color = new BB.Color3(0.92, 0.9, 0.82); this.string.parent = this.w;
      this.arrow = this.add(this.arrowTemplate.clone('fpArrow')); this.arrow.isVisible = true; this.arrow.parent = this.w;
      this.arrow.position.x = 0.014;
    }
    const arm = (left: boolean) => {
      const n = new BB.TransformNode(left ? 'fpArmL' : 'fpArmR', sc);
      const m = this.add(armGeo(s.armor, left).toMesh(left ? 'fpArmLm' : 'fpArmRm', sc, base)); m.parent = n;
      n.parent = this.w;
      return n;
    };
    this.armR = arm(false); this.armL = arm(true);
    if (s.kind === 'axe') {
      this.place(this.armR, [0, -0.03, 0], [0.25, -0.6, -0.75]);
      this.armL.setEnabled(false);
    } else if (s.kind === 'bow') {
      this.place(this.armL, [0, -0.01, -0.015], [-0.45, -0.35, -0.85]);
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

  private stringPts(pull: number) {
    const BB = BABYLON, s = this.str!;
    return [new BB.Vector3(...s.top), new BB.Vector3(s.nock[0], s.nock[1], s.nock[2] - pull), new BB.Vector3(...s.bottom)];
  }

  /** Call every frame. Returns true while something is shown. */
  update(s: FPState) {
    const key = s.kind && s.weapon ? `${s.kind}|${s.weapon.uid ?? s.weapon.def}|${s.weapon.rarity}|${s.armor?.def ?? '-'}|${s.armor?.rarity ?? ''}` : '';
    if (key !== this.key) { this.key = key; this.rebuild(s); }
    if (!this.w) return false;
    const w = this.w, dt = s.dt, bob = s.bobY * 0.5;
    if (s.kind === 'axe') {
      // idle: haft tilted forward, head up; windup pulls it back over the shoulder, strike chops down-left
      const t = s.swing;
      const rx = t < 0.25 ? lerp(0.35, -0.55, ease(t / 0.25)) : t < 0.45 ? lerp(-0.55, 1.45, (t - 0.25) / 0.2) : lerp(1.45, 0.35, ease((t - 0.45) / 0.55));
      const strike = t > 0.25 && t < 0.7 ? Math.sin(((t - 0.25) / 0.45) * Math.PI) : 0;
      w.position.set(0.3 - 0.14 * strike, -0.33 + bob + (t < 0.25 ? 0.06 * ease(t / 0.25) : 0), 0.5);
      w.rotation.set(rx, -0.35, 0.3 + 0.4 * strike);
      w.scaling.setAll(0.6);
    } else if (s.kind === 'bow') {
      const k = Math.max(Math.min(1, s.draw * 2), s.aim);
      w.position.set(lerp(0.24, 0.03, k), lerp(-0.16, -0.1, k) + bob, lerp(0.72, 0.6, k));
      w.rotation.set(0, lerp(0.15, 0.04, k), lerp(-0.4, -0.08, k));
      w.scaling.setAll(0.7);
      const pull = ease(s.draw) * 0.5;
      BABYLON.MeshBuilder.CreateLines('fpString', { points: this.stringPts(pull), instance: this.string });
      this.arrow.isVisible = s.hasAmmo && s.cooldown === 0;
      this.arrow.position.z = this.str.nock[2] - pull + 0.8;
      this.place(this.armR, [0.02, -0.01, this.str.nock[2] - pull - 0.03], [0.55, -0.15, -0.82]);
    } else {
      const k = Math.max(Math.min(1, s.draw * 2), s.aim);
      if (s.cooldown > this.prevCd + 0.01) { this.spinV = 28; this.kick = 1; this.leverK = 0; } // fired
      this.prevCd = s.cooldown;
      this.kick = Math.max(0, this.kick - dt * 5);
      this.leverK = s.draw > 0 ? lerp(this.leverK, ease(s.draw), Math.min(1, dt * 12)) : Math.max(0, this.leverK - dt * 9);
      this.spinV += ((s.draw > 0 ? 3 + 5 * s.draw : 0) - this.spinV) * Math.min(1, dt * 2.5);
      this.spinA += this.spinV * dt;
      this.spin.rotation.x = this.spinA;
      this.lever.rotation.x = -1.4 * this.leverK + 0.5 * this.kick;
      const kb = ease(this.kick);
      w.position.set(lerp(0.27, 0.1, k), lerp(-0.3, -0.29, k) + bob + kb * 0.02, lerp(0.62, 0.55, k) - kb * 0.07);
      w.rotation.set(lerp(-0.32, -0.08, k) + kb * 0.18, lerp(-0.32, -0.06, k), lerp(-0.08, 0, k));
      w.scaling.setAll(0.8);
    }
    return true;
  }
  /** Test hook: current fire animation state. */
  debug() { return { spinV: this.spinV, kick: this.kick, lever: this.leverK, key: this.key }; }
  dispose() { this.clear(); this.root.dispose(); }
}
