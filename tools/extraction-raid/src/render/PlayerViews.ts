// Online: the OTHER players as full characters (outfit + the armour / helmet / weapon they really carry),
// a name tag over the head, smoothed movement and the same procedural animator the enemies use.
import { AXE, meleeSpec } from '../sim/config';
import { WEAPON_SLOTS } from '../sim/inventory';
import type { World } from '../sim/World';
import { CharacterView } from './gfx/character';
import { bolasWrap } from './gfx/bolas';

declare const BABYLON: any;

interface View { ch: CharacterView; tag: any; gear: string; x: number; y: number; z: number; yaw: number; wrap?: any }

export class PlayerViews {
  private views = new Map<number, View>();

  /** Spectator (v1.203.0): the player whose eyes the camera uses — their body isn't drawn. */
  hideId: number | null = null;
  constructor(private scene: any, private world: World, private localId: number, private nameOf: (id: number) => string, private keyLight?: any) {}

  private gearKey(id: number) {
    const p = this.world.players.get(id)!, e = p.inv.equip, w = e[WEAPON_SLOTS[p.active]];
    return `${e.helmet?.uid ?? e.helmet?.def ?? '-'}|${e.armor?.uid ?? e.armor?.def ?? '-'}|${w?.uid ?? w?.def ?? '-'}`;
  }

  private build(id: number, old?: View): View {
    const BB = BABYLON, p = this.world.players.get(id)!, e = p.inv.equip;
    old?.ch.dispose();
    const ch = new CharacterView(this.scene, { cls: 'player', seed: id * 13 + 5, helmet: e.helmet, armor: e.armor, weapon: e[WEAPON_SLOTS[p.active]] }, this.keyLight);
    let tag = old?.tag;
    if (!tag) {
      const name = this.nameOf(id);
      const tex = new BB.DynamicTexture(`ptag${id}`, { width: 256, height: 48 }, this.scene, false);
      const ctx = tex.getContext();
      ctx.fillStyle = '#15201a'; ctx.fillRect(0, 0, 256, 48);
      ctx.fillStyle = '#9fe870'; ctx.fillRect(0, 44, 256, 4);
      ctx.font = 'bold 26px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = '#e8f5dc'; ctx.fillText(name.slice(0, 18), 128, 23);
      tex.update();
      const mat = new BB.StandardMaterial(`ptagm${id}`, this.scene);
      mat.emissiveTexture = tex; mat.diffuseColor = BB.Color3.Black(); mat.specularColor = BB.Color3.Black(); mat.disableLighting = true; mat.backFaceCulling = false; mat.fogEnabled = false;
      tag = BB.MeshBuilder.CreatePlane(`ptag${id}`, { width: 1.3, height: 0.25 }, this.scene);
      tag.material = mat; tag.billboardMode = BB.Mesh.BILLBOARDMODE_ALL; tag.isPickable = false;
    }
    old?.wrap?.dispose();
    return { ch, tag, gear: this.gearKey(id), x: old?.x ?? p.pos.x, y: old?.y ?? p.pos.y, z: old?.z ?? p.pos.z, yaw: old?.yaw ?? p.yaw };
  }

  sync(dt: number, seen: (p: { x: number; y: number; z: number }) => boolean) {
    for (const p of this.world.players.values()) {
      if (p.id === this.localId) continue;
      if (p.id === this.hideId) { this.views.get(p.id)?.ch.setEnabled(false); continue; } // spectating through their eyes
      let v = this.views.get(p.id);
      if (!v) { v = this.build(p.id); this.views.set(p.id, v); }
      else if (v.gear !== this.gearKey(p.id)) { v = this.build(p.id, v); this.views.set(p.id, v); }
      // Gone from the raid (extracted / left): not drawn. Dead: lies where he fell.
      const gone = p.status === 'extracted' || p.status === 'mia' || p.status === 'dungeon';
      const k = Math.min(1, dt * 12);
      v.x += (p.pos.x - v.x) * k; v.y += (p.pos.y - v.y) * k; v.z += (p.pos.z - v.z) * k;
      const show = !gone && seen({ x: v.x, y: v.y + 1, z: v.z });
      v.ch.setEnabled(show); v.tag.setEnabled(false); // v1.200.0 (Dainis): no names over heads — your party shows on the minimap
      const tangled = show && p.status === 'alive' && p.tangled;
      if (tangled && !v.wrap) { v.wrap = bolasWrap(this.scene, `pwrap${p.id}`); v.wrap.parent = v.ch.rig.root; }
      v.wrap?.setEnabled(tangled);
      if (!show) continue;
      const root = v.ch.rig.root;
      root.position.set(v.x, v.y, v.z);
      root.rotation.y = p.yaw;
      v.tag.position.set(v.x, v.y + (p.crouch ? 1.6 : 2.15), v.z);
      const ms = meleeSpec(v.ch.weaponDef), hm = ms !== AXE; // the hammer's windup fills its own (longer) windup
      const swing = p.swingT >= 0 ? { kind: 'melee' as const, phase: (p.swingT < ms.hitTime ? 'windup' : 'active') as 'windup' | 'active', k: Math.min(1, p.swingT / (hm && p.swingT < ms.hitTime ? ms.hitTime : ms.swingTime)) } : null;
      v.ch.update(dt, {
        vx: p.vel.x, vz: p.vel.z, yaw: p.yaw, aimYaw: p.yaw, aimPitch: p.pitch * 0.6, weapon: v.ch.weaponKind,
        attack: swing, draw: p.draw, crouch: p.crouch, dead: p.status === 'dead',
      });
    }
    for (const [id, v] of this.views) if (!this.world.players.has(id)) { v.ch.dispose(); v.tag.dispose(); v.wrap?.dispose(); this.views.delete(id); }
  }

  flash(id: number) { const v = this.views.get(id); if (v) { v.ch.hit(1); return true; } return false; }
}
