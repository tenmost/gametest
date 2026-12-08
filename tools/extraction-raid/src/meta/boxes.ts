// Storage boxes (v1.193.0, Dainis): a box takes ONE stash slot and holds 10 slots of one kind of item.
// Boxes stay in the stash (like reward crates): they are never packed, equipped or taken into a raid.
import { ITEMS, type ItemCategory, type ItemStack } from '../sim/items';
import { isCrate } from './crates';

export const BOXES: Record<string, { cats: ItemCategory[]; slots: number; holds: string }> = {
  box_armor: { cats: ['armor', 'helmet'], slots: 10, holds: 'body armour and helmets' },
  box_weapon: { cats: ['weapon'], slots: 10, holds: 'weapons' },
  box_ammo: { cats: ['ammo', 'throwable'], slots: 10, holds: 'arrows, stones and bolas' },
  box_med: { cats: ['medical'], slots: 10, holds: 'bandages' },
  box_scrap: { cats: ['material'], slots: 10, holds: 'scrap parts' },
};
export const isBox = (def: string) => !!BOXES[def];
/** Can an item of type `def` go into a box of type `boxDef`? */
export function boxAccepts(boxDef: string, def: string) {
  const b = BOXES[boxDef], d = ITEMS[def];
  return !!b && !!d && !d.fixed && !d.legacy && !isCrate(def) && !isBox(def) && b.cats.includes(d.category);
}
/** The box's slots (made on first use; old / fresh stacks have none yet). */
export function boxSlots(st: ItemStack): (ItemStack | null)[] {
  const n = BOXES[st.def]?.slots ?? 0;
  if (!st.box) st.box = Array(n).fill(null);
  while (st.box.length < n) st.box.push(null);
  return st.box;
}
export const boxUsed = (st: ItemStack) => (st.box ?? []).filter(Boolean).length;
export const boxEmpty = (st: ItemStack) => boxUsed(st) === 0;

/**
 * Put `st` into the boxes of a stash (merging stacks first, then free slots). `only` = one box's stash index.
 * Moves what fits; returns the amount moved (a unique item moves whole or not at all). `st.qty` is not changed.
 */
export function putInBoxes(stash: (ItemStack | null)[], st: ItemStack, only?: number): number {
  const d = ITEMS[st.def];
  let left = st.qty;
  const boxes = stash.map((b, i) => ({ b, i })).filter(({ b, i }) => b && boxAccepts(b.def, st.def) && (only === undefined || i === only)).map(({ b }) => boxSlots(b!));
  if (!st.uid && d.maxStack > 1) for (const slots of boxes) for (const s of slots) if (left && s && s.def === st.def && !s.uid && s.qty < d.maxStack) { const k = Math.min(left, d.maxStack - s.qty); s.qty += k; left -= k; }
  for (const slots of boxes) for (let i = 0; i < slots.length && left > 0; i++) if (!slots[i]) {
    const k = st.uid ? st.qty : Math.min(left, d.maxStack);
    slots[i] = { ...JSON.parse(JSON.stringify(st)), qty: k };
    left -= k;
  }
  return st.qty - left;
}
/** Every stack inside the stash's boxes (for counting). */
export const boxContents = (stash: (ItemStack | null)[]) => stash.flatMap((b) => (b && isBox(b.def) ? (b.box ?? []) : []));
