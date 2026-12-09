// LOCKED PLACES (v1.219.0, Dainis): three enemy places you break into, one after the other, each with a better tool.
//   petrol  = the petrol station shop: planks + scrap nailed over the door. Any build hammer breaks it.
//   depot1  = Warehouse 1 (far south-west): a heavy chained gate. Needs the CROWBAR.
//   garage  = the repair garage yard: welded metal gates (north + west). Needs the METAL CUTTER.
// The hammer is HELD on the barrier (like building). Once open it stays open for that player (profile unlock
// 'open:<place>'), and in co-op for the whole party. Behind each one: a mini-boss + the next building material.
// Pure data (no Babylon): collision boxes + what to draw. render/locks draws them.
import { v3 } from './math';
import type { Box } from './mapData';

export type LockPlace = 'petrol' | 'depot1' | 'garage';
export type ToolId = 'crowbar' | 'metal_cutter';
export interface Lock {
  id: number; place: LockPlace; look: 'planks' | 'gate' | 'metal';
  /** runs along x (a z-plane) or along z (an x-plane) */
  axis: 'x' | 'z'; a: number; b: number; at: number; h: number; t: number;
  /** which side is OUTSIDE the place: +1 = towards +z / +x, -1 = towards -z / -x */
  out: 1 | -1;
  box: Box;
}
export const LOCK_PLACES: Record<LockPlace, { name: string; tool: ToolId | null; time: number }> = {
  petrol: { name: 'Petrol Station', tool: null, time: 5 },
  depot1: { name: 'Warehouse 1', tool: 'crowbar', time: 7 },
  garage: { name: 'Repair Garage', tool: 'metal_cutter', time: 8 },
};
export const TOOL_NAME: Record<ToolId, string> = { crowbar: 'crowbar', metal_cutter: 'metal cutter' };
/** Profile unlock key for an opened place. */
export const openKey = (p: LockPlace) => `open:${p}`;
/** Profile unlock key for a learnt recipe (story reward). */
export const recipeKey = (t: ToolId) => `recipe:${t}`;
/** Building with this material needs this tool (v1.219.0): wood = any hammer. */
export const MAT_TOOL: Record<string, ToolId | null> = { wood: null, brick: 'crowbar', metal: 'metal_cutter' };

/** The barriers, from the places' own layouts (door / gate gaps). */
export function buildLocks(o: { shopDoor: [number, number]; shopZ: number; depotGate: [number, number]; depotX: number; garageNorth: [number, number]; garageZ: number; garageWest: [number, number]; garageX: number }): Lock[] {
  const L: Lock[] = [];
  const add = (place: LockPlace, look: Lock['look'], axis: 'x' | 'z', a: number, b: number, at: number, h: number, t: number, out: 1 | -1) => {
    const box: Box = axis === 'x'
      ? { min: v3(a, 0, at - t / 2), max: v3(b, h, at + t / 2), kind: 'prop' }
      : { min: v3(at - t / 2, 0, a), max: v3(at + t / 2, h, b), kind: 'prop' };
    L.push({ id: L.length + 1, place, look, axis, a, b, at, h, t, out, box });
  };
  add('petrol', 'planks', 'x', o.shopDoor[0] - 0.05, o.shopDoor[1] + 0.05, o.shopZ, 2.4, 0.5, -1);
  add('depot1', 'gate', 'z', o.depotGate[0], o.depotGate[1], o.depotX, 2.5, 0.36, 1);
  add('garage', 'metal', 'x', o.garageNorth[0], o.garageNorth[1], o.garageZ, 2.5, 0.3, 1);
  add('garage', 'metal', 'z', o.garageWest[0], o.garageWest[1], o.garageX, 2.5, 0.3, -1);
  return L;
}
export const lockCentre = (l: Lock) => (l.axis === 'x' ? v3((l.a + l.b) / 2, l.h / 2, l.at) : v3(l.at, l.h / 2, (l.a + l.b) / 2));
/** Where the material piles lie behind each lock (picked on free floor; tests/locks.test.ts checks them). */
export const LOCK_MATS: Record<LockPlace, [number, number][]> = {
  petrol: [[58.6, 32.5], [62.0, 36.4]],
  depot1: [[-61.2, -33.6], [-61.2, -26.6], [-69.3, -31.2]],
  garage: [[58.0, -31.6], [68.6, -31.0]],
};
/** Where each place's boss stands (EnemySystem.spawnLocked). */
export const LOCK_BOSS: Record<'petrol' | 'depot1', { x: number; z: number; tag: string; name: string; tool: ToolId; guards: [number, number][] }> = {
  petrol: { x: 53.6, z: 36.0, tag: 'scrapking', name: 'The Scrap King', tool: 'crowbar', guards: [] },
  depot1: { x: -60.4, z: -30.0, tag: 'mason', name: 'The Mason', tool: 'metal_cutter', guards: [] },
};

/** v1.219.0 PERMANENT TOOLS (Dainis): made at a workbench from a recipe the story teaches; never lost, not even on
 *  death; they wear down with use and are repaired at a workbench. */
export const TOOLS: Record<ToolId, { name: string; dur: number; recipe: [string, number][]; repair: [string, number][]; desc: string }> = {
  crowbar: { name: 'Crowbar', dur: 60, recipe: [['planks', 10], ['scrap', 4]], repair: [['scrap', 2]],
    desc: 'Pries open the heavy gate of Warehouse 1 and lets you build with bricks.' },
  metal_cutter: { name: 'Metal Cutter', dur: 60, recipe: [['bricks', 12], ['scrap', 6]], repair: [['scrap', 3]],
    desc: 'Cuts through the welded garage gates and lets you build with metal sheets.' },
};
/** Wear per use: one piece built / repaired with that material, or breaking a lock. */
export const TOOL_WEAR = { build: 1, lock: 8 };
