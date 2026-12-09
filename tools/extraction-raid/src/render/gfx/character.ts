// CHARACTER VIEW = rig (skinned body + clothes + armour) + animator + the weapon in hand.
// Used for enemies, the lobby preview and (later) other players. 2 draw calls per character
// (body + weapon); the telegraph / hit flash uses Babylon's overlay only while it is visible.
import { buildRig, type Rig } from './rig';
import { Animator, type AnimInput, type WeaponKind } from './anim';
import { paintCharacter, buildOf, tierOf, type ClassKey, type GearLook } from './outfits';
import { weaponSolid, buildWeapon, type WeaponId, THROWER_PIVOTS } from './weapons';
import { atlasMaterial } from './atlas';
import type { ItemStack } from '../../sim/items';
import { ITEMS } from '../../sim/items';
declare const BABYLON: any;

export interface CharOptions { cls: ClassKey; seed: number; helmet?: ItemStack | null; armor?: ItemStack | null; weapon?: ItemStack | null; scale?: number; heavy?: boolean }

export function gearOf(st: ItemStack | null | undefined): GearLook | null {
  if (!st) return null;
  const m = ITEMS[st.def]?.material;
  if (m) return { material: m, tier: tierOf(st.rarity), ...(ITEMS[st.def].look ? { variant: ITEMS[st.def].look } : {}) };
  // legacy armour from old saves: closest look
  const cat = ITEMS[st.def]?.category;
  if (cat === 'helmet' || cat === 'armor') return { material: /plate|ballistic|riot|heavy/.test(st.def) ? 'steel' : 'leather', tier: tierOf(ITEMS[st.def].rarity) };
  return null;
}
export function weaponIdOf(st: ItemStack | null | undefined): WeaponId | null {
  if (!st) return null;
  const w = ITEMS[st.def]?.weapon;
  if (st.def === 'factory_hammer') return 'hammer';
  if (st.def === 'butcher_cleaver') return 'cleaver';
  if (st.def === 'akr47' || st.def === 'arx4' || st.def === 'sr98') return st.def as WeaponId;
  return w === 'axe' ? 'axe' : w === 'bow' ? 'bow' : w === 'shooter' ? 'stone_shooter' : null;
}

/** How each weapon sits in the hand (relative to the hand bone). */
const HOLD: Record<WeaponId, { hand: 'handL' | 'handR'; p: [number, number, number]; r: [number, number, number] }> = {
  axe: { hand: 'handR', p: [0, -0.085, 0.01], r: [Math.PI / 2, 0, 0] },
  bow: { hand: 'handR', p: [0, -0.085, 0.02], r: [Math.PI / 2, 0, 0] }, // Arrow Thrower: held like the Stone Thrower
  stone_shooter: { hand: 'handR', p: [0, -0.085, 0.02], r: [Math.PI / 2, 0, 0] },
  hammer: { hand: 'handR', p: [0, -0.06, 0.0], r: [Math.PI / 2, 0, 0] }, // two-handed: held low, head forward-up
  cleaver: { hand: 'handR', p: [0, -0.08, 0.0], r: [Math.PI / 2, 0, 0] },
  akr47: { hand: 'handR', p: [0, -0.08, 0.02], r: [Math.PI / 2, 0, 0] }, // held like the throwers (pistol grip in the right hand)
  arx4: { hand: 'handR', p: [0, -0.08, 0.03], r: [Math.PI / 2, 0, 0] },
  sr98: { hand: 'handR', p: [0, -0.08, 0.0], r: [Math.PI / 2, 0, 0] },
};

export class CharacterView {
  rig: Rig; anim: Animator; scale: number;
  weaponKind: WeaponKind = 'none';
  weaponDef: string | null = null;
  private weaponMesh: any = null;
  private flashT = 0;
  constructor(private scene: any, public opt: CharOptions, private keyLight?: any) {
    const look = { cls: opt.cls, seed: opt.seed, helmet: gearOf(opt.helmet), armor: gearOf(opt.armor) };
    this.rig = buildRig(scene, `ch${Math.floor(Math.random() * 1e9)}`, buildOf(opt.cls), (g, at) => paintCharacter(g, at, look));
    this.scale = opt.scale ?? 1;
    this.rig.root.scaling.setAll(this.scale);
    this.anim = new Animator(this.rig, this.scale);
    this.setWeapon(opt.weapon ?? null);
    keyLight?.includedOnlyMeshes.push(this.rig.mesh);
  }

  setWeapon(st: ItemStack | null) {
    if (this.weaponMesh) { this.keyLight && (this.keyLight.includedOnlyMeshes = this.keyLight.includedOnlyMeshes.filter((m: any) => m !== this.weaponMesh)); this.weaponMesh.dispose(); this.weaponMesh = null; }
    const id = weaponIdOf(st);
    this.weaponDef = st?.def ?? null;
    this.weaponKind = !id ? 'none' : id === 'hammer' || id === 'cleaver' ? 'heavy' : id === 'axe' ? (this.opt.heavy ? 'heavy' : 'axe') : 'shooter'; // both ranged weapons: two-handed, shoulder-aimed
    if (!id || !st) return;
    const tier = tierOf(st.rarity);
    const m = weaponSolid(id, tier).toMesh('wpn', this.scene, atlasMaterial(this.scene, 'w' + tier, ['#ffffff', '#7dff8a', '#6cb4ff', '#c78cff', '#ffcf5a'][tier]));
    const h = HOLD[id];
    m.parent = this.rig.nodes[h.hand];
    m.position.set(...h.p); m.rotation.set(...h.r);
    if (this.weaponKind === 'heavy') m.scaling.setAll(id === 'hammer' ? 1.08 : id === 'cleaver' ? 1.3 : 1.55);
    this.weaponMesh = m;
    this.keyLight?.includedOnlyMeshes.push(m);
  }

  /** Hit: flash white + recoil. */
  hit(power = 1) { this.flashT = 0.12; this.anim.hit(power); }

  /** Per frame. `tint` = telegraph colour (r,g,b,alpha) or null. */
  update(dt: number, s: AnimInput, tint: [number, number, number, number] | null = null) {
    this.anim.update(dt, s);
    const mesh = this.rig.mesh;
    this.flashT = Math.max(0, this.flashT - dt);
    const t = this.flashT > 0 ? [1, 1, 1, 0.7] : tint;
    if (t && t[3] > 0.02) {
      mesh.renderOverlay = true; mesh.overlayColor.set(t[0], t[1], t[2]); mesh.overlayAlpha = t[3];
    } else if (mesh.renderOverlay) mesh.renderOverlay = false;
  }
  setEnabled(on: boolean) { this.rig.root.setEnabled(on); }
  dispose() { this.weaponMesh?.dispose(); this.rig.dispose(); }
}

/** First-person / lobby helper: the Stone Thrower with its moving parts as separate meshes. */
export function throwerWithParts(scene: any, tier: number) {
  const p = buildWeapon('stone_shooter', tier), mat = atlasMaterial(scene, 'w' + tier, ['#ffffff', '#7dff8a', '#6cb4ff', '#c78cff', '#ffcf5a'][tier]);
  const BB = BABYLON;
  const root = new BB.TransformNode('thrower', scene);
  const body = p.body.toMesh('thrBody', scene, mat); body.parent = root;
  const spin = p.spin!.toMesh('thrSpin', scene, mat); spin.parent = root; spin.position.set(...THROWER_PIVOTS.spin);
  const lever = p.lever!.toMesh('thrLever', scene, mat); lever.parent = root; lever.position.set(...THROWER_PIVOTS.lever);
  return { root, body, spin, lever, meshes: [body, spin, lever] };
}
