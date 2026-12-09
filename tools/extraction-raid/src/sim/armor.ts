// Reusable armour model for players and AI. Helmet protects the head, body armour the chest/back; legs never.
import { ITEMS, type ItemStack } from './items';
import { stat } from './itemGen';
import { ARMOR_LIMITS } from './lootConfig';

export type HitZone = 'head' | 'body' | 'legs';
/** v1.233.0: 'bullet' = HP rounds, 'ap' = armour-piercing rounds (guns). */
export type DamageKind = 'melee' | 'projectile' | 'bullet' | 'ap';
export interface ArmorOpts { /** Boss armour: never wears down. */ unbreakable?: boolean }

/** v1.233.0 (balance sheet "Fallscar — gun balance plan"): share of a bullet each material stops.
 *  HP rounds bounce off steel; AP rounds go through it. Bosses resist AP better than normal steel. */
export const BULLET_ARMOR = {
  hp: { wood: 0.2, leather: 0.35, steel: 0.65 } as Record<string, number>,
  ap: { wood: 0.05, leather: 0.1, steel: 0.25 } as Record<string, number>,
  bossAp: 0.4,
  /** Durability lost per point of incoming bullet damage (bullets chew armour up faster than arrows). */
  wear: { wood: 0.6, leather: 0.5, steel: 0.35 } as Record<string, number>,
  /** A rolled projectile-protection bonus adds this share of itself on top. */
  rollBonus: 0.5, cap: 0.75,
};
export interface ArmorSlots { helmet: ItemStack | null; armor: ItemStack | null }
export interface ArmorResult { damage: number; absorbed: number; piece: string | null; broke: boolean }

/** Durability lost per point of incoming damage, by material (steel wears slowest). */
export const DURABILITY_LOSS: Record<string, number> = { wood: 0.45, leather: 0.38, steel: 0.25 };

/** Protection share (0..cap) this piece gives against a hit of this kind. */
export function protectionOf(st: ItemStack, kind: DamageKind, armorPen = 0, o: ArmorOpts = {}) {
  const broken = (st.dur ?? 1) <= 0 && !o.unbreakable;
  if (kind === 'bullet' || kind === 'ap') {
    const mat = ITEMS[st.def].material ?? 'leather';
    let red = kind === 'ap' ? (o.unbreakable && mat === 'steel' ? BULLET_ARMOR.bossAp : BULLET_ARMOR.ap[mat] ?? 0.1) : BULLET_ARMOR.hp[mat] ?? 0.35;
    if (st.stats) red += stat(st, 'projProt') * BULLET_ARMOR.rollBonus;
    red *= 1 - Math.max(0, Math.min(0.9, armorPen));
    if (broken) red *= ARMOR_LIMITS.brokenEfficiency;
    return Math.min(BULLET_ARMOR.cap, Math.max(0, red));
  }
  const legacy = !st.stats && ITEMS[st.def].armor; // items from before rolled stats
  let red = legacy ? legacy.protection : stat(st, 'reduction') + (kind === 'projectile' ? stat(st, 'projProt') : stat(st, 'meleeProt'));
  red *= 1 - Math.max(0, Math.min(0.9, armorPen));
  if (broken) red *= ARMOR_LIMITS.brokenEfficiency; // broken armour keeps only a little of its protection
  return Math.min(ARMOR_LIMITS.maxTotalReduction, Math.max(0, red));
}

/** Apply armour on the hit zone: absorbs part of the damage and wears down. Mutates durability. */
export function applyArmor(slots: ArmorSlots, zone: HitZone, damage: number, kind: DamageKind = 'projectile', armorPen = 0, o: ArmorOpts = {}): ArmorResult {
  const st = zone === 'head' ? slots.helmet : zone === 'body' ? slots.armor : null;
  if (!st) return { damage, absorbed: 0, piece: null, broke: false };
  const d = ITEMS[st.def];
  if (!d.material && !d.armor) return { damage, absorbed: 0, piece: null, broke: false };
  const red = protectionOf(st, kind, armorPen, o);
  const absorbed = Math.round(damage * red);
  const max = st.stats?.durability ?? d.armor?.durability ?? 0;
  const before = st.dur ?? max;
  let broke = false;
  if (before > 0 && !o.unbreakable) {
    const loss = kind === 'bullet' || kind === 'ap' ? BULLET_ARMOR.wear[d.material ?? 'leather'] ?? 0.5 : DURABILITY_LOSS[d.material ?? 'leather'] ?? 0.4;
    st.dur = Math.max(0, Math.round((before - damage * loss) * 10) / 10);
    broke = st.dur === 0;
  }
  return { damage: damage - absorbed, absorbed, piece: st.def, broke };
}

export function durabilityOf(st: ItemStack): { cur: number; max: number } | null {
  const max = st.stats?.durability ?? ITEMS[st.def].armor?.durability;
  return max ? { cur: Math.max(0, Math.round(st.dur ?? max)), max } : null;
}

/** Movement speed multiplier from worn armour (never below the safety floor). */
export function moveMultiplier(slots: ArmorSlots) {
  const sum = stat(slots.helmet, 'moveMod') * (slots.helmet ? 1 : 0) + stat(slots.armor, 'moveMod') * (slots.armor ? 1 : 0);
  return Math.max(ARMOR_LIMITS.minMoveMultiplier, 1 + sum);
}
/** Back-compat: penalty as a positive fraction. */
export const speedPenalty = (slots: ArmorSlots) => 1 - moveMultiplier(slots);
