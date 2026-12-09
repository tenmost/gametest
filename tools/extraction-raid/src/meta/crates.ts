// Reward crates (v1.158.0): what each crate can hold. Every item is a normal rolled item (random stats for its
// rarity), marked `crate` so it never counts for "find it in a raid" task objectives. Balance here.
import type { ItemStack, Rarity } from '../sim/items';
import { rollItem, rollRarity } from '../sim/itemGen';

type Roll = { types: string[]; rarity: Partial<Record<Rarity, number>> };
const GEAR = ['axe', 'akr47', 'arx4', 'wood_armor', 'leather_armor', 'steel_armor', 'wood_helmet', 'leather_helmet', 'steel_helmet'];
const WEAPONS = ['akr47', 'arx4', 'sr98']; // v1.240.0: rifles
const ARMOR = ['wood_armor', 'leather_armor', 'steel_armor'];
const HELMETS = ['wood_helmet', 'leather_helmet', 'steel_helmet'];
const GOOD: Partial<Record<Rarity, number>> = { uncommon: 40, rare: 45, epic: 15 };

/** Crate id → one entry per item inside. */
export const CRATES: Record<string, Roll[]> = {
  crate_common: [{ types: GEAR, rarity: { common: 55, uncommon: 35, rare: 10 } }, { types: GEAR, rarity: { common: 55, uncommon: 35, rare: 10 } }],
  crate_rare: [{ types: GEAR, rarity: { rare: 70, epic: 30 } }, { types: GEAR, rarity: { rare: 70, epic: 30 } }],
  // Legendary is guaranteed; its stats are still random inside the Legendary quality band.
  crate_legendary: [{ types: GEAR, rarity: { legendary: 1 } }, { types: GEAR, rarity: { epic: 1 } }],
  crate_weapon: [{ types: WEAPONS, rarity: GOOD }],
  crate_armor: [{ types: ARMOR, rarity: GOOD }, { types: HELMETS, rarity: GOOD }],
};
export const isCrate = (def: string) => !!CRATES[def];
export const crateSize = (def: string) => CRATES[def]?.length ?? 0;

const full = (w: Partial<Record<Rarity, number>>): Record<Rarity, number> => ({ common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0, ...w });

/** Roll the contents of one crate. */
export function rollCrate(def: string, rng: { next(): number } = { next: Math.random }): ItemStack[] {
  return (CRATES[def] ?? []).map((r) => {
    const type = r.types[Math.floor(rng.next() * r.types.length)];
    const it = rollItem(type, rollRarity(full(r.rarity), rng), rng);
    it.crate = true;
    return it;
  });
}
