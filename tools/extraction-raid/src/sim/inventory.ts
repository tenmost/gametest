// Player inventory model: backpack (10–20 slots, grows with story tasks) + equipment slots. Pure functions so the
// same rules can run on a future authoritative server (client sends InvAction, server validates).
import { EquipSlot, ITEMS, ItemStack, newStack } from './items';

export const BACKPACK_COLS = 5;
export const BACKPACK_ROWS = 4;
export const BACKPACK_SIZE = BACKPACK_COLS * BACKPACK_ROWS;
export const EQUIP_SLOTS: EquipSlot[] = ['primary', 'secondary', 'melee', 'helmet', 'armor', 'backpack'];
/** Weapon selection index (hotbar 1-3) → equipment slot. */
export const WEAPON_SLOTS: EquipSlot[] = ['primary', 'secondary', 'melee'];
export const QUICK_SLOTS = 4; // hotbar 4-7

export type SlotRef = { kind: 'bp'; i: number } | { kind: 'eq'; slot: EquipSlot };

export interface Inventory {
  backpack: (ItemStack | null)[];
  equip: Record<EquipSlot, ItemStack | null>;
  /** Hotbar consumable assignments by item type (quantity = total in backpack). */
  quick: (string | null)[];
  /** Permanent unlocks the player brings into a raid (v1.175.0: 'ice_pick'). Read-only in the raid, never saved back. */
  perma?: string[];
  /** v1.196.0: courier items to place in this raid for this player (from the active Courier task). Never saved back. */
  quests?: { def: string; n: number; where: string[]; spread?: boolean }[];
}

/** Client → server inventory requests. */
export type InvAction =
  | { type: 'move'; from: SlotRef; to: SlotRef }
  | { type: 'equip'; from: SlotRef }
  | { type: 'unequip'; from: SlotRef }
  | { type: 'use'; from: SlotRef }
  | { type: 'drop'; from: SlotRef }
  | { type: 'quickHeal' }
  | { type: 'assignQuick'; index: number; def: string | null }
  | { type: 'useQuick'; index: number }
  /** v1.210.0 base storage: put a backpack stack into a box / take slot i out of it */
  | { type: 'boxPut'; box: number; from: SlotRef }
  | { type: 'boxTake'; box: number; i: number }
  /** v1.213.0 workbench: repair worn gear / make arrows, stones, bolas, repair kits */
  | { type: 'benchRepair'; bench: number; from: SlotRef }
  | { type: 'benchMake'; bench: number; recipe: string }
  | { type: 'benchTool'; bench: number; tool: string };

/** v1.220.0: backpack slots come from the bag you wear (starter bag 6, hiking 12, military 20; no bag = 4). */
export const NO_BAG = 4;
export const bagOf = (def: string | null | undefined) => (def ? ITEMS[def]?.bag ?? NO_BAG : NO_BAG);
export const bagSize = (inv: Inventory) => bagOf(inv.equip.backpack?.def);
/** Re-pack the backpack into `n` slots (items keep their order). Returns null when they don't fit. */
export function repack(list: (ItemStack | null)[], n: number): (ItemStack | null)[] | null {
  const items = list.filter(Boolean) as ItemStack[];
  if (items.length > n) return null;
  return [...items, ...Array(n - items.length).fill(null)];
}
/** `size` = open backpack slots (10–20, grows with story tasks); BACKPACK_SIZE is the most a backpack can have. */
export const newInventory = (size = BACKPACK_SIZE): Inventory => ({
  backpack: Array(size).fill(null),
  equip: { primary: null, secondary: null, melee: null, helmet: null, armor: null, backpack: null },
  quick: Array(QUICK_SLOTS).fill(null),
});

export const refKey = (r: SlotRef) => (r.kind === 'bp' ? `bp:${r.i}` : `eq:${r.slot}`);
export function parseRef(k: string): SlotRef | null {
  const [a, b] = k.split(':');
  if (a === 'bp') { const i = +b; return i >= 0 && i < BACKPACK_SIZE ? { kind: 'bp', i } : null; }
  if (a === 'eq' && (EQUIP_SLOTS as string[]).includes(b)) return { kind: 'eq', slot: b as EquipSlot };
  return null;
}

export function validRef(r: SlotRef, inv?: Inventory) {
  return r.kind === 'bp' ? Number.isInteger(r.i) && r.i >= 0 && r.i < (inv ? inv.backpack.length : BACKPACK_SIZE) : EQUIP_SLOTS.includes(r.slot);
}
export function get(inv: Inventory, r: SlotRef): ItemStack | null {
  return r.kind === 'bp' ? inv.backpack[r.i] ?? null : inv.equip[r.slot];
}
function set(inv: Inventory, r: SlotRef, s: ItemStack | null) {
  if (r.kind === 'bp') inv.backpack[r.i] = s; else inv.equip[r.slot] = s;
}
/** Can this item type sit in this slot? Backpack accepts anything. */
export function accepts(r: SlotRef, def: string) {
  return r.kind === 'bp' || !!ITEMS[def].equip?.includes(r.slot);
}

export function count(inv: Inventory, def: string) {
  return inv.backpack.reduce((a, s) => a + (s && s.def === def ? s.qty : 0), 0);
}
export const firstEmpty = (inv: Inventory) => inv.backpack.findIndex((s) => !s);

/** Units of this item that would fit right now (weapon slots included for weapons). */
export function roomFor(inv: Inventory, def: string): number {
  const d = ITEMS[def];
  let room = 0;
  for (const s of inv.backpack) room += !s ? d.maxStack : s.def === def ? d.maxStack - s.qty : 0;
  if (d.equip) for (const slot of d.equip) if (!inv.equip[slot]) room += d.maxStack;
  return room;
}

/** Adds up to qty; returns how many were actually added (never more than fits). */
export function add(inv: Inventory, def: string, qty: number, dur?: number): number {
  const d = ITEMS[def];
  let left = qty;
  const fresh = (n: number): ItemStack => { const s = newStack(def, n); if (dur !== undefined && s.dur !== undefined) s.dur = dur; return s; };
  // Weapons go to an empty weapon slot first.
  if (d.weapon && d.equip) for (const slot of d.equip) {
    if (left > 0 && !inv.equip[slot]) { inv.equip[slot] = fresh(1); left--; }
  }
  for (const s of inv.backpack) {
    if (!left) break;
    if (s && s.def === def && s.qty < d.maxStack) { const k = Math.min(left, d.maxStack - s.qty); s.qty += k; left -= k; }
  }
  while (left > 0) {
    const i = firstEmpty(inv);
    if (i < 0) break;
    const k = Math.min(left, d.maxStack);
    inv.backpack[i] = fresh(k); left -= k;
  }
  return qty - left;
}

/**
 * Add an exact item instance (equipment keeps uid / stats / durability). Equipment fills a matching empty
 * equipment slot first (weapons and armour), otherwise a free backpack slot. Stackable items merge.
 * Returns the quantity taken (0 = no room).
 */
export function addStack(inv: Inventory, st: ItemStack): number {
  const d = ITEMS[st.def];
  if (!st.uid || d.maxStack > 1) return add(inv, st.def, st.qty, st.dur);
  for (const slot of d.equip ?? []) if (!inv.equip[slot]) { inv.equip[slot] = st; return 1; }
  const i = firstEmpty(inv);
  if (i < 0) return 0;
  inv.backpack[i] = st;
  return 1;
}

/** Removes qty from backpack stacks (latest first). All-or-nothing. */
export function remove(inv: Inventory, def: string, qty: number): boolean {
  if (count(inv, def) < qty) return false;
  for (let i = inv.backpack.length - 1; i >= 0 && qty > 0; i--) {
    const s = inv.backpack[i];
    if (!s || s.def !== def) continue;
    const k = Math.min(qty, s.qty); s.qty -= k; qty -= k;
    if (!s.qty) inv.backpack[i] = null;
  }
  return true;
}

/** Move/merge/swap between two slots. Returns false if not allowed. */
export function move(inv: Inventory, from: SlotRef, to: SlotRef): boolean {
  if (!validRef(from, inv) || !validRef(to, inv) || refKey(from) === refKey(to)) return false;
  const a = get(inv, from), b = get(inv, to);
  if (!a || !accepts(to, a.def) || ITEMS[a.def].fixed || (b && ITEMS[b.def].fixed)) return false;
  if (b && b.def === a.def && ITEMS[a.def].maxStack > 1) {
    const k = Math.min(a.qty, ITEMS[a.def].maxStack - b.qty);
    if (k <= 0) return false;
    b.qty += k; a.qty -= k;
    if (!a.qty) set(inv, from, null);
    return true;
  }
  if (b && !accepts(from, b.def)) return false; // swap must fit both ways
  set(inv, to, a); set(inv, from, b);
  return true;
}

/** Take a whole stack out (for dropping). */
export function take(inv: Inventory, r: SlotRef): ItemStack | null {
  if (!validRef(r, inv)) return null;
  const s = get(inv, r);
  if (s && ITEMS[s.def].fixed) return null;
  if (s) set(inv, r, null);
  return s;
}

export function totalUnits(inv: Inventory) {
  return inv.backpack.reduce((a, s) => a + (s ? s.qty : 0), 0) + Object.values(inv.equip).filter((s) => s && !ITEMS[s.def].fixed).length;
}
