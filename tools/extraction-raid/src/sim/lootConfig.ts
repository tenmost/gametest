// Equipment generation tuning (Diablo-style). All numbers are temporary test values.
import type { Rarity } from './items';

export const RARITIES: Rarity[] = ['common', 'uncommon', 'rare', 'epic', 'legendary'];

/** Rarity odds for ordinary loot (%). */
export const BASE_RARITY_WEIGHTS: Record<Rarity, number> = { common: 50, uncommon: 30, rare: 15, epic: 4.5, legendary: 0.5 };

/**
 * Each stat is rolled at a quality q in [0,1] between its min and max.
 * Higher rarity raises the possible quality band; rolls are skewed low inside the band,
 * so near-perfect rolls (q ≈ 1) stay extremely rare even on Legendary items.
 */
export const QUALITY_BAND: Record<Rarity, [number, number]> = {
  common: [0, 0.4], uncommon: [0.15, 0.55], rare: [0.3, 0.7], epic: [0.45, 0.85], legendary: [0.6, 1],
};
export const QUALITY_SKEW = 1.8; // >1 = rolls cluster towards the bottom of the band
/** Number of bonus attributes (crit, armour penetration, …) by rarity. */
export const BONUS_COUNT: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 3 };

export type StatKey = 'damage' | 'speed' | 'fireDelay' | 'velocity' | 'accuracy' | 'range' | 'critChance' | 'critMult' | 'armorPen' | 'durability' | 'recovery'
  | 'reduction' | 'projProt' | 'meleeProt' | 'weight' | 'moveMod';

/** min/max per stat. For weight and movement penalty, "better" is the lighter end (handled by STAT_INFO.better). */
export interface StatRanges { core: Partial<Record<StatKey, [number, number]>>; bonus: Partial<Record<StatKey, [number, number]>> }
const WEAPON_BONUS = { critChance: [0.03, 0.15], critMult: [1.4, 2.0], armorPen: [0.05, 0.3] } as Partial<Record<StatKey, [number, number]>>;

export const STAT_RANGES: Record<string, StatRanges> = {
  // Melee: no projectile stats.
  axe: { core: { damage: [30, 46], speed: [0.9, 1.2], recovery: [0.9, 1.25], durability: [70, 150] }, bonus: { ...WEAPON_BONUS } },
  // Arrow Thrower (id 'bow') vs Stone Shooter: both fire the moment you tap, then need `fireDelay` seconds
  // ("Time between shots") before the next one — never full-auto. Stone Shooter 1.0 s → 0.7 s at best;
  // the Arrow Thrower hits harder and is more accurate but waits 1.1 s → 0.8 s, so damage per second is about equal.
  bow: { core: { damage: [32, 48], fireDelay: [0.8, 1.1], velocity: [46, 58], accuracy: [0.86, 0.98], range: [32, 50], durability: [70, 150] },
    bonus: { ...WEAPON_BONUS } },
  stone_shooter: { core: { damage: [28, 43], fireDelay: [0.7, 1.0], velocity: [45, 56], accuracy: [0.84, 0.96], range: [30, 48], durability: [60, 140] },
    bonus: { ...WEAPON_BONUS } },
  // AKR-47 (Dec 2026, TEST): ~10 shots a second. Rarity = a bit more damage, faster fire, steadier aim, longer reach.
  // v1.237.0 carbine: less damage, faster + steadier; sniper: one heavy, very accurate, long-range shot
  arx4: { core: { damage: [15, 21], fireDelay: [0.075, 0.095], velocity: [230, 270], accuracy: [0.9, 0.97], range: [50, 75], durability: [400, 600] },
    bonus: { ...WEAPON_BONUS } },
  sr98: { core: { damage: [85, 110], fireDelay: [1.3, 1.6], velocity: [420, 480], accuracy: [0.975, 0.995], range: [120, 180], durability: [250, 400] },
    bonus: { ...WEAPON_BONUS } },
  akr47: { core: { damage: [17, 24], fireDelay: [0.09, 0.115], velocity: [200, 240], accuracy: [0.86, 0.95], range: [40, 65], durability: [350, 550] },
    bonus: { ...WEAPON_BONUS } },
  // The Foreman's hammer (v1.164.0): bigger hits, slower swing (its base swing is already slower, see MELEE in config).
  factory_hammer: { core: { damage: [50, 72], speed: [0.85, 1.05], recovery: [0.85, 1.15], durability: [140, 240] }, bonus: { ...WEAPON_BONUS } },
  // The Butcher's cleaver (v1.175.0): boss-only, never drops — big slow chops.
  butcher_cleaver: { core: { damage: [58, 74], speed: [0.85, 0.95], recovery: [0.85, 1.0], durability: [200, 260] }, bonus: { ...WEAPON_BONUS } },
  // Armour: reduction applies to all damage on its zone; projectile / melee protection add on top.
  wood_armor: { core: { reduction: [0.1, 0.18], durability: [50, 100], weight: [6, 9], moveMod: [-0.03, -0.01] }, bonus: { projProt: [0.04, 0.1], meleeProt: [0, 0.04] } },
  leather_armor: { core: { reduction: [0.12, 0.2], durability: [70, 130], weight: [3, 5], moveMod: [-0.01, 0] }, bonus: { projProt: [0, 0.05], meleeProt: [0.05, 0.11] } },
  steel_armor: { core: { reduction: [0.22, 0.32], durability: [130, 230], weight: [11, 16], moveMod: [-0.1, -0.06] }, bonus: { projProt: [0.05, 0.12], meleeProt: [0.05, 0.12] } },
  wood_helmet: { core: { reduction: [0.1, 0.18], durability: [30, 60], weight: [2, 3], moveMod: [-0.01, 0] }, bonus: { projProt: [0.04, 0.1], meleeProt: [0, 0.04] } },
  leather_helmet: { core: { reduction: [0.12, 0.2], durability: [40, 80], weight: [1, 2], moveMod: [0, 0] }, bonus: { projProt: [0, 0.05], meleeProt: [0.05, 0.11] } },
  steel_helmet: { core: { reduction: [0.22, 0.32], durability: [80, 140], weight: [3.5, 5], moveMod: [-0.03, -0.02] }, bonus: { projProt: [0.05, 0.12], meleeProt: [0.05, 0.12] } },
};
// The Foreman's armour + helmet are LOOKS of steel: exactly the steel ranges (same objects, so they can never drift).
STAT_RANGES.foreman_armor = STAT_RANGES.steel_armor;
STAT_RANGES.foreman_helmet = STAT_RANGES.steel_helmet;
/** The Foreman's exclusive drops (v1.164.0): hammer always; armour + helmet by chance. Rarity uses `rarity`. */
export const FOREMAN_DROPS = { hammer: 1, armor: 0.35, helmet: 0.35, rarity: { common: 10, uncommon: 30, rare: 37, epic: 17, legendary: 6 } as Record<Rarity, number> };
STAT_RANGES.drain_armor = STAT_RANGES.steel_armor;
STAT_RANGES.drain_helmet = STAT_RANGES.steel_helmet;
STAT_RANGES.frost_armor = STAT_RANGES.steel_armor;
STAT_RANGES.frost_helmet = STAT_RANGES.steel_helmet;
/** The Drainkeeper's drops (v1.165.0): the hammer sometimes, his armour + helmet by chance. */
/** The Butcher's drops (v1.175.0, Abandoned Freezer): armour + helmet by chance, the cleaver never (boss-only),
 *  the Ice Pick always (it is in his loot, not his gear). Rarity uses `rarity`. */
/** v1.199.0 (Dainis): his helmet, armour and cleaver are always Legendary, and one of the two armour pieces always drops. */
export const FROST_DROPS = { cleaver: 0, armor: 0.35, helmet: 0.35, icePick: 1, legendary: true, rarity: { common: 8, uncommon: 28, rare: 40, epic: 20, legendary: 4 } as Record<Rarity, number> };
export const DRAIN_DROPS = { hammer: 0.4, armor: 0.35, helmet: 0.35, rarity: { common: 8, uncommon: 28, rare: 38, epic: 19, legendary: 7 } as Record<Rarity, number> };
/** Armour bonuses roll for uncommon+ (1) and rare+ (2). */
export const ARMOR_BONUS_COUNT: Record<Rarity, number> = { common: 0, uncommon: 1, rare: 2, epic: 2, legendary: 2 };

/** Safety caps so nobody becomes invulnerable. */
export const ARMOR_LIMITS = { maxTotalReduction: 0.6, brokenEfficiency: 0.25, minMoveMultiplier: 0.82 };
/** Broken weapons still work but at reduced damage. */
export const BROKEN_WEAPON_DAMAGE = 0.5;

/** What drops where. Base type weights + rarity odds per source. */
export interface LootSource { types: [string, number][]; rarity: Record<Rarity, number> }
const ALL_GEAR: [string, number][] = [['axe', 14], ['bow', 12], ['stone_shooter', 12], ['wood_armor', 10], ['leather_armor', 9], ['steel_armor', 2],
  ['wood_helmet', 10], ['leather_helmet', 9], ['steel_helmet', 2]]; // v1.199.0: steel mostly from guards + bosses
export const LOOT_SOURCES: Record<string, LootSource> = {
  // Map areas (loose loot + storage boxes). The central market has the best odds.
  low: { types: ALL_GEAR, rarity: { common: 62, uncommon: 28, rare: 9, epic: 1, legendary: 0 } },
  // v1.199.0 (Dainis): Legendary only from bosses — crates and spots top out at Epic.
  mid: { types: ALL_GEAR, rarity: { ...BASE_RARITY_WEIGHTS, epic: 5, legendary: 0 } },
  high: { types: ALL_GEAR, rarity: { common: 30, uncommon: 34, rare: 25, epic: 11, legendary: 0 } },
  // v1.148.0: the crashed helicopter's cargo crates — armour + helmets only.
  cargo: { types: [['wood_armor', 3], ['leather_armor', 4], ['steel_armor', 3], ['wood_helmet', 3], ['leather_helmet', 4], ['steel_helmet', 3]], rarity: { common: 34, uncommon: 34, rare: 22, epic: 10, legendary: 0 } },
  // Enemies.
  scavenger: { types: [['axe', 4], ['wood_armor', 2], ['wood_helmet', 2], ['stone_shooter', 1]], rarity: { common: 85, uncommon: 15, rare: 0, epic: 0, legendary: 0 } },
  bandit: { types: [['bow', 3], ['stone_shooter', 3], ['axe', 2], ['leather_armor', 2], ['leather_helmet', 2], ['wood_armor', 1]], rarity: { common: 55, uncommon: 33, rare: 12, epic: 0, legendary: 0 } },
  elite: { types: [['bow', 3], ['stone_shooter', 3], ['leather_armor', 2], ['steel_armor', 2], ['steel_helmet', 2], ['leather_helmet', 1]], rarity: { common: 10, uncommon: 35, rare: 37, epic: 18, legendary: 0 } },
  boss: { types: [['bow', 2], ['stone_shooter', 2], ['axe', 2], ['steel_armor', 2], ['steel_helmet', 2]], rarity: { common: 0, uncommon: 10, rare: 42, epic: 38, legendary: 10 } },
  // The garage's mini-boss: good, but below the Butcher.
  miniboss: { types: [['axe', 3], ['bow', 1], ['stone_shooter', 1], ['steel_armor', 2], ['steel_helmet', 2], ['leather_armor', 1]], rarity: { common: 5, uncommon: 28, rare: 40, epic: 21, legendary: 6 } },
};
/** Extra gear rolls per enemy (on top of what they wear / wield) and drop chance of their worn gear. */
export const ENEMY_DROPS: Record<string, { rolls: [number, number]; wornDropChance: number }> = {
  scavenger: { rolls: [0, 1], wornDropChance: 0.35 }, // v1.196.0: less gear everywhere (was .6 / .8 / 1)
  bandit: { rolls: [0, 1], wornDropChance: 0.5 },
  elite: { rolls: [1, 1], wornDropChance: 0.75 },
  miniboss: { rolls: [1, 2], wornDropChance: 1 },
  boss: { rolls: [2, 3], wornDropChance: 1 }, // guaranteed valuable gear
};

/** Share of loot spots that hold gear (the rest hold raid ammo). */
export const GEAR_SHARE = { low: 0.35, mid: 0.5, high: 0.7 };
/** Free ammo at raid start for each ranged weapon carried (ammo is not kept after the raid). */
export const RAID_AMMO = { arrows: 20, stones: 24 };

/**
 * v1.196.0 (Dainis: "there is far too much gear"): after the raid's loot is rolled, a pass with its own random stream
 * takes part of the armour / helmets out of crates and enemy pockets and puts scrap, ammo and repair kits in.
 * Weapons stay. Change the numbers here.
 */
export const LOOT_MIX = {
  /** chance that an armour piece / helmet rolled into a crate is swapped for scrap parts */
  crateArmorCut: 0.55,
  /** chance that an extra (not worn) armour piece / helmet in an enemy's pocket is taken out */
  enemyArmorCut: 0.5,
  /** bosses / mini-bosses: chance that each extra roll beyond the first is taken out */
  bossExtraCut: 0.5,
  /** crates: chance of 1–3 scrap parts and of more ammo (bandages + bolas: BANDAGE_LOOT / BOLAS in config) */
  crateScrap: 0.5, crateAmmo: 0.4,
  /** loose loot spots: chance of scrap parts */
  spotScrap: 0.14,
  /** v1.199.0 (Dainis: "repair kits must be hard to find"): every boss + mini-boss carries exactly one, a dungeon hides
   *  one in one crate, and the main map hides `mapRepair` (min–max) in random crates. Nowhere else. */
  bossRepair: 1, dungeonRepair: 1, mapRepair: [1, 2] as [number, number],
  /** v1.220.0 (Dainis): the main map is for MATERIALS — weapons + armour only in the dungeons (and on bosses /
   *  mini-bosses). Crates + loose spots on the main map hold planks / scrap (bricks in Warehouse 1, metal in the
   *  garage), regular enemies no longer drop gear. */
  mapMaterialsOnly: true,
  /** bigger backpacks: hiking pack in main-map red crates; dungeon crates hide hiking packs + military rucksacks */
  mapHiking: 0.1, dungeonHiking: 0.22, dungeonMilitary: 0.14, dungeonBossMilitary: 0.5,
  /** v1.235.0 (Dainis: "bullets must have value — found here and there, not piles of them"): rifle rounds.
   *  [chance, min, max]. HP rounds are scarce, AP rounds rare (bosses, red crates, dungeons). Military yard x2. */
  rounds: {
    spotHp: [0.06, 5, 12], crateHp: [0.12, 6, 15], redHp: [0.28, 10, 20], redAp: [0.05, 4, 8],
    militaryMul: 2,
    dungeonHp: [0.35, 10, 25], dungeonAp: [0.15, 5, 10],
    bossHp: [1, 15, 30], bossAp: [0.4, 6, 12],
  } as Record<string, [number, number, number] | number>,
};
