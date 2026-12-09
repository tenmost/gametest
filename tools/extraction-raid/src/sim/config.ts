// Shared gameplay constants. Pure data: safe to import on a future authoritative server.
export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;
export const MAX_PLAYERS = 4;
/** v1.203.0 (private co-op): players can't hurt each other. Tests can turn it back on per World (world.friendlyFire). */
export const FRIENDLY_FIRE = false;

export const MAP = { width: 80, depth: 60, height: 6, wallT: 0.5 };

export const PLAYER = {
  radius: 0.3,
  height: 1.8,
  crouchHeight: 1.15,
  eye: 1.62,
  crouchEye: 1.0,
  walk: 4.2,
  sprint: 6.8,
  crouchSpeed: 2.0,
  drawingSpeedMul: 0.55,
  accelGround: 50,
  accelAir: 10,
  gravity: 20,
  jumpVel: 6.6,
  stepUp: 0.45, // highest ledge you walk onto without jumping (stairs: 0.32, ramp steps: 0.2)
  maxHp: 100,
};

export const BOW = {
  drawTime: 0.75, // seconds to full draw
  minDraw: 0.18, // below this a release cancels the shot
  minSpeed: 16,
  maxSpeed: 52,
  gravity: 9.81,
  startAmmo: 15,
  maxAmmo: 20,
  cooldown: 0.25,
  arrowLife: 8,
  stuckLife: 30,
  pickupRadius: 1.3,
};

export const TARGET = { maxHp: 100, respawn: 3 };

/** Firearms (Dec 2026, AKR-47 test). Bullets are very fast projectiles (one segment per tick, so nothing is skipped).
 *  Recoil "bloom" adds spread per shot and fades when you stop; aiming and crouching tighten it. Loud: enemies hear it far away. */
export const GUN = { gravity: 0.12, bloomPerShot: 0.0045, bloomMax: 0.05, bloomDecay: 0.09, aimMul: 0.55, crouchMul: 0.8, noise: 40,
  /** v1.233.0: spread x4 in the air (no jump-over-the-fence sniping), x2.5 while sprinting, x1.6 while walking. */
  airMul: 4, sprintMul: 2.5, moveMul: 1.6,
  /** AP rounds hit for 75 % of an HP round but go through armour (armor.ts BULLET_ARMOR). */
  apDamage: 0.75,
  /** Bosses + mini-bosses take only x1.5 from headshots (everyone else x2.22). */
  bossHeadMul: 1.5,
  /** v1.236.0: a worn gun (under jamBelow of its durability) jams now and then; clearing it takes jamClear s.
   *  A broken gun jams much more. Repair it at a workbench. */
  jamBelow: 0.25, jamChance: 0.03, brokenJam: 0.15, jamClear: 1.2 };

// Damage per hit zone at full draw; scaled by draw power (40%..100%).
export const DAMAGE = { head: 100, body: 45, legs: 30 };

/** Punch (no weapon in hand, v1.122.0): weak, but it breaks crates and barrels like any other hit. */
export const FIST = { damage: { head: 12, body: 8, legs: 6 }, range: 1.7, cooldown: 0.55 };
/** Breakable crates + barrels (v1.122.0): weapons and armour are only found inside. Paint tells the hits:
 *  yellow = 2 hits, red = 3 hits (better loot). Loose loot on the floor/shelves = ammo, bandages and now and then an axe. */
export const BREAKABLE = { hits: { yellow: 2, red: 3 } as Record<'yellow' | 'red', number>, axeChance: 0.14 };
/** Per-weapon melee timing (v1.164.0). Anything not listed swings like the axe. */
export const HAMMER = { swingTime: 0.82, hitTime: 0.38, cooldown: 1.15, range: 2.65 };
export const meleeSpec = (def: string | null | undefined) => (def === 'factory_hammer' || def === 'butcher_cleaver' ? HAMMER : AXE); // v1.175.0: the Butcher's cleaver swings like the hammer
export const AXE = {
  swingTime: 0.45, // full animation length
  hitTime: 0.14, // moment in the swing when damage is checked
  cooldown: 0.6,
  range: 1.9,
  damage: { head: 60, body: 35, legs: 25 },
};

export const INTERACT = { range: 2.4 };

export const BANDAGE = { duration: 3, heal: 25 };
/** Bolas (v1.181.0, Dainis): thrown from the hotbar, no damage. A hit PLAYER stays slow until they press
 *  E (Interact) and spend `cutTime` seconds cutting it off (standing still, hands busy). A hit ENEMY is
 *  slowed for `npc[kind]` seconds, then shakes it off (it drops at their feet). */
export const BOLAS = {
  speed: 22, gravity: 0.6, lift: 0.03, // throw speed m/s, gravity share, automatic upward lift (rad)
  throwCd: 1.2, // seconds between throws
  hitGrow: 0.22, // the spinning cords catch a little wider than an arrow
  cutTime: 2, // seconds to cut yourself free (after pressing E)
  slowMul: 0.3, // tangled player: speed × this (no sprint, no jump)
  npcSlow: 0.25, // tangled enemy: speed × this (still attacks)
  npc: { scavenger: 3, bandit: 3, elite: 2.5, miniboss: 1.5, boss: 1.2 } as Record<string, number>,
  /** Where bolas turn up (own random stream). Enemies that carry one throw it (once) and drop the rest. */
  loot: { spot: 0.08, box: 0.18 },
  carry: { scavenger: 0.12, bandit: 0.3, elite: 0.4 } as Record<string, number>,
};
/** Where bandages turn up in a raid (chances). Rolled with their own random stream, so the rest of the raid's layout is unchanged. */
export const BANDAGE_LOOT = { spot: 0.22, box: 0.45, enemy: { scavenger: 0.3, bandit: 0.35, elite: 0.5, miniboss: 1, boss: 1 } as Record<string, number> };

export const RAID = {
  duration: 15 * 60, // seconds; configurable raid length
  practiceTarget: false, // old shooting dummy (map.targetSpawn); off in the game since Dec 2026 — tests switch it on
  /** v1.221.0 (Dainis): the main map has NO working exits and NO time limit — you go back to camp when you want
   *  (out of a fight), and dungeons drop you back at their entrance. Tests of the old exits switch it on. */
  extracts: false,
};

// Extraction balance. Times in seconds. Requirements are checked by handlers in extraction.ts.
export const EXTRACT_TYPES: Record<'standard' | 'bunker' | 'mountain', import('./extraction').ExtractType> = {
  standard: { label: 'Standard', opensAt: 5 * 60, countdown: 15, requirements: [] },
  bunker: {
    label: 'Tunnel (key)', opensAt: 0, countdown: 10,
    requirements: [{ type: 'item', item: 'bunker_key', qty: 1, consume: true, label: 'Extraction key' }],
  },
  // v1.175.0: climb out over the north cliff with the permanently unlocked Ice Pick — standard timing, nothing used up
  mountain: {
    label: 'Mountain climb (Ice Pick)', opensAt: 5 * 60, countdown: 15,
    requirements: [{ type: 'perma', item: 'ice_pick', label: 'Ice Pick' }],
  },
};

/** Loot tables by area tier: [item, weight, minQty, maxQty]. Central market = high. */
export const LOOT_TABLES: Record<'low' | 'mid' | 'high', [string, number, number, number][]> = {
  low: [['arrows', 30, 3, 8], ['bandage', 20, 1, 2], ['water', 18, 1, 1], ['food', 18, 1, 2], ['ring', 4, 1, 1], ['circuit', 4, 1, 1], ['axe', 3, 1, 1], ['bow', 3, 1, 1]],
  mid: [['hardhat', 2, 1, 1], ['riot_helmet', 1, 1, 1], ['machete', 2, 1, 1], ['plate_carrier', 1, 1, 1], ['arrows', 22, 4, 10], ['bandage', 14, 1, 2], ['water', 10, 1, 1], ['food', 10, 1, 2], ['watch', 8, 1, 1], ['ring', 8, 1, 2], ['circuit', 10, 1, 1], ['bow', 6, 1, 1], ['axe', 3, 1, 1], ['bunker_key', 3, 1, 1]],
  high: [['vest', 2, 1, 1], ['gpu', 3, 1, 1], ['gold_bar', 1, 1, 1], ['ballistic_helmet', 1, 1, 1], ['hunting_bow', 2, 1, 1], ['sledgehammer', 1, 1, 1], ['arrows', 12, 5, 12], ['bandage', 10, 1, 3], ['watch', 20, 1, 1], ['ring', 18, 1, 2], ['circuit', 18, 1, 1], ['bow', 8, 1, 1], ['bunker_key', 4, 1, 1], ['water', 4, 1, 1], ['food', 4, 1, 1]],
};
/** Share of loot spots filled per raid, by tier. */
export const LOOT_DENSITY = { low: 0.45, mid: 0.5, high: 0.7 };
/** Bunker keys only come from containers; at least this many are guaranteed per raid. */
export const GUARANTEED_KEYS = 6; // v1.123.0: every exit (B, D) needs a key now
export const AIM = { speedMul: 0.6, bowFov: 0.72, meleeFov: 1.05, hipFov: 1.15 };

/** Out-of-raid economy. All values configurable for balancing. */
export const ECONOMY = {
  stashSize: 60, // old stash size (profiles made before v1.158.0 keep it); new players start at tasks.STASH_START
  stashCols: 10,
  /** New players' stash contents (the axe + basic backpack are equipped separately). */
  starterStash: [['bandage', 3]] as [string, number][],
  /** Given for free whenever a player would enter a raid without any weapon. */
  freeMelee: 'axe',
  /** Item types that count as extraction rewards and go to the stash. Ammo and keys are raid-only. */
  persistentCategories: ['weapon', 'armor', 'helmet', 'medical', 'material', 'throwable', 'backpack'] as string[], // bandages + bolas are kept too
};

