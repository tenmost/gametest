// All enemy tuning in one place (temporary test values). Times in seconds, distances in metres.
import { AXE, BOW, meleeSpec } from '../config';
import { ITEMS, type ItemStack } from '../items';
import { isBroken, stat } from '../itemGen';
import { BROKEN_WEAPON_DAMAGE } from '../lootConfig';
export type EnemyKind = 'scavenger' | 'bandit' | 'elite' | 'miniboss' | 'boss';

export interface AttackDef {
  id: string;
  kind: 'melee' | 'ranged' | 'slam' | 'charge';
  label: string;
  windup: number; // visible tell before the hit lands
  recovery: number; // vulnerable pause afterwards
  cooldown: number;
  damage: number; // body-hit damage (head ×2.2, legs ×0.65 for projectiles)
  range: number; // max distance to start the attack
  minRange?: number;
  arc?: number; // melee cone in degrees
  radius?: number; // slam radius
  projectiles?: number; spread?: number; projSpeed?: number; // ranged
  chargeSpeed?: number; chargeTime?: number; stunOnWall?: number; // charge
  weight: number; // preference when several attacks are possible
  // Set on attacks built from the enemy's real weapon:
  fromWeapon?: boolean; ammo?: string; critChance?: number; critMult?: number; pen?: number; effRange?: number; gravity?: number;
  /** v1.238.0 NPC guns: seconds between the bullets of one burst */
  burstGap?: number; gun?: boolean;
}

/**
 * How well a category fights. The weapon decides WHAT the attack is (melee / arrows / stones, its damage,
 * speed, accuracy, velocity, crits, penetration); the profile decides HOW WELL it is used.
 */
export interface CombatProfile {
  reaction: number; // seconds between spotting you and the first attack
  aimMul: number; // multiplier on the weapon's own inaccuracy (1 = player-level aim)
  aimSpread: number; // extra spread in radians (shaky hands)
  lead: number; // 0..1 how much they lead a moving target
  meleeDmg: number; // multiplier on weapon damage for their melee swings (player has 100 HP)
  rangedDmg: number; // multiplier on weapon damage for their shots
  tempo: number; // multiplier on time between attacks (lower = faster)
  windupMul: number; // multiplier on telegraph / draw time
  aggression: number; // 0..1 closes in instead of keeping max distance
  strafe: number; // sideways speed while holding a firing position (0 = stands still)
  fleeHp?: number; // runs for cover below this share of HP
  volley?: number; // projectiles per ranged attack (boss)
}

export interface LootRoll { table: [string, number, number, number][]; rolls: [number, number] }
export interface EnemyType {
  name: string;
  hp: number;
  color: string;
  scale: number;
  /** Worn armour: [item, chance]. Rolled as real items (rarity from this enemy's loot source) and used for its protection. */
  wear: [string, number][];
  /** Weapon carried (dropped on death): [item, weight]. Rolled as a real item. */
  weapons: [string, number][];
  walk: number; run: number;
  sight: number; fov: number; // metres, degrees
  hearing: number; // multiplier on noise radius
  awareness: number; // how fast they notice a visible player (per second at close range)
  memory: number; // seconds they keep chasing without seeing the player
  leash: number; // max distance from home while chasing
  combat: CombatProfile;
  /** Extra attacks that don't come from the weapon (boss slam/charge, a close-range shove for archers). */
  special: AttackDef[];
  regen?: { delay: number; perSec: number }; // out-of-combat healing (bosses)
  boss?: boolean;
  bonusLoot?: [string, number][]; // [item, chance] extra non-gear items (e.g. extraction key)
}

/** Close-range shove used by archers when someone is in their face. */
const shove = (damage: number): AttackDef => ({ id: 'shove', kind: 'melee', label: 'Shove', windup: 0.4, recovery: 0.5, cooldown: 1.4, damage, range: 1.7, arc: 80, weight: 1 });

/** Bolas throw (v1.181.0): only enemies that carry one (World.spawnBolas). No damage; it tangles your legs. */
export const BOLAS_ATTACK: AttackDef = { id: 'bolas', kind: 'ranged', label: 'Bolas throw', windup: 0.55, recovery: 0.5, cooldown: 12, damage: 0,
  range: 15, minRange: 4.5, projectiles: 1, spread: 0.03, projSpeed: 20, gravity: 0.6, ammo: 'bolas', weight: 1.2 };

export const ENEMY_TYPES: Record<EnemyKind, EnemyType> = {
  scavenger: {
    name: 'Scavenger', hp: 75, color: '#8a7f62', scale: 1,
    wear: [['wood_armor', 0.3], ['wood_helmet', 0.3]], weapons: [['axe', 6], ['stone_shooter', 2], ['bow', 1]],
    walk: 2.2, run: 4.6, sight: 32, fov: 110, hearing: 1, awareness: 1.4, memory: 6, leash: 55,
    combat: { reaction: 0.9, aimMul: 1.8, aimSpread: 0.03, lead: 0.2, meleeDmg: 0.4, rangedDmg: 0.36, tempo: 1.4, windupMul: 1.35, aggression: 0.5, strafe: 0, fleeHp: 0.25 },
    special: [shove(6)],
  },
  bandit: {
    name: 'Bandit', hp: 100, color: '#7a4b3a', scale: 1,
    wear: [['leather_armor', 0.85], ['leather_helmet', 0.5]], weapons: [['bow', 3], ['stone_shooter', 3], ['axe', 2]],
    walk: 2.3, run: 4.8, sight: 40, fov: 110, hearing: 1.1, awareness: 1.6, memory: 7, leash: 45,
    combat: { reaction: 0.55, aimMul: 1.3, aimSpread: 0.015, lead: 0.45, meleeDmg: 0.5, rangedDmg: 0.45, tempo: 1.15, windupMul: 1.15, aggression: 0.65, strafe: 0.9 },
    special: [{ id: 'kick', kind: 'melee', label: 'Kick', windup: 0.35, recovery: 0.5, cooldown: 1.2, damage: 10, range: 1.8, arc: 80, weight: 1 }],
  },
  elite: {
    name: 'Elite Guard', hp: 150, color: '#3b4d6b', scale: 1.05,
    wear: [['steel_helmet', 1], ['leather_armor', 0.6], ['steel_armor', 0.4]], weapons: [['bow', 2], ['stone_shooter', 2], ['axe', 1]],
    walk: 2.4, run: 5.0, sight: 42, fov: 120, hearing: 1.2, awareness: 1.9, memory: 8, leash: 30,
    combat: { reaction: 0.35, aimMul: 0.9, aimSpread: 0.008, lead: 0.75, meleeDmg: 0.6, rangedDmg: 0.52, tempo: 1, windupMul: 1, aggression: 0.8, strafe: 1.7 },
    special: [{ id: 'bash', kind: 'melee', label: 'Bash', windup: 0.4, recovery: 0.55, cooldown: 1.2, damage: 18, range: 1.9, arc: 80, weight: 1 }],
  },
  miniboss: {
    name: 'The Brute', hp: 250, color: '#8c3b2e', scale: 1.18, boss: true,
    wear: [['steel_helmet', 1], ['steel_armor', 1]], weapons: [['axe', 1]],
    walk: 2.2, run: 4.4, sight: 30, fov: 130, hearing: 1.3, awareness: 2.2, memory: 6, leash: 16,
    combat: { reaction: 0.4, aimMul: 1, aimSpread: 0.01, lead: 0.5, meleeDmg: 1.2, rangedDmg: 0.55, tempo: 1, windupMul: 1.6, aggression: 1, strafe: 0 },
    special: [
      { id: 'sweep', kind: 'melee', label: 'Wide sweep', windup: 0.55, recovery: 0.6, cooldown: 1.8, damage: 30, range: 2.4, arc: 150, weight: 3 },
      { id: 'charge', kind: 'charge', label: 'Charge', windup: 0.7, recovery: 0.8, cooldown: 7, damage: 40, range: 14, minRange: 5, chargeSpeed: 9.5, chargeTime: 1.2, stunOnWall: 1.8, weight: 2 },
    ],
    regen: { delay: 4, perSec: 8 },
  },
  boss: {
    name: 'The Butcher', hp: 450, color: '#5a1f24', scale: 1.28, boss: true,
    wear: [['steel_helmet', 1], ['steel_armor', 1]], weapons: [['stone_shooter', 1], ['bow', 1], ['axe', 1]],
    walk: 2.3, run: 4.6, sight: 40, fov: 140, hearing: 1.4, awareness: 2.4, memory: 6, leash: 28,
    // Weapon attack is a 3-shot volley (bow / stone shooter) or a heavy telegraphed cleave (axe).
    combat: { reaction: 0.3, aimMul: 0.8, aimSpread: 0.012, lead: 0.7, meleeDmg: 1.15, rangedDmg: 0.6, tempo: 1.9, windupMul: 1.3, aggression: 1, strafe: 0, volley: 3 },
    special: [
      { id: 'slam', kind: 'slam', label: 'Ground slam', windup: 0.95, recovery: 1.3, cooldown: 3.2, damage: 50, range: 3.4, radius: 4.2, weight: 4 },
      { id: 'charge', kind: 'charge', label: 'Bull charge', windup: 0.65, recovery: 1.0, cooldown: 7.5, damage: 45, range: 18, minRange: 6, chargeSpeed: 11, chargeTime: 1.4, stunOnWall: 2.2, weight: 2 },
    ],
    regen: { delay: 4, perSec: 10 },
    bonusLoot: [['bunker_key', 0.5]],
  },
};

/**
 * v1.198.0 (Dainis: "bosses are too easy — I shoot the Foreman from a corner before he even reaches me"):
 * every boss has its own health and speed. Run speed above the player's walk (4.2) means you have to SPRINT (6.8)
 * to get away from the melee bosses. The dungeon bosses' health lives in SEWERS / FREEZER (and FACTORY_BOSS here).
 */
/* v1.234.0: health from the balance sheet ("Fight time": magazines a solo fight should take — small 3, medium 4,
 * big 5, extreme 6 — with boss armour that never breaks + headshots x1.5). */
export const BOSS_TUNING: Record<string, { hp?: number; walk?: number; run?: number }> = {
  mechanic: { hp: 660, walk: 2.5, run: 5.2 },
  scrapking: { hp: 490, walk: 2.4, run: 4.9 }, // v1.219.0 petrol station
  mason: { hp: 660, walk: 2.4, run: 5.0 }, // v1.219.0 Warehouse 1
  commander: { hp: 660, walk: 2.5, run: 5.2 },
  butcher: { hp: 820 },
  foreman: { hp: 660, walk: 2.7, run: 5.6 },
  drainkeeper: { walk: 2.6, run: 5.4 }, // health: SEWERS.bossHp
};
/** v1.234.0 (Dainis): boss health grows with the players fighting it — 1 / 2 / 3 / 4 players = 100 / 175 / 250 / 325 %.
 *  Counted ONCE, when the fight starts (players alive within BOSS_SCALE.range), then locked for that fight. */
export const BOSS_SCALE = { mul: [1, 1, 1.75, 2.5, 3.25], range: 60 };
/** v1.198.0: guards in boss areas + dungeons wear good armour (helmet + body, leather or steel) of this rarity,
 *  and dungeon guards get this much more health. */
export const GUARD_GEAR = {
  rarity: { common: 4, uncommon: 34, rare: 42, epic: 20, legendary: 0 } as Record<'common' | 'uncommon' | 'rare' | 'epic' | 'legendary', number>,
  steel: 0.55,
  dungeonHp: { factory: 1.25, sewers: 1.35, freezer: 1.45 } as Record<string, number>,
};

export const ENEMY_SPAWN = {
  // Dec 2026 (Dainis): only the enemies inside the main warehouse for now (storage bandits, elites, boss).
  // true = also scavengers + bandits outside (tests switch it on).
  outdoors: false,
  scavengers: 10,
  bandits: 6,
  crashScavengers: 3, // UFO crash site (5 → 4 in v1.180.0, → 3 in v1.219.0: the Scrap King + The Mason joined the map)
  /** v1.180.0 (Dainis: "they never leave their spots"): pairs walking up and down the roads (front road, east road +
   *  north branch, west road). Each = [kind, kind]; set [] to switch the patrols off. */
  roadPatrols: [['scavenger', 'scavenger'], ['bandit', 'scavenger'], ['bandit', 'bandit']] as [EnemyKind, EnemyKind][],
  /** how far a road patrol may chase you off its road (m) */
  patrolPursue: 26,
  garageScavengers: 2, // abandoned repair garage (always on)
  garageGuards: 2, // bandits guarding the garage for its boss (always on)
  militaryBoss: true, // The Commander (a Brute) in the military base yard (v1.158.0, always on)
  garageBoss: true, // The Mechanic (a Brute) in the garage hall (always on)
  militaryGuards: 3, // armed guards patrolling the military outpost (always on)
  militarySentries: 2, // one armed sentry on each guard tower (always on)
  constructionScavengers: 3, // construction site in the south-west corner (always on)
  storageBandits: 2, // extra bandits inside the warehouse's restricted storage (behind the one-way drop)
  elites: 4,
  // The current spec has four categories; the mini-boss is kept in code but switched off (set > 0 to enable).
  minibossChance: { shop: 0, warehouse: 0 },
  bossChance: 1.0, // guaranteed while testing
  minDistFromPlayerSpawn: 35,
  extractMargin: 6, // AI never enters extraction zones (+ this margin)
  wornArmorDurability: [0.7, 1.0] as [number, number], // share of max durability on spawn
};

/** Boss territory (metres). Bosses never chase outside it. */
export const TERRITORY = { bossRadius: 29, minibossRadius: 15, guardRadius: 32 };

/** AI update rates by distance to the nearest player (performance). */
export const AI_LOD = { near: 30, mid: 70, nearHz: 10, midHz: 4, farHz: 1, maxPathsPerTick: 1 };

/** Noise radii in metres (enemies hear within radius × their hearing multiplier, less through walls). */
export const NOISE = { sprint: 16, walk: 7, bowShot: 20, meleeSwing: 6, meleeHit: 14, arrowImpact: 11, container: 9, enemyDeath: 12 };

// ---------------------------------------------------------------- weapon-based attacks

/** Spread (radians) a player gets from a weapon's accuracy stat; enemies scale it by their aim. */
export const weaponSpread = (accuracy: number) => (1 - accuracy) * 0.08;

/**
 * The attack an enemy makes with the weapon it actually carries.
 *  - Axe: melee swing using the axe's damage, attack speed, recovery, crit and penetration.
 *  - Bow / Stone Shooter: projectiles using the weapon's damage, draw speed, velocity, accuracy,
 *    effective range, crit and penetration. Stones fly with a little more drop than arrows.
 * The category profile scales damage (players have 100 HP), aim, reaction and tempo.
 */
/**
 * v1.238.0 (balance sheet "NPC gunners"): enemies with rifles play FAIR — they need a moment to react, you HEAR them
 * get ready (a bolt being worked), their first burst of a fight goes wide (warning shots), they fire short bursts
 * with pauses, miss more at range and when you run, have to reload, and their bullets do ~60–70 % of yours.
 */
export const NPC_GUN = {
  dmg: { scavenger: 0.5, bandit: 0.6, elite: 0.7, miniboss: 0.6, boss: 0.6 } as Record<string, number>,
  spread: { scavenger: 0.07, bandit: 0.055, elite: 0.04, miniboss: 0.045, boss: 0.045 } as Record<string, number>,
  burst: { scavenger: 2, bandit: 3, elite: 4, miniboss: 4, boss: 4 } as Record<string, number>,
  /** extra seconds after spotting you before a gunner may shoot */
  react: { scavenger: 1.4, bandit: 1.2, elite: 0.9, miniboss: 0.8, boss: 0.8 } as Record<string, number>,
  windup: 0.55, cooldown: [1.2, 1.6] as [number, number], burstGapMul: 1.7,
  /** the first burst of a fight is aimed this much wider (warning shots) */
  warnSpread: 3,
  /** your movement makes you harder to hit: walking / sprinting / in the air */
  moveMul: { walk: 1.43, sprint: 2, air: 2 },
  mag: 30, reload: 2.5,
  /** who carries a rifle: every elite, bandits in the military yard (not tower sentries), 1 in 5 other bandits */
  arm: { bandit: 0.2, militaryBandit: 1, elite: 1 },
  guns: { bandit: [['akr47', 3], ['arx4', 1]], elite: [['akr47', 2], ['arx4', 2]] } as Record<string, [string, number][]>,
  rarity: { bandit: { common: 55, uncommon: 35, rare: 10, epic: 0, legendary: 0 }, elite: { common: 20, uncommon: 45, rare: 30, epic: 5, legendary: 0 } } as Record<string, Record<'common' | 'uncommon' | 'rare' | 'epic' | 'legendary', number>>,
  /** rounds in their pockets [min, max] + chance their rifle drops when they die */
  rounds: { bandit: [5, 12], elite: [10, 20] } as Record<string, [number, number]>,
  gunDrop: { bandit: 0.1, elite: 0.2 } as Record<string, number>,
};

/**
 * v1.239.0 (balance sheet step 7): every boss + mini-boss fights smarter.
 * - goes for whoever hurt it most in the last `topDamager.window` s (not just the last hit);
 * - weaves side to side while closing in on someone holding a ranged weapon (harder to hit);
 * - calls the guards of its area on the first sight / hit;
 * - RAGE under 30 % health: faster, shorter wind-ups and pauses;
 * - mini-bosses only: a rifle they use ONLY when they can't reach you (up on a roof, behind a fence).
 */
export const BOSS_AI = {
  topDamager: { window: 10, every: 1.5, margin: 1.3 },
  rage: { below: 0.3, speed: 1.18, cooldown: 0.7, windup: 0.85 },
  call: { range: 38 },
  weave: { from: 7, amp: 2.6, freq: 1.5 },
  rifle: { def: 'akr47', rarity: 'rare' as const, climb: 1.5, cooldown: 2.2 },
};

export function weaponAttack(type: EnemyType, weapon: ItemStack, kind?: EnemyKind): AttackDef {
  const c = type.combat, d = ITEMS[weapon.def];
  if (d.gun) { // v1.238.0 NPC rifle: short bursts (NPC_GUN)
    const k = kind ?? 'bandit', fd = stat(weapon, 'fireDelay') || 0.1;
    return {
      fromWeapon: true, gun: true, critChance: 0, critMult: 1, pen: 0, weight: 3, id: 'weapon', kind: 'ranged', label: 'Rifle burst',
      ammo: 'rounds_hp', gravity: 0.12,
      windup: NPC_GUN.windup * c.windupMul, recovery: 0.3 * c.tempo,
      cooldown: (NPC_GUN.cooldown[0] + Math.random() * 0) * c.tempo, // (+ a random part per burst, see EnemySystem)
      damage: Math.round((stat(weapon, 'damage') || 20) * (NPC_GUN.dmg[k] ?? 0.6) * (isBroken(weapon) ? BROKEN_WEAPON_DAMAGE : 1)),
      projSpeed: stat(weapon, 'velocity') || 200, spread: NPC_GUN.spread[k] ?? 0.055,
      projectiles: d.gun.auto ? NPC_GUN.burst[k] ?? 3 : 1, burstGap: fd * NPC_GUN.burstGapMul,
      effRange: stat(weapon, 'range') || 50, range: Math.min(type.sight, (stat(weapon, 'range') || 50) * 1.1), minRange: 1.5,
    };
  }
  const broken = isBroken(weapon) ? BROKEN_WEAPON_DAMAGE : 1;
  const speed = stat(weapon, 'speed') || 1, recovery = stat(weapon, 'recovery') || 1;
  const common = { fromWeapon: true, critChance: stat(weapon, 'critChance'), critMult: stat(weapon, 'critMult'), pen: stat(weapon, 'armorPen'), weight: 3 };
  if (d.weapon === 'axe') {
    const heavy = !!type.boss, ms = meleeSpec(weapon.def), hammer = ms !== AXE;
    return {
      ...common, id: 'weapon', kind: 'melee', label: weapon.def === 'butcher_cleaver' ? 'Cleaver chop' : hammer ? 'Hammer smash' : heavy ? 'Heavy cleave' : 'Axe swing',
      windup: (heavy ? 0.7 : 0.42) * (hammer ? 1.25 : 1) * c.windupMul / speed,
      recovery: (hammer ? 0.7 : 0.45) * c.tempo / recovery,
      cooldown: (ms.cooldown + 0.5) * c.tempo / ((speed + recovery) / 2),
      damage: Math.round(stat(weapon, 'damage') * c.meleeDmg * broken),
      range: ms.range + (heavy ? 0.5 : 0), arc: heavy ? (hammer ? 130 : 110) : 70,
    };
  }
  const stones = d.ammo === 'stones';
  const volley = c.volley ?? 1;
  return {
    ...common, id: 'weapon', kind: 'ranged',
    label: volley > 1 ? (stones ? 'Stone barrage' : 'Arrow volley') : stones ? 'Stone shot' : 'Arrow',
    ammo: d.ammo, gravity: stones ? 1.15 : 1,
    // A short aim (slower for clumsy shooters), then the weapon's rolled time between shots.
    windup: (0.3 + 0.35 * stat(weapon, 'fireDelay')) * c.windupMul,
    recovery: 0.35 * c.tempo,
    cooldown: (stat(weapon, 'fireDelay') + 0.5) * c.tempo,
    damage: Math.round(stat(weapon, 'damage') * c.rangedDmg * broken),
    projSpeed: stat(weapon, 'velocity') || 45,
    spread: weaponSpread(stat(weapon, 'accuracy') || 0.85) * c.aimMul + c.aimSpread + (volley > 1 ? 0.03 : 0),
    projectiles: volley,
    effRange: stat(weapon, 'range') || 30,
    range: Math.min(type.sight, (stat(weapon, 'range') || 30) * 1.1),
    minRange: 2.2,
  };
}

/** Distance band a ranged enemy tries to hold (null = melee: close in). */
export function preferredRange(type: EnemyType, weapon: ItemStack | null): [number, number] | null {
  if (!weapon || ITEMS[weapon.def].weapon === 'axe') return null;
  const eff = stat(weapon, 'range') || 30;
  const far = Math.min(type.sight * 0.6, eff * (ITEMS[weapon.def].ammo === 'stones' ? 0.5 : 0.6)) * (1.15 - type.combat.aggression * 0.3);
  const near = type.boss ? 5 : 7 + (1 - type.combat.aggression) * 3;
  return [near, Math.max(near + 4, far)];
}
