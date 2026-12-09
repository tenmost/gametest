// Random equipment generation + stat access + comparison. Pure functions (server-portable).
import { ITEMS, type ItemStack, type Rarity, isGeneratable } from './items';
import {
  ARMOR_BONUS_COUNT, BONUS_COUNT, LOOT_SOURCES, QUALITY_BAND, QUALITY_SKEW, RARITIES, STAT_RANGES, type StatKey,
} from './lootConfig';

export interface RandomSource { next(): number }
const mathRng: RandomSource = { next: Math.random };

let uidCounter = 0;
/** Unique item id. Random part + time + counter, so ids never repeat across sessions. */
export function newUid(rng: RandomSource = mathRng) {
  const r = Math.floor(rng.next() * 2 ** 31).toString(36) + Math.floor(Math.random() * 2 ** 31).toString(36);
  return `it_${Date.now().toString(36)}_${(uidCounter++).toString(36)}_${r}`;
}

/** Stat metadata for display and comparison. better: +1 higher is better, -1 lower is better. */
export const STAT_INFO: Record<StatKey, { label: string; fmt: (v: number) => string; better: 1 | -1 }> = {
  damage: { label: 'Damage', fmt: (v) => v.toFixed(0), better: 1 },
  speed: { label: 'Attack speed', fmt: (v) => `×${v.toFixed(2)}`, better: 1 },
  fireDelay: { label: 'Time between shots', fmt: (v) => `${v.toFixed(2)} s`, better: -1 },
  velocity: { label: 'Projectile speed', fmt: (v) => `${v.toFixed(0)} m/s`, better: 1 },
  accuracy: { label: 'Accuracy', fmt: (v) => `${(v * 100).toFixed(0)}%`, better: 1 },
  range: { label: 'Effective range', fmt: (v) => `${v.toFixed(0)} m`, better: 1 },
  critChance: { label: 'Critical chance', fmt: (v) => `${(v * 100).toFixed(1)}%`, better: 1 },
  critMult: { label: 'Critical damage', fmt: (v) => `×${v.toFixed(2)}`, better: 1 },
  armorPen: { label: 'Armour penetration', fmt: (v) => `${(v * 100).toFixed(0)}%`, better: 1 },
  durability: { label: 'Max durability', fmt: (v) => v.toFixed(0), better: 1 },
  recovery: { label: 'Recovery speed', fmt: (v) => `×${v.toFixed(2)}`, better: 1 },
  reduction: { label: 'Damage reduction', fmt: (v) => `${(v * 100).toFixed(1)}%`, better: 1 },
  projProt: { label: 'Projectile protection', fmt: (v) => `+${(v * 100).toFixed(1)}%`, better: 1 },
  meleeProt: { label: 'Melee protection', fmt: (v) => `+${(v * 100).toFixed(1)}%`, better: 1 },
  weight: { label: 'Weight', fmt: (v) => `${v.toFixed(1)} kg`, better: -1 },
  moveMod: { label: 'Movement speed', fmt: (v) => `${v >= 0 ? '+' : ''}${(v * 100).toFixed(1)}%`, better: 1 },
};
export const STAT_ORDER: StatKey[] = ['damage', 'fireDelay', 'speed', 'recovery', 'velocity', 'accuracy', 'range', 'critChance', 'critMult', 'armorPen',
  'reduction', 'projProt', 'meleeProt', 'durability', 'weight', 'moveMod'];

/** Defaults for stats an item doesn't have (no bonus rolled). */
const DEFAULTS: Partial<Record<StatKey, number>> = { critChance: 0, critMult: 1.5, armorPen: 0, recovery: 1, projProt: 0, meleeProt: 0, moveMod: 0, weight: 0 };

function rollQuality(rarity: Rarity, rng: RandomSource) {
  const [lo, hi] = QUALITY_BAND[rarity];
  return lo + (hi - lo) * Math.pow(rng.next(), QUALITY_SKEW);
}
function statValue(key: StatKey, [min, max]: [number, number], q: number) {
  // Weight: lighter is better, so good quality means closer to min.
  const t = STAT_INFO[key].better === -1 ? 1 - q : q;
  const v = min + (max - min) * t;
  return Math.round(v * 1000) / 1000;
}

export function rollRarity(weights: Record<Rarity, number>, rng: RandomSource = mathRng): Rarity {
  const total = RARITIES.reduce((a, r) => a + weights[r], 0);
  let x = rng.next() * total;
  for (const r of RARITIES) if ((x -= weights[r]) <= 0 && weights[r] > 0) return r;
  return 'common';
}

/** Create one equipment item with random stats for its rarity. */
export function rollItem(def: string, rarity: Rarity, rng: RandomSource = mathRng): ItemStack {
  const ranges = STAT_RANGES[def];
  if (!ranges) return { def, qty: 1 };
  const stats: Record<string, number> = {};
  for (const [k, r] of Object.entries(ranges.core) as [StatKey, [number, number]][]) stats[k] = statValue(k, r, rollQuality(rarity, rng));
  const isArmor = !!ITEMS[def].material;
  const bonusKeys = Object.keys(ranges.bonus) as StatKey[];
  const nBonus = Math.min(bonusKeys.length, isArmor ? ARMOR_BONUS_COUNT[rarity] : BONUS_COUNT[rarity]);
  // Pick distinct bonus attributes at random.
  const pool = bonusKeys.slice();
  for (let i = 0; i < nBonus; i++) {
    const k = pool.splice(Math.floor(rng.next() * pool.length), 1)[0];
    stats[k] = statValue(k, ranges.bonus[k]!, rollQuality(rarity, rng));
  }
  stats.durability = Math.round(stats.durability);
  return { def, qty: 1, uid: newUid(rng), rarity, stats, dur: stats.durability };
}

/** Random gear from a loot source (area tier or enemy type). */
export function rollFromSource(source: string, rng: RandomSource = mathRng): ItemStack {
  // Legacy items are filtered out here, so even a misconfigured table can never generate them.
  const types = LOOT_SOURCES[source].types.filter(([d]) => isGeneratable(d));
  const s = LOOT_SOURCES[source];
  const total = types.reduce((a, t) => a + t[1], 0);
  let x = rng.next() * total, def = types[0][0];
  for (const [d, w] of types) if ((x -= w) <= 0) { def = d; break; }
  return rollItem(def, rollRarity(s.rarity, rng), rng);
}

/** Stat value on an item (rolled, or default when the item lacks that attribute). */
export function stat(st: ItemStack | null | undefined, k: StatKey): number {
  if (!st) return DEFAULTS[k] ?? 0;
  const v = st.stats?.[k];
  if (v === undefined && k === 'fireDelay') return fireDelayOf(st);
  return v ?? DEFAULTS[k] ?? 0;
}
/** Ranged weapons made before v1.97.0 / v1.98.0 have an "attack speed" instead of a time between shots:
 *  the same roll quality maps onto the new range (shooter speed 1.12–1.4 → 1.0–0.7 s, bow 0.9–1.15 → 1.1–0.8 s). */
const OLD_SPEED: Record<string, [number, number]> = { stone_shooter: [1.12, 1.4], bow: [0.9, 1.15] };
function fireDelayOf(st: ItemStack) {
  const sp = st.stats?.speed, old = OLD_SPEED[st.def], r = STAT_RANGES[st.def]?.core.fireDelay;
  if (sp === undefined || !old || !r) return r ? r[1] : 1;
  const q = Math.min(1, Math.max(0, (sp - old[0]) / (old[1] - old[0])));
  return Math.round((r[1] - (r[1] - r[0]) * q) * 1000) / 1000;
}
export const maxDurability = (st: ItemStack) => st.stats?.durability ?? 0;
export const isBroken = (st: ItemStack) => !!st.stats && (st.dur ?? 0) <= 0;

/** 0..1 overall roll quality (how close to perfect), for tests and display. */
export function rollQualityOf(st: ItemStack): number {
  const ranges = STAT_RANGES[st.def];
  if (!ranges || !st.stats) return 0;
  const qs: number[] = [];
  for (const [k, [min, max]] of Object.entries({ ...ranges.core, ...ranges.bonus }) as [StatKey, [number, number]][]) {
    const v = st.stats[k];
    if (v === undefined || k === 'durability' || max === min) continue;
    const t = (v - min) / (max - min);
    qs.push(STAT_INFO[k].better === -1 ? 1 - t : t);
  }
  return qs.length ? qs.reduce((a, b) => a + b, 0) / qs.length : 0;
}

const PCT: StatKey[] = ['accuracy', 'critChance', 'armorPen', 'reduction', 'projProt', 'meleeProt', 'moveMod'];
function fmtDelta(k: StatKey, a: number) {
  if (PCT.includes(k)) return `${(a * 100).toFixed(1)}%`;
  if (k === 'speed' || k === 'critMult' || k === 'recovery') return a.toFixed(2);
  if (k === 'fireDelay') return `${a.toFixed(2)} s`;
  if (k === 'velocity') return `${a.toFixed(1)} m/s`;
  if (k === 'range') return `${a.toFixed(1)} m`;
  if (k === 'weight') return `${a.toFixed(1)} kg`;
  return a.toFixed(0);
}

export interface StatLine { key: StatKey; label: string; value: string; delta: number; deltaText: string }
/** Stats of `st` with differences against `other` (positive delta = better). */
export function compareStats(st: ItemStack, other: ItemStack | null): StatLine[] {
  if (!st.stats) return [];
  const R = STAT_RANGES[st.def];
  // Only the stats this weapon type uses (an old shooter's "attack speed" is shown as its time between shots).
  const keys = STAT_ORDER.filter((k) => (!R || R.core[k] || R.bonus[k])
    && (st.stats![k] !== undefined || R?.core[k] || (other?.stats?.[k] !== undefined && R?.bonus[k])));
  return keys.map((k) => {
    const info = STAT_INFO[k];
    const v = stat(st, k);
    let delta = 0, deltaText = '';
    if (other && other.stats && other !== st) {
      const o = stat(other, k);
      const diff = v - o;
      if (Math.abs(diff) > 1e-6) {
        delta = Math.sign(diff) * info.better;
        deltaText = (diff > 0 ? '+' : '−') + fmtDelta(k, Math.abs(diff));
      }
    }
    return { key: k, label: info.label, value: info.fmt(v), delta, deltaText };
  });
}

/** Short stat summary for compact cards. */
export function summary(st: ItemStack) {
  if (!st.stats) return '';
  const d = ITEMS[st.def];
  if (d.weapon === 'shooter' || d.weapon === 'bow') return `${stat(st, 'damage').toFixed(0)} dmg · ${stat(st, 'fireDelay').toFixed(2)} s/shot`;
  if (d.weapon) return `${stat(st, 'damage').toFixed(0)} dmg · ×${stat(st, 'speed').toFixed(2)} speed`;
  if (d.material) return `${(stat(st, 'reduction') * 100).toFixed(0)}% reduction · ${stat(st, 'weight').toFixed(1)} kg`;
  return '';
}

/** v1.240.0: the Arrow Thrower + Stone Shooter and their arrows / stones are gone. Old saves: each old ranged weapon
 *  becomes an AKR-47 of the same rarity (empty magazine), every 3 arrows / stones become 1 HP round. */
export function upgradeOldGear<T extends ItemStack | null>(st: T): T {
  if (!st) return st;
  if (st.def === 'bow' || st.def === 'stone_shooter') { const g = rollItem('akr47', st.rarity ?? 'common'); g.mag = 0; if (st.crate) g.crate = true; return g as T; }
  if (st.def === 'arrows' || st.def === 'stones') return { def: 'rounds_hp', qty: Math.max(1, Math.floor(st.qty / 3)) } as T;
  return st;
}
/** Every slot of an inventory-like object (equip + backpack, or a plain list). */
export function upgradeInventory(inv: any) {
  if (!inv || typeof inv !== 'object') return;
  if (Array.isArray(inv)) { for (let i = 0; i < inv.length; i++) inv[i] = upgradeOldGear(inv[i]); return; }
  if (inv.equip) for (const k of Object.keys(inv.equip)) inv.equip[k] = upgradeOldGear(inv.equip[k]);
  if (Array.isArray(inv.backpack)) upgradeInventory(inv.backpack);
  if (Array.isArray(inv.quick)) inv.quick = inv.quick.map((q: string | null) => (q === 'arrows' || q === 'stones' ? null : q));
}
