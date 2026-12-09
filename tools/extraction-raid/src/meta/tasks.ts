// Task system (v1.158.0; v1.196.0 = task LINES). Pure data + pure functions (server-portable, like economy.ts).
// The story line is the old chapter list. v1.196.0 adds side lines (Explorer, Survivor, hunters, Combat, Bosses,
// Primitive Warrior, Collector, Courier). Every line has ONE active task (its first task not done); all active tasks
// take a raid's facts at the same time. Add a task = an entry in TASKS (story) or SIDE (other lines); a new kind
// of objective = one case in `objCount` (+ a RaidFacts field if it needs a new raid fact).
//
// Rules: progress from a raid only counts when the player EXTRACTS (dying / MIA / leaving throws it away and breaks
// the extraction streak). A completed task waits for "Claim reward"; the next task of its line is active at once.
import type { ItemStack, Rarity } from '../sim/items';
import { ITEMS, rarityOf } from '../sim/items';
import type { MapData as RaidMap } from '../sim/mapData';
import { SEWERS, SEWER_TAGS } from '../sim/sewers';
import { FREEZER, FREEZER_TAGS } from '../sim/freezer';
import { BACKPACK_SIZE, EQUIP_SLOTS, type Inventory } from '../sim/inventory';

// ---- Lines ---------------------------------------------------------------------------------
export type LineId = 'story' | 'explore' | 'survive' | 'scav' | 'bandit' | 'elite' | 'combat' | 'boss' | 'melee' | 'collect' | 'courier';
export const LINES: { id: LineId; title: string; icon: string; blurb: string }[] = [
  { id: 'story', title: 'Story', icon: '📖', blurb: 'The main story of the fallen city.' },
  { id: 'explore', title: 'Explorer', icon: '🧭', blurb: 'Learn every corner and roof of the district.' },
  { id: 'survive', title: 'Survivor', icon: '❤️', blurb: 'Come home alive — again and again.' },
  { id: 'scav', title: 'Scavenger Hunter', icon: '🪓', blurb: 'Thin out the scavengers who pick the ruins clean.' },
  { id: 'bandit', title: 'Bandit Hunter', icon: '🎯', blurb: 'Bandits shoot on sight. Shoot first.' },
  { id: 'elite', title: 'Elite Hunter', icon: '🛡️', blurb: 'The elite guards carry the best gear. Take it.' },
  { id: 'combat', title: 'Combat', icon: '🏹', blurb: 'Show your skill: headshots, long shots, bolas.' },
  { id: 'boss', title: 'Boss Hunter', icon: '💀', blurb: 'Hunt the warlords of the district again and again.' },
  { id: 'melee', title: 'Primitive Warrior', icon: '👊', blurb: 'Axe, hammer and fists. No arrows, no stones.' },
  { id: 'collect', title: 'Collector', icon: '🎒', blurb: 'Bring home gear of every kind and rarity.' },
  { id: 'courier', title: 'Courier', icon: '📦', blurb: 'Special items appear in the world only while you have the task. Find them.' },
];
export const lineOf = (id: LineId) => LINES.find((l) => l.id === id)!;

// ---- Configurable balance ------------------------------------------------------------------
/** Stash: every player starts with 20 slots; task rewards add slots (STASH_MAX = the sum of every task's stash reward). */
export const STASH_START = 20;
/** Backpack (raid bag): level 1 starts with 10 slots; tasks open +5 up to the full 20 (= BACKPACK_SIZE). */
export const PACK_START = 10;
export const PACK_MAX = BACKPACK_SIZE;

/** Task XP by difficulty (v1.196.0). */
export type Diff = 'easy' | 'medium' | 'hard' | 'vhard' | 'story';
export const DIFF_XP: Record<Diff, number> = { easy: 50, medium: 100, hard: 200, vhard: 400, story: 300 };
export const DIFF_LABEL: Record<Diff, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard', vhard: 'Very hard', story: 'Story' };
/** XP from raids (on top of tasks; only when you extract, logged-in players): keeps levels going after the tasks. */
export const RAID_XP = { extract: 25, kill: 5, boss: 50 };

/**
 * "Rarity tiers" used by collection objectives. The game has five rarities; tasks ask for three tiers:
 * Common tier (Common / Uncommon), Rare tier (Rare / Epic) and Legendary. Change the groups here.
 */
export const TIERS: { id: TierId; label: string; rarities: Rarity[] }[] = [
  { id: 'common', label: 'Common tier', rarities: ['common', 'uncommon'] },
  { id: 'rare', label: 'Rare tier', rarities: ['rare', 'epic'] },
  { id: 'legendary', label: 'Legendary', rarities: ['legendary'] },
];
export type TierId = 'common' | 'rare' | 'legendary';
export const tierOf = (r: Rarity): TierId | null => TIERS.find((t) => t.rarities.includes(r))?.id ?? null;

/** Mini-bosses on the map today (task "Mini-Boss Hunter" asks for all of them). Add new ones here. */
export const MINIBOSSES: { tag: string; name: string; where: string }[] = [
  { tag: 'commander', name: 'The Commander', where: 'Military Base' },
  { tag: 'mechanic', name: 'The Mechanic', where: 'Repair Garage' },
];
/** Every boss / mini-boss tag (main map + dungeons). */
export const BOSS_TAGS = ['mechanic', 'scrapking', 'mason', 'commander', 'butcher', 'foreman', SEWER_TAGS.boss, FREEZER_TAGS.boss];

/** Areas players can discover (entering the area during a raid). Know Your Territory asks for the first five. */
export const AREAS: { id: string; name: string }[] = [
  { id: 'megamart', name: 'Mega Mart' },
  { id: 'petrol', name: 'Petrol Station' },
  { id: 'garage', name: 'Repair Garage' },
  { id: 'military', name: 'Military Base' },
  { id: 'construction', name: 'Construction Site' },
];
/** v1.196.0: more places for the Explorer line. */
export const MORE_AREAS: { id: string; name: string }[] = [
  { id: 'depot1', name: 'Warehouse 1' },
  { id: 'depot2', name: 'Warehouse 2' },
  { id: 'heli', name: 'Helicopter Crash' },
  { id: 'park', name: 'Central Park' },
  { id: 'rec', name: 'Recreation Area' },
];
export const ALL_AREAS = [...AREAS, ...MORE_AREAS];

// ---- Definitions ---------------------------------------------------------------------------
/** How a kill was made: weapon class of the killing hit. */
export type WeaponClass = 'fist' | 'axe' | 'hammer' | 'bow' | 'shooter';
export const MELEE: WeaponClass[] = ['fist', 'axe', 'hammer'];
/** An item requirement for one raid (found + carried out). */
export interface FoundReq { defs?: string[]; cats?: string[]; rarities?: Rarity[]; materials?: string[]; n: number }
/** Kill filter (all given fields must match). */
export interface KillFilter { kinds?: string[]; tags?: string[]; weapons?: WeaponClass[]; head?: boolean; minDist?: number; tangled?: boolean; patrol?: boolean;
  /** every hit this player gave that enemy was melee */ pureMelee?: boolean }
/** A one-raid test (all given fields must be true in that raid). */
export interface RaidTest {
  /** back to camp within this many seconds of the raid start (main map only) */ maxTime?: number;
  /** v1.221.0: back to camp after at least this many seconds out there */ minTime?: number;
  maxHp?: number; noDamage?: boolean; maxDamage?: number; noKills?: boolean; noShots?: boolean;
  bandages?: number; tangled?: boolean; fullPack?: boolean;
  /** at least this many areas visited */ areasN?: number; areas?: string[]; events?: string[];
  /** every one of these bosses killed in this raid */ tags?: string[]; bossKill?: boolean;
  kills?: KillFilter & { n: number }; found?: FoundReq[];
  /** a dungeon extracted within `max` seconds of entering */ dungeon?: { id: string; max: number };
  /** the hot package carried out within this many seconds of picking it up */ hot?: number;
}

export type Objective =
  | { id: string; kind: 'extract'; text: string; n?: number }
  | { id: string; kind: 'visit'; area: string; text: string }
  /** kills of these kinds (or tags) — `oneRaid`: `n` in a single raid */
  | ({ id: string; kind: 'kill'; n: number; text: string; oneRaid?: boolean } & KillFilter)
  | { id: string; kind: 'killTag'; tag: string; text: string; /** how many with that tag (default 1) */ n?: number }
  /** something that happened in the raid (RaidFacts.events), e.g. 'clue:factory', 'enter:factory', 'extract:factory' */
  | { id: string; kind: 'event'; event: string; text: string }
  /** an item found in a raid and carried out; no `tier` = any rarity. `n` + `count` = counts every matching item; `oneRaid` = n in one raid */
  | { id: string; kind: 'collect'; defs?: string[]; cats?: string[]; tier?: TierId; rarities?: Rarity[]; materials?: string[]; n?: number; count?: boolean; oneRaid?: boolean; text: string }
  /** a raid that passes `test` counts 1 (n raids in total) */
  | { id: string; kind: 'raid'; test: RaidTest; n?: number; text: string }
  /** a raid counter added up over raids (bolas tangles, bandages used) */
  | { id: string; kind: 'counter'; what: 'tangles' | 'bandages' | 'mins'; n: number; text: string }
  /** extractions in a row without dying */
  | { id: string; kind: 'streak'; n: number; text: string }
  /** something done in the stash (scrap parts gained, things crafted) */
  | { id: string; kind: 'lobby'; what: 'scrap' | 'craft'; n: number; text: string }
  /** v1.219.0: something done in a raid that counts AT ONCE (no extraction needed): 'pickup:planks',
   *  'built:found', 'builtmat:brick', 'open:petrol', 'made:crowbar', 'purge:held' … */
  | { id: string; kind: 'live'; event: string; n?: number; text: string }
  /** the raid is extracted AND every other objective of the task is done (put it last) */
  | { id: string; kind: 'finish'; text: string };

export interface Reward { stash?: number; pack?: number; crates?: string[]; /** v1.219.0 workbench recipes learnt (tool / sentry ids) */ recipes?: string[] }
export interface TaskDef { id: string; line: LineId; chapter: number; title: string; story: string; diff: Diff; objectives: Objective[]; reward: Reward;
  /** Only raids that START with this task active count (a raid that finishes the task before it gives it nothing). */
  fresh?: boolean }

export const CHAPTERS: { n: number; title: string }[] = [
  { n: 1, title: 'Chapter One — A Place to Stay' },
  { n: 2, title: 'Chapter Two — The Fall' },
  { n: 3, title: 'Chapter Three — Forgotten Secrets' },
  // Next chapters (planned): classified documents, alien research, mysterious keys, underground labs, hidden dungeons, more bosses.
];

const tierObjs = (id: string, what: string, sel: { defs?: string[]; cats?: string[] }): Objective[] =>
  TIERS.map((t) => ({ id: `${id}_${t.id}`, kind: 'collect' as const, ...sel, tier: t.id, text: `${what} — ${t.label}` }));

type StoryDef = Omit<TaskDef, 'line' | 'diff'>;
const STORY: StoryDef[] = [
  // ---- v1.219.0 Chapter One (Dainis): the story starts as a guide — build a base, then break into three places,
  // each opened with a better tool you make yourself. 'live' objectives count the moment you do them.
  { id: 'h_foundation', chapter: 1, title: 'Ground to Build On',
    story: 'The broadcasts stopped weeks ago. If you want to last out here, you need a place of your own. Grab some wood planks — there are piles right where you start — and lay a foundation in the build area.',
    objectives: [
      { id: 'planks', kind: 'live', event: 'pickup:planks', text: 'Pick up wood planks' },
      { id: 'found', kind: 'live', event: 'built:found', text: 'Build a foundation (B for the hammer, hold click)' },
    ], reward: { stash: 5 } },
  { id: 'h_walls', chapter: 1, title: 'Four Walls',
    story: 'A floor is a start. Put walls around it, leave yourself a way in, and hang a door you can close behind you.',
    objectives: [
      { id: 'walls', kind: 'live', event: 'built:wall', n: 3, text: 'Build walls' },
      { id: 'doorway', kind: 'live', event: 'built:doorway', text: 'Build a doorway' },
      { id: 'door', kind: 'live', event: 'built:door', text: 'Hang a door in it' },
    ], reward: { stash: 5 } },
  { id: 'h_bench', chapter: 1, title: 'A Workbench',
    story: 'Survivors fix things. Build a workbench inside your walls, then a material box next to it — the hammer builds straight out of it.',
    objectives: [
      { id: 'bench', kind: 'live', event: 'built:bench', text: 'Build a workbench' },
      { id: 'matbox', kind: 'live', event: 'built:matbox', text: 'Build a material box' },
    ], reward: { stash: 5 } },
  { id: 'h_bed', chapter: 1, title: 'Somewhere to Sleep',
    story: 'Build a sleeping mat. If something gets you out there, you wake up at home instead of losing everything.',
    objectives: [
      { id: 'bed', kind: 'live', event: 'built:bed', text: 'Build a sleeping mat' },
    ], reward: { crates: ['backpack_hiking'] } },
  { id: 'h_breakin', chapter: 1, title: 'Break In',
    story: 'The Scrap Kings boarded up the petrol station shop and sit on a pile of planks in there. The barricade is only wood — hammer it down and take what they hoard. Their king will not like it.',
    objectives: [
      { id: 'open', kind: 'live', event: 'open:petrol', text: 'Break the barricade on the petrol station shop (hold the hammer on it)' },
      { id: 'king', kind: 'killTag', tag: 'scrapking', text: 'Defeat The Scrap King' },
    ], reward: { stash: 5, recipes: ['crowbar'] } },
  { id: 'h_crowbar', chapter: 1, title: 'The Crowbar',
    story: 'You found a page of notes in the shop: how to make a crowbar. With it you can pry open the chained gate of Warehouse 1 — the bricks are in there, guarded by The Mason. Make it at your workbench from planks and scrap (pull scrap off old cars with the hammer).',
    objectives: [
      { id: 'make', kind: 'live', event: 'made:crowbar', text: 'Make a crowbar at your workbench' },
      { id: 'open', kind: 'live', event: 'open:depot1', text: 'Pry open the gate of Warehouse 1' },
      { id: 'mason', kind: 'killTag', tag: 'mason', text: 'Defeat The Mason' },
      { id: 'brick', kind: 'live', event: 'builtmat:brick', text: 'Build something out of bricks' },
    ], reward: { stash: 5, recipes: ['metal_cutter'] } },
  { id: 'h_cutter', chapter: 1, title: 'Cut Through',
    story: 'The Mason kept plans for a metal cutter. The Grease Rats welded the garage yard shut — and the only metal sheets in the district are stacked in their hall. Make the cutter, cut the gate and take the yard from The Mechanic.',
    objectives: [
      { id: 'make', kind: 'live', event: 'made:metal_cutter', text: 'Make a metal cutter at your workbench' },
      { id: 'open', kind: 'live', event: 'open:garage', text: 'Cut open a garage gate' },
      { id: 'mechanic', kind: 'killTag', tag: 'mechanic', text: 'Defeat The Mechanic' },
      { id: 'metal', kind: 'live', event: 'builtmat:metal', text: 'Build something out of metal' },
    ], reward: { stash: 5, recipes: ['sentry'] } },
  { id: 'h_defend', chapter: 1, title: 'Hold the Line',
    story: 'The more you build and store, the sooner the raiders come for your boxes. Slow them down with spikes, block the way with barricades and let a sentry do some of the shooting.',
    objectives: [
      { id: 'spikes', kind: 'live', event: 'built:spikes', n: 2, text: 'Put down spike traps' },
      { id: 'barricade', kind: 'live', event: 'built:barricade', text: 'Build a barricade' },
      { id: 'sentry', kind: 'live', event: 'built:sentry', text: 'Build a sentry' },
      { id: 'purge', kind: 'live', event: 'purge:held', text: 'Beat off a raider wave' },
    ], reward: { stash: 5 } },
  { id: 'c1_territory', chapter: 2, title: 'Know Your Territory',
    story: 'Every survivor needs to know the ground. Scout the landmarks of the district so you know where the loot — and the danger — is.',
    objectives: AREAS.map((a) => ({ id: `visit_${a.id}`, kind: 'visit' as const, area: a.id, text: `Discover the ${a.name}` })), reward: { stash: 5 } },
  { id: 'c1_survive', chapter: 2, title: 'Learning to Survive',
    story: 'Scavengers and bandits pick the ruins clean and shoot on sight. Thin them out and prove you can hold your own.',
    objectives: [{ id: 'kills', kind: 'kill', kinds: ['scavenger', 'bandit', 'elite'], n: 5, text: 'Eliminate regular enemies' }], reward: { crates: ['crate_common'] } },
  { id: 'c1_military', chapter: 2, title: 'Military Secrets',
    story: 'The army pulled out of the base in the north-west, but someone stayed behind. The Commander guards whatever they left. Take him down.',
    objectives: [{ id: 'commander', kind: 'killTag', tag: 'commander', text: 'Eliminate The Commander (Military Base)' }], reward: { stash: 5 } },
  { id: 'c1_collector1', chapter: 2, title: 'Weapon Collector I',
    story: 'A good Arrow Thrower can keep you alive. Find them out in the world — a crate prize does not count — one of each tier.',
    objectives: tierObjs('bow', 'Find an Arrow Thrower', { defs: ['bow'] }), reward: { pack: 5, crates: ['crate_weapon'] } },
  { id: 'c1_collector2', chapter: 2, title: 'Weapon Collector II',
    story: 'Stone Shooters are everywhere in the district. Learn which ones are worth carrying: bring one of each tier home.',
    objectives: tierObjs('shooter', 'Find a Stone Shooter', { defs: ['stone_shooter'] }), reward: { stash: 5 } },
  { id: 'c1_armor', chapter: 2, title: 'Protective Gear',
    story: 'Wood, leather or steel — armour is what keeps you breathing. Find body armour of every tier out in the world.',
    objectives: tierObjs('armor', 'Find body armour', { cats: ['armor'] }), reward: { crates: ['crate_armor'] } },
  { id: 'c1_helmets', chapter: 2, title: 'Head Protection',
    story: 'Headshots end lives. Find helmets of every tier.',
    objectives: tierObjs('helmet', 'Find a helmet', { cats: ['helmet'] }), reward: { stash: 5 } },
  { id: 'c1_hunter', chapter: 2, title: 'Mini-Boss Hunter',
    story: 'The district\'s warlords keep the best gear for themselves. Hunt every one of them down — one at a time is fine.',
    objectives: MINIBOSSES.map((m) => ({ id: `mb_${m.tag}`, kind: 'killTag' as const, tag: m.tag, text: `Eliminate ${m.name} (${m.where})` })), reward: { crates: ['crate_rare'] } },
  { id: 'c1_truth', chapter: 2, title: 'The Beginning of the Truth',
    story: 'Everything points to the Mega Mart. Deep in its sealed storage, The Butcher guards what the invaders left behind. End him — and find out what really happened.',
    objectives: [{ id: 'butcher', kind: 'killTag', tag: 'butcher', text: 'Eliminate The Butcher (main building)' }], reward: { crates: ['crate_legendary'], stash: 5 } },
  // ---- Chapter Two (v1.162.0) — the factory can be found and entered without this task too
  { id: 'c2_factory_clue', chapter: 3, title: 'Factory Clue',
    story: 'Rumors suggest that an abandoned factory is hidden somewhere beyond the Construction Zone. Find the missing document, discover the entrance and investigate what remains inside.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:factory', text: 'Find the Factory Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:factory', text: 'Discover the hidden factory entrance' },
      { id: 'enter', kind: 'event', event: 'enter:factory', text: 'Enter the Abandoned Factory' },
      { id: 'guards', kind: 'killTag', tag: 'fguard', n: 5, text: 'Eliminate all five factory guards' },
      { id: 'foreman', kind: 'killTag', tag: 'foreman', text: 'Defeat The Foreman' },
      { id: 'extract', kind: 'event', event: 'extract:factory', text: 'Clear the factory and come back out' },
    ], reward: { stash: 4, crates: ['crate_legendary'] } },
  // v1.164.0 — The Foreman's exclusive set; the three pieces may come home over several factory raids
  { id: 'c2_heavy_metal', chapter: 3, title: 'Heavy Metal', fresh: true,
    story: "Return to the Abandoned Factory and recover The Foreman's unique industrial weapon and protective equipment.",
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:factory', text: 'Find another Factory Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:factory', text: 'Enter the Abandoned Factory' },
      { id: 'foreman', kind: 'killTag', tag: 'foreman', text: 'Defeat The Foreman' },
      { id: 'hammer', kind: 'collect', defs: ['factory_hammer'], text: 'Obtain the Heavy Industrial Hammer (any rarity)' },
      { id: 'armor', kind: 'collect', defs: ['foreman_armor'], text: "Obtain Foreman's Steel Armour (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['foreman_helmet'], text: "Obtain Foreman's Steel Helmet (any rarity)" },
    ], reward: { stash: 4, crates: ['crate_rare'] } },
  // v1.165.0 — the second dungeon
  { id: 'c2_sewer_clue', chapter: 3, title: 'Sewer Clue',
    story: 'A mysterious document reveals the existence of abandoned underground sewers. Discover the hidden entrance and investigate what remains beneath the streets.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:sewers', text: 'Find the Sewer Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:sewers', text: 'Discover the hidden sewer entrance' },
      { id: 'enter', kind: 'event', event: 'enter:sewers', text: 'Enter the Abandoned Sewers' },
      { id: 'guards', kind: 'killTag', tag: SEWER_TAGS.guard, n: SEWERS.guards, text: 'Eliminate all enemies' },
      { id: 'boss', kind: 'killTag', tag: SEWER_TAGS.boss, text: 'Defeat The Drainkeeper' },
      { id: 'extract', kind: 'event', event: 'extract:sewers', text: 'Clear the sewers and come back out' },
    ], reward: { stash: 5 } },
  { id: 'c2_beneath_streets', chapter: 3, title: 'Beneath the Streets', fresh: true,
    story: "The Drainkeeper wears distinctive reinforced steel equipment. Return to the Sewers and recover his protective gear.",
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:sewers', text: 'Find another Sewer Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:sewers', text: 'Return to the Abandoned Sewers' },
      { id: 'boss', kind: 'killTag', tag: SEWER_TAGS.boss, text: 'Defeat The Drainkeeper' },
      { id: 'armor', kind: 'collect', defs: ['drain_armor'], text: "Obtain Drainkeeper's Steel Armour (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['drain_helmet'], text: "Obtain Drainkeeper's Steel Helmet (any rarity)" },
    ], reward: { stash: 5 } },
  // ---- the Abandoned Freezer (v1.176.0)
  { id: 'c2_frozen_secrets', chapter: 3, title: 'Frozen Secrets',
    story: 'A mysterious document reveals the existence of an abandoned industrial freezer. Investigate the frozen facility and recover a tool that could open a new escape route through the mountains.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:freezer', text: 'Find the Freezer Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:freezer', text: 'Discover the freezer entrance' },
      { id: 'enter', kind: 'event', event: 'enter:freezer', text: 'Enter the Abandoned Freezer' },
      { id: 'guards', kind: 'killTag', tag: FREEZER_TAGS.guard, n: FREEZER.guards, text: 'Eliminate all 5 guards' },
      { id: 'boss', kind: 'killTag', tag: FREEZER_TAGS.boss, text: `Defeat ${FREEZER.bossName}` },
      { id: 'pick', kind: 'collect', defs: ['ice_pick'], text: 'Recover the Ice Pick' },
      { id: 'extract', kind: 'event', event: 'extract:freezer', text: 'Clear the Freezer and come back out' },
    ], reward: { stash: 5 } },
  { id: 'c2_frozen_warrior', chapter: 3, title: 'Frozen Warrior', fresh: true,
    story: `${FREEZER.bossName} wears distinctive reinforced winter equipment. Return to the Abandoned Freezer and recover his unique protective gear.`,
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:freezer', text: 'Find another Freezer Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:freezer', text: 'Return to the Abandoned Freezer' },
      { id: 'boss', kind: 'killTag', tag: FREEZER_TAGS.boss, text: `Defeat ${FREEZER.bossName}` },
      { id: 'armor', kind: 'collect', defs: ['frost_armor'], text: "Obtain The Butcher's Frost Steel Armor (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['frost_helmet'], text: "Obtain The Butcher's Frost Steel Helmet (any rarity)" },
    ], reward: { stash: 5, crates: ['crate_rare'] } },
];

// ---- Side lines (v1.196.0) ------------------------------------------------------------------
const S = (line: LineId, id: string, title: string, diff: Diff, objectives: Objective[], reward: Reward = {}): TaskDef =>
  ({ id: `${line}_${id}`, line, chapter: 0, title, story: '', diff, objectives, reward });
const KN: Record<string, string> = { scavenger: 'scavengers', bandit: 'bandits', elite: 'elite guards' };
const kill = (kind: string, n: number, oneRaid = false): Objective =>
  ({ id: 'kills', kind: 'kill', kinds: [kind], n, ...(oneRaid ? { oneRaid } : {}), text: `Eliminate ${n} ${KN[kind]}${oneRaid ? ' in one life' : ''}` });
const raid = (text: string, test: RaidTest, n?: number): Objective => ({ id: 'raid', kind: 'raid', test, ...(n ? { n } : {}), text });
const ev = (id: string, event: string, text: string): Objective => ({ id, kind: 'event', event, text });
const tag = (t: string, n: number, text: string): Objective => ({ id: 'boss', kind: 'killTag', tag: t, n, text });
const col = (text: string, sel: Omit<Extract<Objective, { kind: 'collect' }>, 'id' | 'kind' | 'text'>, id = 'items'): Objective => ({ id, kind: 'collect', count: true, ...sel, text });
const BOSSN: Record<string, string> = { mechanic: 'The Mechanic', commander: 'The Commander', butcher: 'The Butcher (Mega Mart)', foreman: 'The Foreman',
  [SEWER_TAGS.boss]: 'The Drainkeeper', [FREEZER_TAGS.boss]: `${FREEZER.bossName} (Freezer)` };
const box = { ammo: 'box_ammo', weapon: 'box_weapon', armor: 'box_armor', med: 'box_med', scrap: 'box_scrap' };
const cr = { common: 'crate_common', rare: 'crate_rare', leg: 'crate_legendary', weapon: 'crate_weapon', armor: 'crate_armor' };

export const SIDE: TaskDef[] = [
  // ---- Explorer
  S('explore', 'open_road', 'Open Road', 'easy', [raid('Visit the petrol station and the garage in one life', { areas: ['petrol', 'garage'] })], { crates: [box.ammo] }),
  S('explore', 'park_life', 'Park Life', 'easy', [raid('Visit the Central Park and the Recreation Area in one life', { areas: ['park', 'rec'] })], { crates: [box.med] }),
  S('explore', 'window', 'Window Shopper', 'medium', [raid('Drop into the Mega Mart storage through the window', { events: ['storage'] })], { crates: [cr.rare] }),
  S('explore', 'roof_mart', 'Rooftop Runner', 'medium', [raid('Climb onto the Mega Mart roof', { events: ['roof:megamart'] })], { stash: 2 }),
  S('explore', 'roof_petrol', 'Fuel Stop High', 'medium', [raid('Climb onto the petrol station roof', { events: ['roof:petrol'] })], { crates: [cr.common] }),
  S('explore', 'roof_garage', 'Grease Monkey Heights', 'medium', [raid('Climb onto the garage roof', { events: ['roof:garage'] })], { crates: [box.scrap] }),
  S('explore', 'two_wh', 'Two Warehouses', 'medium', [raid('Visit Warehouse 1 and Warehouse 2 in one life', { areas: ['depot1', 'depot2'] })], { crates: [cr.common] }),
  S('explore', 'crashes', 'Close Encounters', 'medium', [raid('Visit the UFO crash and the helicopter crash in one life', { areas: ['petrol', 'heli'] })], { crates: [cr.rare] }),
  S('explore', 'tunnel', 'Tunnel Vision', 'medium', [raid('Visit the military base and the construction site in one life', { areas: ['military', 'construction'] })], { crates: [cr.rare] }),
  S('explore', 'walker', 'City Walker', 'hard', [raid('Visit 5 different places in one life', { areasN: 5 })], { stash: 3 }),
  S('explore', 'mountain', 'Mountain Goat', 'hard', [raid('Stay alive for 30 minutes in one go', { minTime: 1800 })], { crates: [cr.leg] }),
  S('explore', 'every_door', 'Every Door', 'hard', [ev('e_mart', 'roof:megamart', 'Climb onto the Mega Mart roof'), ev('e_petrol', 'roof:petrol', 'Climb onto the petrol station roof'), ev('e_garage', 'roof:garage', 'Climb onto the garage roof')], { stash: 3 }),
  S('explore', 'speed', 'Speedrunner', 'hard', [raid('Visit 4 different places within 7 minutes', { areasN: 4, maxTime: 420 })], { crates: [cr.rare] }),
  S('explore', 'last', 'Last Second', 'hard', [raid('Stay alive for a whole hour in one go', { minTime: 3600 })], { crates: [cr.rare] }),
  S('explore', 'tour', 'Grand Tour', 'vhard', [raid('Visit 8 different places in one life', { areasN: 8 })], { crates: [cr.leg] }),
  S('explore', 'deep', 'Deep Diver', 'vhard', [ev('d_factory', 'extract:factory', 'Clear and leave the Abandoned Factory'), ev('d_sewers', 'extract:sewers', 'Clear and leave the Abandoned Sewers'), ev('d_freezer', 'extract:freezer', 'Clear and leave the Abandoned Freezer')], { crates: [cr.leg] }),
  // ---- Survivor
  S('survive', 'breathing', 'Still Breathing', 'easy', [{ id: 'min', kind: 'counter', what: 'mins', n: 30, text: 'Stay alive for 30 minutes in total' }], { crates: [box.med] }),
  S('survive', 'patched', 'Patched Up', 'easy', [{ id: 'band', kind: 'counter', what: 'bandages', n: 3, text: 'Use 3 bandages' }], { crates: [cr.common] }),
  S('survive', 'streak3', 'Lucky Streak', 'medium', [raid('Stay alive for 45 minutes in one go', { minTime: 2700 })], { crates: [cr.common] }),
  S('survive', 'untouched', 'Untouched', 'medium', [raid('Go 10 minutes without taking any damage', { noDamage: true, minTime: 600 })], { crates: [cr.rare] }),
  S('survive', 'pacifist', 'Pacifist', 'medium', [raid('Go 15 minutes without killing anyone', { noKills: true, minTime: 900 })], { crates: [cr.common] }),
  S('survive', 'close', 'Close Call', 'medium', [raid('Survive with less than 15 health', { maxHp: 14 })], { crates: [box.med] }),
  S('survive', 'tied', 'Tied Up', 'medium', [raid('Get tangled by a bolas and live through it', { tangled: true })], { crates: [cr.common] }),
  S('survive', 'veteran', 'Veteran', 'medium', [{ id: 'min', kind: 'counter', what: 'mins', n: 240, text: 'Stay alive for 4 hours in total' }], { stash: 3 }),
  S('survive', 'streak5', 'Hot Streak', 'hard', [raid('Stay alive for 90 minutes in one go', { minTime: 5400 })], { crates: [cr.rare] }),
  S('survive', 'ghost', 'Ghost', 'hard', [raid('Go 10 minutes without taking damage and without killing anyone', { noDamage: true, noKills: true, minTime: 600 })], { crates: [cr.rare] }),
  S('survive', 'untouchable', 'Untouchable', 'hard', [raid('Go 10 minutes without taking any damage', { noDamage: true, minTime: 600 }, 3)], { crates: [cr.rare] }),
  S('survive', 'shadow', 'Shadow', 'hard', [raid('Go 15 minutes without killing anyone', { noKills: true, minTime: 900 }, 3)], { stash: 3 }),
  S('survive', 'oldtimer', 'Old Timer', 'hard', [{ id: 'min', kind: 'counter', what: 'mins', n: 480, text: 'Stay alive for 8 hours in total' }], { crates: [cr.leg] }),
  S('survive', 'streak10', 'Iron Will', 'vhard', [raid('Stay alive for 3 hours in one go', { minTime: 10800 })], { crates: [cr.leg] }),
  S('survive', 'streak20', 'Legend of the Wastes', 'vhard', [raid('Stay alive for 6 hours in one go', { minTime: 21600 })], { crates: [cr.leg] }),
  S('survive', 'centurion', 'Centurion', 'vhard', [{ id: 'min', kind: 'counter', what: 'mins', n: 960, text: 'Stay alive for 16 hours in total' }], { crates: [cr.leg] }),
  // ---- Scavenger hunter
  S('scav', 'k5', 'Pest Control', 'easy', [kill('scavenger', 5)], { crates: [box.ammo] }),
  S('scav', 'r5', 'Clean Sweep', 'medium', [kill('scavenger', 5, true)], { crates: [cr.common] }),
  S('scav', 'k15', 'Exterminator', 'easy', [kill('scavenger', 15)], { crates: [box.weapon] }),
  S('scav', 'r8', 'Rampage', 'hard', [kill('scavenger', 8, true)], { crates: [cr.rare] }),
  S('scav', 'k40', 'Wasteland Janitor', 'medium', [kill('scavenger', 40)], { stash: 3 }),
  S('scav', 'r12', 'Scav Storm', 'vhard', [kill('scavenger', 12, true)], { crates: [cr.leg] }),
  S('scav', 'k100', "Scavenger's Nightmare", 'hard', [kill('scavenger', 100)], { crates: [cr.leg] }),
  // ---- Bandit hunter
  S('bandit', 'k3', 'Outlaw Hunter', 'easy', [kill('bandit', 3)], { crates: [box.ammo] }),
  S('bandit', 'r3', 'Gang Breaker', 'medium', [kill('bandit', 3, true)], { crates: [cr.common] }),
  S('bandit', 'k10', 'Wanted Poster', 'medium', [kill('bandit', 10)], { crates: [box.weapon] }),
  S('bandit', 'r5', 'Showdown', 'hard', [kill('bandit', 5, true)], { crates: [cr.rare] }),
  S('bandit', 'k30', 'Sheriff', 'hard', [kill('bandit', 30)], { stash: 3 }),
  S('bandit', 'r8', 'Gang War', 'vhard', [kill('bandit', 8, true)], { crates: [cr.leg] }),
  S('bandit', 'k75', 'Bounty King', 'vhard', [kill('bandit', 75)], { crates: [cr.leg] }),
  // ---- Elite hunter
  S('elite', 'k1', 'Elite Down', 'medium', [kill('elite', 1)], { crates: [box.armor] }),
  S('elite', 'k3', 'Guard Breaker', 'medium', [kill('elite', 3)], { crates: [cr.rare] }),
  S('elite', 'r2', 'Double Tap', 'hard', [kill('elite', 2, true)], { crates: [cr.rare] }),
  S('elite', 'k10', 'Elite Slayer', 'hard', [kill('elite', 10)], { stash: 3 }),
  S('elite', 'r4', 'Royal Guard Down', 'vhard', [kill('elite', 4, true)], { crates: [cr.leg] }),
  S('elite', 'k25', 'Elite Nemesis', 'vhard', [kill('elite', 25)], { crates: [cr.leg] }),
  // ---- Combat
  S('combat', 'head5', 'Bullseye', 'medium', [{ id: 'kills', kind: 'kill', n: 5, head: true, text: 'Get 5 kills with a hit to the head' }], { crates: [box.ammo] }),
  S('combat', 'bow15', 'Bow Master', 'medium', [{ id: 'kills', kind: 'kill', n: 15, weapons: ['bow'], text: 'Get 15 kills with an Arrow Thrower' }], { crates: [box.weapon] }),
  S('combat', 'stone15', 'Rock Thrower', 'medium', [{ id: 'kills', kind: 'kill', n: 15, weapons: ['shooter'], text: 'Get 15 kills with a Stone Shooter' }], { crates: [box.weapon] }),
  S('combat', 'patrol', 'Road Block', 'medium', [{ id: 'kills', kind: 'kill', n: 6, patrol: true, text: 'Eliminate 6 road patrol members' }], { crates: [cr.common] }),
  S('combat', 'bolas10', 'Bola Master', 'medium', [{ id: 'tangles', kind: 'counter', what: 'tangles', n: 10, text: 'Tangle 10 enemies with a bolas' }], { crates: [box.ammo] }),
  S('combat', 'tangled5', 'Tangle & Take', 'hard', [{ id: 'kills', kind: 'kill', n: 5, tangled: true, text: 'Eliminate 5 enemies while they are tangled' }], { crates: [cr.rare] }),
  S('combat', 'long', 'Long Shot', 'hard', [{ id: 'kills', kind: 'kill', n: 1, weapons: ['bow', 'shooter'], minDist: 40, text: 'Get a kill with a shot from 40 m or more' }], { crates: [cr.rare] }),
  S('combat', 'head25', 'Headhunter', 'hard', [{ id: 'kills', kind: 'kill', n: 25, head: true, text: 'Get 25 kills with a hit to the head' }], { crates: [cr.leg] }),
  // ---- Boss hunter
  S('boss', 'mech3', 'Wrench Wrecker', 'medium', [tag('mechanic', 3, 'Eliminate The Mechanic 3 times')], { crates: [box.scrap] }),
  S('boss', 'cmd3', 'Chain of Command', 'medium', [tag('commander', 3, 'Eliminate The Commander 3 times')], { crates: [box.armor] }),
  S('boss', 'double', 'Double Trouble', 'hard', [raid('Eliminate The Mechanic and The Commander in one life', { tags: ['mechanic', 'commander'] })], { crates: [cr.rare] }),
  S('boss', 'fore3', "Foreman's Fall", 'hard', [tag('foreman', 3, 'Defeat The Foreman 3 times')], { crates: [cr.rare] }),
  S('boss', 'drain3', 'Drain Cleaner', 'hard', [tag(SEWER_TAGS.boss, 3, 'Defeat The Drainkeeper 3 times')], { crates: [cr.rare] }),
  S('boss', 'frost3', 'Cold Cuts', 'hard', [tag(FREEZER_TAGS.boss, 3, `Defeat ${FREEZER.bossName} in the Freezer 3 times`)], { crates: [cr.rare] }),
  S('boss', 'butch3', 'Meat Grinder', 'hard', [tag('butcher', 3, 'Eliminate The Butcher in the Mega Mart 3 times')], { crates: [cr.leg] }),
  S('boss', 'rush_f', 'Factory Rush', 'hard', [raid('Clear and leave the Abandoned Factory within 4 minutes', { dungeon: { id: 'factory', max: 240 } })], { crates: [cr.rare] }),
  S('boss', 'rush_s', 'Sewer Rush', 'hard', [raid('Clear and leave the Abandoned Sewers within 5 minutes', { dungeon: { id: 'sewers', max: 300 } })], { crates: [cr.rare] }),
  S('boss', 'rush_z', 'Freezer Rush', 'hard', [raid('Clear and leave the Abandoned Freezer within 5 minutes', { dungeon: { id: 'freezer', max: 300 } })], { crates: [cr.rare] }),
  S('boss', 'any10', 'Boss Slayer', 'hard', [{ id: 'kills', kind: 'kill', n: 10, tags: BOSS_TAGS, text: 'Eliminate 10 bosses (any)' }], { stash: 3 }),
  S('boss', 'clean', 'Clean Kill', 'vhard', [raid('Eliminate a boss while taking less than 25 damage in that life', { bossKill: true, maxDamage: 24 })], { crates: [cr.leg] }),
  S('boss', 'triple', 'Triple Threat', 'vhard', [raid('Eliminate The Mechanic, The Commander and The Butcher in one life', { tags: ['mechanic', 'commander', 'butcher'] })], { crates: [cr.leg] }),
  S('boss', 'any25', 'Boss Rush', 'vhard', [{ id: 'kills', kind: 'kill', n: 25, tags: BOSS_TAGS, text: 'Eliminate 25 bosses (any)' }], { crates: [cr.leg] }),
  // ---- Primitive warrior
  S('melee', 'axe1', 'First Swing', 'easy', [{ id: 'kills', kind: 'kill', n: 1, weapons: ['axe'], text: 'Eliminate an enemy with an axe' }], { crates: [box.weapon] }),
  S('melee', 'fist1', 'Bare Knuckles', 'medium', [{ id: 'kills', kind: 'kill', n: 1, weapons: ['fist'], text: 'Eliminate an enemy with your fists' }], { crates: [box.med] }),
  S('melee', 'axe10', 'Lumberjack', 'medium', [{ id: 'kills', kind: 'kill', n: 10, weapons: ['axe'], text: 'Eliminate 10 enemies with an axe' }], { crates: [cr.common] }),
  S('melee', 'brawl', 'Brawl Night', 'medium', [{ id: 'kills', kind: 'kill', n: 3, weapons: MELEE, oneRaid: true, text: 'Get 3 melee kills in one life' }], { crates: [cr.rare] }),
  S('melee', 'bandit5', 'Bandit Breaker', 'hard', [{ id: 'kills', kind: 'kill', n: 5, kinds: ['bandit'], weapons: MELEE, text: 'Eliminate 5 bandits in melee' }], { crates: [cr.rare] }),
  S('melee', 'elite3', 'Elite Crusher', 'hard', [{ id: 'kills', kind: 'kill', n: 3, kinds: ['elite'], weapons: MELEE, text: 'Eliminate 3 elite guards in melee' }], { crates: [cr.rare] }),
  S('melee', 'hammer10', 'Hammer Time', 'hard', [{ id: 'kills', kind: 'kill', n: 10, weapons: ['hammer'], text: 'Eliminate 10 enemies with a heavy hammer' }], { crates: [cr.rare] }),
  S('melee', 'stoneage', 'Stone Age', 'hard', [raid('Get 5 melee kills in one life without firing a shot', { noShots: true, kills: { n: 5, weapons: MELEE } })], { crates: [cr.leg] }),
  ...(['mechanic', 'commander', 'foreman', SEWER_TAGS.boss, FREEZER_TAGS.boss, 'butcher'] as const).map((t, i) =>
    S('melee', `old_${t}`, i === 5 ? 'Primitive Warrior' : `Old School: ${BOSSN[t].replace(/ \(.*\)/, '')}`, i < 2 ? 'hard' : 'vhard',
      [{ id: 'kills', kind: 'kill', n: 1, tags: [t], pureMelee: true, text: `Eliminate ${BOSSN[t]} with melee only` }],
      { crates: i < 2 ? [cr.rare] : i === 5 ? [cr.leg, box.weapon] : [cr.leg] })),
  // ---- Collector
  S('collect', 'helm5', 'Hat Rack', 'easy', [col('Find and bring home 5 helmets', { cats: ['helmet'], n: 5 })], { crates: [box.armor] }),
  S('collect', 'armor5', 'Armory', 'easy', [col('Find and bring home 5 body armours', { cats: ['armor'], n: 5 })], { crates: [cr.common] }),
  S('collect', 'weap5', 'Arsenal', 'easy', [col('Find and bring home 5 weapons', { cats: ['weapon'], n: 5 })], { crates: [box.weapon] }),
  S('collect', 'scrap20', 'Scrap Dealer', 'easy', [{ id: 'scrap', kind: 'lobby', what: 'scrap', n: 20, text: 'Get 20 scrap parts by scrapping gear' }], { crates: [box.scrap] }),
  S('collect', 'medic', 'Field Medic', 'easy', [{ id: 'bandages', kind: 'counter', what: 'bandages', n: 10, text: 'Use 10 bandages' }], { crates: [box.med] }),
  S('collect', 'unc10', 'Upgrade', 'medium', [col('Find and bring home 10 Uncommon items', { rarities: ['uncommon'], n: 10 })], { crates: [cr.common] }),
  S('collect', 'craft10', 'Tinkerer', 'medium', [{ id: 'craft', kind: 'lobby', what: 'craft', n: 10, text: 'Make 10 things at the workbench' }], { crates: [box.ammo] }),
  S('collect', 'rare5', 'Shiny', 'medium', [col('Find and bring home 5 Rare items', { rarities: ['rare'], n: 5 })], { crates: [cr.rare] }),
  S('collect', 'kit', 'Full Kit', 'medium', [raid('Find a helmet, body armour and 2 weapons in one life', { found: [{ cats: ['helmet'], n: 1 }, { cats: ['armor'], n: 1 }, { cats: ['weapon'], n: 2 }] })], { crates: [box.armor] }),
  S('collect', 'packed', 'Packed', 'medium', [raid('Fill every slot of your backpack', { fullPack: true })], { stash: 3 }),
  S('collect', 'epic3', 'Purple Haze', 'hard', [col('Find 3 Epic items', { rarities: ['epic'], n: 3 })], { crates: [cr.rare] }),
  S('collect', 'steel', 'Steel Set', 'hard', [raid('Find a steel helmet and steel body armour in one life', { found: [{ cats: ['helmet'], materials: ['steel'], n: 1 }, { cats: ['armor'], materials: ['steel'], n: 1 }] })], { crates: [cr.rare] }),
  S('collect', 'hoard', 'Hoarder', 'hard', [col('Find 3 Rare or better items in one life', { rarities: ['rare', 'epic', 'legendary'], n: 3, oneRaid: true })], { crates: [cr.rare] }),
  S('collect', 'thirty', 'Treasure Hunter', 'hard', [col('Find and bring home 30 weapons or armour pieces', { cats: ['weapon', 'armor', 'helmet'], n: 30 })], { stash: 3 }),
  S('collect', 'leg1', 'Golden Find', 'vhard', [col('Find and bring home a Legendary item', { rarities: ['legendary'], n: 1 })], { crates: [cr.leg] }),
  S('collect', 'leg3', 'Legends', 'vhard', [col('Find and bring home 3 Legendary items', { rarities: ['legendary'], n: 3 })], { crates: [cr.leg] }),
  // ---- Courier: these items only appear in raids while the task is active (QUEST_ITEMS says where)
  S('courier', 'receipt', 'Receipt Run', 'easy', [col('Find the till receipt roll in the Mega Mart', { defs: ['q_receipt'], n: 1 })], { crates: [cr.common] }),
  S('courier', 'logbook', 'Logbook', 'easy', [col("Find the petrol station's logbook", { defs: ['q_logbook'], n: 1 })], { crates: [box.ammo] }),
  S('courier', 'photo', 'Old Photograph', 'easy', [col('Find the old photograph in the Central Park', { defs: ['q_photo'], n: 1 })], { crates: [box.med] }),
  S('courier', 'plugs', 'Spark Plugs', 'medium', [col('Find 3 spark plugs in the Repair Garage in one life', { defs: ['q_plug'], n: 3, oneRaid: true })], { crates: [box.scrap] }),
  S('courier', 'manifest', 'Delivery Manifest', 'medium', [col('Find the delivery manifest in a warehouse', { defs: ['q_manifest'], n: 1 })], { crates: [cr.common] }),
  S('courier', 'blueprint', 'Blueprint Tube', 'medium', [col('Find the blueprint tube in the Construction Site', { defs: ['q_blueprint'], n: 1 })], { crates: [cr.common] }),
  S('courier', 'tags', 'Dog Tags', 'hard', [col('Find 3 dog tags in the Military Base in one life', { defs: ['q_dogtag'], n: 3, oneRaid: true })], { crates: [box.armor] }),
  S('courier', 'crystals', 'Alien Samples', 'medium', [col('Find 2 alien crystal shards at the UFO crash in one life', { defs: ['q_crystal'], n: 2, oneRaid: true })], { crates: [cr.rare] }),
  S('courier', 'usb', 'Evidence', 'medium', [col("Find the FBI's USB stick at the UFO crash", { defs: ['q_usb'], n: 1 })], { crates: [cr.rare] }),
  S('courier', 'blackbox', 'Black Box', 'medium', [col("Find the helicopter's flight recorder", { defs: ['q_blackbox'], n: 1 })], { crates: [cr.rare] }),
  S('courier', 'hot', 'Hot Package', 'hard', [raid('Bring the sealed package to your base within 6 minutes of picking it up', { hot: 360 })], { crates: [cr.rare] }),
  S('courier', 'dungeon', 'Dungeon Parts', 'hard', [col('Find a fuse in the Abandoned Factory', { defs: ['q_fuse'], n: 1 }, 'fuse'), col('Find a valve wheel in the Abandoned Sewers', { defs: ['q_valve'], n: 1 }, 'valve'), col('Find a meat tag in the Abandoned Freezer', { defs: ['q_meattag'], n: 1 }, 'tag')], { crates: [cr.leg] }),
  S('courier', 'radio', 'Radio Parts', 'vhard', [col('Find 5 radio parts in one life (they lie in 5 different places)', { defs: ['q_radio'], n: 5, oneRaid: true })], { crates: [cr.leg] }),
  S('courier', 'signal', 'The Signal', 'vhard', [raid('Bring 5 radio parts to your base', { found: [{ defs: ['q_radio'], n: 5 }], events: ['home'] })], { crates: [cr.leg], stash: 5 }),
];

/** Courier items: where each one is placed while its task is active (area ids, 'any', or 'dungeon:<id>'). */
export const QUEST_ITEMS: Record<string, { where: string[]; n: number; spread?: boolean }> = {
  q_receipt: { where: ['megamart'], n: 1 }, q_logbook: { where: ['petrol'], n: 1 }, q_photo: { where: ['park'], n: 1 },
  q_plug: { where: ['garage'], n: 3 }, q_manifest: { where: ['depot1', 'depot2'], n: 1 }, q_blueprint: { where: ['construction'], n: 1 },
  q_dogtag: { where: ['military'], n: 3 }, q_crystal: { where: ['petrol'], n: 2 }, q_usb: { where: ['petrol'], n: 1 }, q_blackbox: { where: ['heli'], n: 1 },
  q_package: { where: ['any'], n: 1 }, q_fuse: { where: ['dungeon:factory'], n: 1 }, q_valve: { where: ['dungeon:sewers'], n: 1 }, q_meattag: { where: ['dungeon:freezer'], n: 1 },
  q_radio: { where: ['megamart', 'garage', 'military', 'construction', 'depot1', 'depot2', 'park', 'rec', 'heli'], n: 5, spread: true },
};
export interface QuestSpawn { def: string; n: number; where: string[]; spread?: boolean }

export const TASKS: TaskDef[] = [...STORY.map((t): TaskDef => ({ ...t, line: 'story', diff: 'story' })), ...SIDE];
export const taskById = (id: string) => TASKS.find((t) => t.id === id);
export const lineTasks = (line: LineId) => TASKS.filter((t) => t.line === line);
const claimedSum = (s: { claimed: string[] }, k: 'stash' | 'pack') => s.claimed.reduce((a, id) => a + (taskById(id)?.reward[k] ?? 0), 0);
/** Every stash slot the tasks can give (v1.196.0: side lines add more). */
/** v1.199.0 (Dainis): the stash stops at 50 slots. Story chapter one gives the 30 extra slots; every stash reward
 *  after that (later story + all side tasks) is paid in repair kits instead (5 slots → 2 kits, fewer → 1). */
export const STASH_CAP = 50;
{
  let sum = STASH_START;
  for (const t of TASKS) {
    const n = t.reward.stash ?? 0;
    if (!n) continue;
    if (t.line === 'story' && sum + n <= STASH_CAP) { sum += n; continue; }
    delete t.reward.stash;
    t.reward.crates = [...(t.reward.crates ?? []), ...Array(n >= 5 ? 2 : 1).fill('repair_kit')];
  }
}
export const STASH_MAX = STASH_START + TASKS.reduce((a, t) => a + (t.reward.stash ?? 0), 0);
/** Stash size earned so far: 20 + the claimed stash rewards. */
export const stashSizeOf = (s: { claimed: string[] }) => Math.min(STASH_MAX, STASH_START + claimedSum(s, 'stash'));
/** Backpack size earned so far: 10 + the claimed backpack rewards (max 20). */
export const packSizeOf = (s: { claimed: string[] }) => Math.min(PACK_MAX, PACK_START + claimedSum(s, 'pack'));
/** Names of the recipes a story task can teach (v1.219.0). */
export const RECIPE_NAME: Record<string, string> = { crowbar: 'Crowbar', metal_cutter: 'Metal Cutter', sentry: 'Sentry' };
export const objTarget = (o: Objective) => ('n' in o && typeof o.n === 'number' ? o.n : 1);
export const rewardText = (r: Reward) => [
  ...(r.stash && !REWARD_VIEW.noStash ? [`+${r.stash} stash slots`] : []),
  ...(r.pack && !REWARD_VIEW.noStash ? [`+${r.pack} backpack slots`] : []),
  ...(r.recipes ?? []).map((x) => `Recipe: ${RECIPE_NAME[x] ?? x}`),
  ...[...new Set(r.crates ?? [])].map((c) => { const k = (r.crates ?? []).filter((x) => x === c).length; return k > 1 ? `${k}× ${ITEMS[c].name}` : ITEMS[c].name; }),
].join(' · ');
export const taskXp = (t: TaskDef) => DIFF_XP[t.diff];
/** v1.220.0: set by the game (no stash) so reward texts leave out stash / backpack slots. */
export const REWARD_VIEW = { noStash: false };

// ---- Saved state ---------------------------------------------------------------------------
export interface TaskState {
  /** Completed task ids (in order). */
  done: string[];
  /** Completed tasks whose reward was claimed. */
  claimed: string[];
  /** Confirmed objective progress, key `${taskId}.${objectiveId}`. */
  progress: Record<string, number>;
  /** Stash slots added by task rewards (on top of the start size). */
  stashBonus: number;
  /** v1.196.0: extractions in a row without dying (a lost raid sets it to 0). */
  streak?: number;
  /** v1.196.0: XP from raids (extractions, kills, bosses) on top of the task XP. */
  raidXp?: number;
}
export const newTaskState = (): TaskState => ({ done: [], claimed: [], progress: {}, stashBonus: 0, streak: 0, raidXp: 0 });

/** The active task of one line (its first task not done). */
export const activeIn = (s: TaskState, line: LineId) => TASKS.find((t) => t.line === line && !s.done.includes(t.id)) ?? null;
/** The active STORY task (older callers). */
export const activeTask = (s: TaskState) => activeIn(s, 'story');
/** Every line's active task (story first). */
export const activeTasks = (s: TaskState) => LINES.map((l) => activeIn(s, l.id)).filter((t): t is TaskDef => !!t);
export const claimable = (s: TaskState) => TASKS.filter((t) => s.done.includes(t.id) && !s.claimed.includes(t.id));
export const progressOf = (s: TaskState, t: TaskDef, o: Objective) => Math.min(objTarget(o), s.progress[`${t.id}.${o.id}`] ?? 0);
export const taskComplete = (s: TaskState, t: TaskDef) => t.objectives.every((o) => progressOf(s, t, o) >= objTarget(o));

// ---- Player level (v1.159.0; v1.196.0 = XP by difficulty, no cap) -------------------------------
// Tasks give XP by difficulty (DIFF_XP), raids give a little too (RAID_XP). Level L → L+1 costs 100 + 25·(L−1) XP,
// so each level is slower than the one before. There is no top level.
export const LEVEL_MAX = Infinity;
/** Total XP needed to REACH level L (level 1 = 0). */
export const xpForLevel = (L: number) => (L - 1) * 100 + (25 * (L - 1) * (L - 2)) / 2;
export interface LevelInfo { level: number; xp: number; into: number; need: number; max: boolean }
export function xpOf(s: TaskState): number {
  return s.done.reduce((a, id) => a + (taskById(id) ? taskXp(taskById(id)!) : 0), 0) + (s.raidXp ?? 0);
}
export function levelOf(xp: number): LevelInfo {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  const base = xpForLevel(level);
  return { level, xp, into: xp - base, need: xpForLevel(level + 1) - base, max: false };
}
export const levelInfo = (s: TaskState) => levelOf(xpOf(s));

// ---- Raid facts ----------------------------------------------------------------------------
export interface KillFact { /** v1.224.0 seconds into this life */ t?: number; kind: string; tag?: string; w?: WeaponClass; head?: boolean; dist?: number; tangled?: boolean; patrol?: boolean; pure?: boolean }
/** What happened in one life (only applied when the player extracted). Missing numbers = unknown (tests that need them fail). */
export interface RaidFacts {
  /** Area ids entered. */
  visited: string[];
  /** Enemies this player killed. */
  kills: KillFact[];
  /** Item uids the player brought INTO the raid (not "found"). */
  broughtIn: string[];
  /** Moments: 'clue:factory', 'entrance:factory', 'enter:factory', 'extract:factory', 'storage', 'roof:megamart', 'exitType:bunker'… */
  events?: string[];
  /** v1.196.0 */
  exit?: string; exitType?: string;
  /** seconds into the main raid at extraction / seconds left */ time?: number; left?: number;
  /** health at the end, damage taken, shots fired */ hp?: number; damage?: number; shots?: number;
  /** counters: 'tangles' (enemies you tangled), 'bandages' (used) */ counts?: Record<string, number>;
  tangled?: boolean;
  /** a dungeon left: which one and how long it took */ dg?: { id: string; t: number };
  /** v1.224.0 (no camp, no exits): `time` = seconds alive in this life; when (in life seconds) you were last hurt,
   *  last killed someone, last fired a shot — for "go N minutes without …" tests */
  hurtAt?: number; killAt?: number; shotAt?: number;
  /** seconds from picking up the hot package to the extraction */ hot?: number;
}

/** Equipment found during the raid and carried out: not brought in, not from a reward crate (+ tools and courier items). */
export function foundItems(inv: Inventory, broughtIn: string[]): ItemStack[] {
  const inn = new Set(broughtIn);
  const all = [...inv.backpack, ...EQUIP_SLOTS.map((s) => inv.equip[s])];
  // a permanent tool (Ice Pick) is never brought in as an item (it rides along as kit.perma), so one in the bag was found
  return all.filter((s): s is ItemStack => !!s && !s.crate && ((!!s.uid && !!s.stats && !inn.has(s.uid)) || ['tool', 'quest'].includes(ITEMS[s.def].category)));
}
const matchItem = (s: ItemStack, q: { defs?: string[]; cats?: string[]; tier?: TierId; rarities?: Rarity[]; materials?: string[] }) =>
  (!q.defs || q.defs.includes(s.def)) && (!q.cats || q.cats.includes(ITEMS[s.def].category)) && (!q.tier || tierOf(rarityOf(s)) === q.tier)
  && (!q.rarities || q.rarities.includes(rarityOf(s))) && (!q.materials || q.materials.includes(ITEMS[s.def].material ?? ''));
const countItems = (found: ItemStack[], q: Parameters<typeof matchItem>[1]) => found.filter((s) => matchItem(s, q)).reduce((a, s) => a + s.qty, 0);
const isBossKill = (k: KillFact) => k.kind === 'boss' || k.kind === 'miniboss' || (!!k.tag && BOSS_TAGS.includes(k.tag));
export function killMatches(k: KillFact, f: KillFilter): boolean {
  if (f.kinds || f.tags) { if (!((f.kinds && f.kinds.includes(k.kind) && !isBossKill(k)) || (f.tags && !!k.tag && f.tags.includes(k.tag)))) return false; }
  if (f.weapons && !(k.w && f.weapons.includes(k.w))) return false;
  if (f.head && !k.head) return false;
  if (f.minDist && !((k.dist ?? 0) >= f.minDist)) return false;
  if (f.tangled && !k.tangled) return false;
  if (f.patrol && !k.patrol) return false;
  if (f.pureMelee && !k.pure) return false;
  return true;
}
/** Does one raid pass a test? */
export function passes(t: RaidTest, f: RaidFacts, inv: Inventory, found: ItemStack[], w = 0): boolean {
  const ev = f.events ?? [];
  // v1.224.0: "for N minutes without …" = measured from the window start: the last time this goal paid out (w), the
  // last hit taken / kill / shot (when the goal forbids it)
  let from = w;
  if (t.noDamage) from = Math.max(from, (f.hurtAt ?? -1) + 1e-6);
  if (t.noKills) from = Math.max(from, (f.killAt ?? -1) + 1e-6);
  if (t.noShots) from = Math.max(from, (f.shotAt ?? -1) + 1e-6);
  const kills = f.kills.filter((k) => (k.t ?? 0) >= from || from <= 0);
  if (t.maxTime !== undefined && !(f.time !== undefined && !f.dg && f.time <= t.maxTime)) return false;
  if (t.minTime !== undefined) { if (!(f.time !== undefined && f.time - Math.max(0, from) >= t.minTime)) return false; }
  else {
    if (t.noDamage && (f.damage ?? 0) !== 0) return false;
    if (t.noKills && f.kills.length) return false;
    if (t.noShots && (f.shots ?? 0) !== 0) return false;
  }
  if (t.maxHp !== undefined && !(f.hp !== undefined && f.hp <= t.maxHp)) return false;
  if (t.maxDamage !== undefined && !(f.damage !== undefined && f.damage <= t.maxDamage)) return false;
  if (t.bandages && !((f.counts?.bandages ?? 0) >= t.bandages)) return false;
  if (t.tangled && !f.tangled) return false;
  if (t.fullPack && !(inv.backpack.length > 0 && inv.backpack.every(Boolean))) return false;
  if (t.areasN && f.visited.length < t.areasN) return false;
  if (t.areas && !t.areas.every((a) => f.visited.includes(a))) return false;
  if (t.events && !t.events.every((e) => ev.includes(e))) return false;
  if (t.tags && !t.tags.every((g) => f.kills.some((k) => k.tag === g))) return false;
  if (t.bossKill && !f.kills.some(isBossKill)) return false;
  if (t.kills && kills.filter((k) => killMatches(k, t.kills!)).length < t.kills.n) return false;
  if (t.found && !t.found.every((q) => countItems(found, q) >= q.n)) return false;
  if (t.dungeon && !(f.dg && f.dg.id === t.dungeon.id && ev.includes(`extract:${t.dungeon.id}`) && f.dg.t <= t.dungeon.max)) return false;
  if (t.hot !== undefined && !(f.hot !== undefined && f.hot <= t.hot && countItems(found, { defs: ['q_package'] }) > 0)) return false;
  return true;
}

/** How much this raid adds to one objective; `best` = the objective keeps the best single raid instead of adding up. */
function objCount(o: Objective, f: RaidFacts, found: ItemStack[], inv: Inventory, s: TaskState): { add: number; best?: boolean } {
  switch (o.kind) {
    case 'extract': return { add: 1 };
    case 'visit': return { add: f.visited.includes(o.area) ? 1 : 0 };
    case 'kill': { const n = f.kills.filter((k) => killMatches(k, o)).length; return o.oneRaid ? { add: n >= o.n ? o.n : n, best: true } : { add: n }; }
    case 'killTag': return { add: o.n ? f.kills.filter((k) => k.tag === o.tag).length : f.kills.some((k) => k.tag === o.tag) ? 1 : 0 };
    case 'event': return { add: (f.events ?? []).includes(o.event) ? 1 : 0 };
    case 'collect': {
      if (!o.count) return { add: found.some((x) => matchItem(x, o)) ? 1 : 0 };
      const n = countItems(found, o);
      return o.oneRaid ? { add: n, best: true } : { add: n };
    }
    case 'raid': return { add: passes(o.test, f, inv, found) ? 1 : 0 };
    case 'counter': return { add: f.counts?.[o.what] ?? 0 };
    case 'streak': return { add: s.streak ?? 0, best: true };
    case 'lobby': return { add: 0 };
    case 'live': return { add: 0 }; // counted the moment it happens (applyLive)
    case 'finish': return { add: 1 }; // checked in applyRaid: only once everything else is done
  }
}

export interface TaskNews { lines: string[]; completed: string[]; /** XP before → after this raid. */ xp?: [number, number] }

/** Push progress into one task; returns true if the task got completed. */
function bump(s: TaskState, t: TaskDef, news: TaskNews, get: (o: Objective) => { add: number; best?: boolean }) {
  for (const o of t.objectives) {
    const before = progressOf(s, t, o), n = objTarget(o);
    if (before >= n) continue;
    if (o.kind === 'finish' && !t.objectives.every((x) => x === o || progressOf(s, t, x) >= objTarget(x))) continue;
    const { add, best } = get(o);
    if (!add) continue;
    const after = Math.min(n, best ? Math.max(before, add) : before + add);
    if (after <= before) continue;
    s.progress[`${t.id}.${o.id}`] = after;
    news.lines.push(`${t.title}: ${o.text}${n > 1 ? ` ${after}/${n}` : ''}${after >= n ? ' ✓' : ''}`);
  }
  if (!taskComplete(s, t)) return false;
  s.done.push(t.id);
  news.completed.push(t.title);
  return true;
}

/**
 * Apply an EXTRACTED raid to the task state. Every line's active task takes the raid's facts; a completed task's
 * next task gets the same facts too (one raid can finish several tasks of a line).
 */
export function applyRaid(prev: TaskState, f: RaidFacts, inv: Inventory): { state: TaskState; news: TaskNews } {
  const s: TaskState = { ...newTaskState(), ...JSON.parse(JSON.stringify(prev)) };
  s.streak = (s.streak ?? 0) + 1;
  s.raidXp = (s.raidXp ?? 0) + RAID_XP.extract + f.kills.reduce((a, k) => a + (isBossKill(k) ? RAID_XP.boss : RAID_XP.kill), 0);
  const found = foundItems(inv, f.broughtIn);
  const news: TaskNews = { lines: [], completed: [] };
  for (const line of LINES) {
    const startId = activeIn(prev, line.id)?.id;
    for (let guard = 0; guard < TASKS.length; guard++) {
      const t = activeIn(s, line.id);
      if (!t) break;
      if (t.fresh && t.id !== startId) break; // became active during this raid: progress starts next raid
      if (!bump(s, t, news, (o) => objCount(o, f, found, inv, s))) break;
    }
  }
  news.xp = [xpOf({ ...newTaskState(), ...prev }), xpOf(s)];
  return { state: s, news };
}
// ---- v1.224.0 LIVE PROGRESS (Dainis: "the camp doesn't exist, there are no extractions"): a life's facts are counted
// every autosave (20 s) / Save & exit / death. `Sent` remembers what was already counted this life, so nothing counts
// twice; "in one life" goals use the whole life; "for N minutes without …" goals pay out again only after a new window.
export interface Sent { kills: number; visited: string[]; events: string[]; counts: Record<string, number>; found: string[]; raid: Record<string, number> }
export const newSent = (): Sent => ({ kills: 0, visited: [], events: [], counts: {}, found: [], raid: {} });
const foundKey = (x: ItemStack) => x.uid ?? `def:${x.def}`;
export function applyProgress(prev: TaskState, f: RaidFacts, inv: Inventory, sent: Sent): { state: TaskState; news: TaskNews; sent: Sent } {
  const s: TaskState = { ...newTaskState(), ...JSON.parse(JSON.stringify(prev)) };
  const sent2: Sent = JSON.parse(JSON.stringify(sent));
  const counts: Record<string, number> = {};
  for (const [k, v] of Object.entries(f.counts ?? {})) { const dv = v - (sent.counts[k] ?? 0); if (dv > 0) counts[k] = dv; }
  const d: RaidFacts = { ...f, kills: f.kills.slice(sent.kills), visited: f.visited.filter((a) => !sent.visited.includes(a)),
    events: (f.events ?? []).filter((e) => !sent.events.includes(e)), counts };
  const foundAll = foundItems(inv, f.broughtIn);
  const foundD = foundAll.filter((x) => !sent.found.includes(foundKey(x)));
  s.raidXp = (s.raidXp ?? 0) + d.kills.reduce((a, k) => a + (isBossKill(k) ? RAID_XP.boss : RAID_XP.kill), 0);
  const news: TaskNews = { lines: [], completed: [] };
  const get = (t: TaskDef, o: Objective): { add: number; best?: boolean } => {
    switch (o.kind) {
      case 'raid': {
        const key = `${t.id}.${o.id}`;
        if (!passes(o.test, f, inv, foundAll, sent2.raid[key] ?? 0)) return { add: 0 };
        sent2.raid[key] = (f.time ?? 0) + 1e-3; return { add: 1 };
      }
      case 'kill': if (o.oneRaid) return objCount(o, f, foundAll, inv, s); break;
      case 'collect': if (o.oneRaid) return objCount(o, f, foundAll, inv, s); break;
      case 'extract': case 'streak': case 'finish': return { add: 0 };
    }
    return objCount(o, d, foundD, inv, s);
  };
  for (const line of LINES) {
    const startId = activeIn(prev, line.id)?.id;
    for (let guard = 0; guard < TASKS.length; guard++) {
      const t = activeIn(s, line.id);
      if (!t) break;
      if (t.fresh && t.id !== startId) break;
      if (!bump(s, t, news, (o) => get(t, o))) break;
    }
  }
  sent2.kills = f.kills.length; sent2.visited = [...f.visited]; sent2.events = [...(f.events ?? [])]; sent2.counts = { ...(f.counts ?? {}) };
  for (const x of foundD) sent2.found.push(foundKey(x));
  news.xp = [xpOf({ ...newTaskState(), ...prev }), xpOf(s)];
  return { state: s, news, sent: sent2 };
}

/** v1.219.0: something happened in a raid that 'live' objectives count straight away (building, breaking in). */
export function applyLive(prev: TaskState, event: string, n = 1): { state: TaskState; news: TaskNews } {
  const s: TaskState = { ...newTaskState(), ...JSON.parse(JSON.stringify(prev)) };
  const news: TaskNews = { lines: [], completed: [] };
  for (const line of LINES) {
    const t = activeIn(s, line.id);
    if (!t || !t.objectives.some((o) => o.kind === 'live' && o.event === event)) continue;
    bump(s, t, news, (o) => ({ add: o.kind === 'live' && o.event === event ? n : 0 }));
  }
  return { state: s, news };
}
/** A lost raid (dead / MIA / left): the extraction streak starts again. */
export function failRaid(prev: TaskState): TaskState { return { ...newTaskState(), ...prev, streak: 0 }; }
/** Something done in the stash (scrapping, crafting) for 'lobby' objectives. */
export function applyLobby(prev: TaskState, what: 'scrap' | 'craft', n: number): TaskState {
  if (!n) return prev;
  const s: TaskState = { ...newTaskState(), ...JSON.parse(JSON.stringify(prev)) };
  const news: TaskNews = { lines: [], completed: [] };
  for (const line of LINES) {
    for (let guard = 0; guard < TASKS.length; guard++) {
      const t = activeIn(s, line.id);
      if (!t || !t.objectives.some((o) => o.kind === 'lobby' && o.what === what)) break;
      if (!bump(s, t, news, (o) => ({ add: o.kind === 'lobby' && o.what === what ? n : 0 }))) break;
      n = 0; // the amount counts for one task only
    }
  }
  return s;
}
/** Courier items to place in the next raid (from the active Courier task). */
export function questSpawns(s: TaskState): QuestSpawn[] {
  const t = activeIn(s, 'courier');
  if (!t) return [];
  const defs = new Set<string>();
  for (const o of t.objectives) {
    if (progressOf(s, t, o) >= objTarget(o)) continue; // already carried out
    if (o.kind === 'collect') (o.defs ?? []).forEach((d) => defs.add(d));
    if (o.kind === 'raid') { (o.test.found ?? []).forEach((q) => (q.defs ?? []).forEach((d) => defs.add(d))); if (o.test.hot !== undefined) defs.add('q_package'); }
  }
  return [...defs].filter((d) => QUEST_ITEMS[d])
    .map((d) => ({ def: d, ...QUEST_ITEMS[d] }));
}

// ---- In-raid preview (provisional progress, shown as notifications) -------------------------
export { areaAt } from '../sim/areas';

/**
 * Follows one raid for the local player: collects facts and reports objectives that would be completed
 * (or advanced) if the player extracts now. Nothing here is saved; the profile only changes on extraction.
 */
export class RaidTracker {
  facts: RaidFacts;
  /** v1.224.0: what was already counted in this life */
  sent: Sent = newSent();
  private shown = new Set<string>();
  private minAcc = 0;
  constructor(public state: TaskState, broughtIn: string[]) { this.facts = { visited: [], kills: [], broughtIn, events: [], damage: 0, shots: 0, counts: {}, time: 0 }; }
  /** time alive in this life (and whole minutes for 'mins' goals) */
  tick(dt: number) { this.facts.time = (this.facts.time ?? 0) + dt; if ((this.minAcc += dt) >= 60) { this.minAcc -= 60; this.count('mins'); } }
  hurt(n: number) { this.facts.damage = (this.facts.damage ?? 0) + n; this.facts.hurtAt = this.facts.time ?? 0; }
  shot() { this.facts.shots = (this.facts.shots ?? 0) + 1; this.facts.shotAt = this.facts.time ?? 0; }
  /** Count this life's progress now (autosave, Save & exit, death). Returns the new task state + news. */
  commit(inv: Inventory) { const r = applyProgress(this.state, this.facts, inv, this.sent); this.sent = r.sent; this.state = r.state; return r; }

  visit(area: string | null) { if (area && !this.facts.visited.includes(area)) { this.facts.visited.push(area); return true; } return false; }
  kill(kind: string, tag?: string, more: Omit<KillFact, 'kind' | 'tag'> = {}) { const t = this.facts.time ?? 0; this.facts.kills.push({ kind, ...(tag ? { tag } : {}), ...more, t }); this.facts.killAt = t; }
  /** A story moment (v1.162.0). */
  event(e: string) { const ev = (this.facts.events ??= []); if (ev.includes(e)) return false; ev.push(e); return true; }
  count(what: string, n = 1) { const c = (this.facts.counts ??= {}); c[what] = (c[what] ?? 0) + n; }

  /** v1.173.0: the task to show in the raid (story first, else the side task moving most) + the other tasks moving this raid. */
  view(inv: Inventory): { id: string; title: string; done: boolean; rows: { text: string; now: number; n: number; extract: boolean }[]; more?: string[] } | null {
    const preview = applyProgress(this.state, this.facts, inv, this.sent);
    const act = activeTasks(this.state);
    const moving = act.filter((t) => preview.state.done.includes(t.id) || t.objectives.some((o) => progressOf(preview.state, t, o) > progressOf(this.state, t, o)));
    const t = act.find((x) => x.line === 'story') ?? moving[0] ?? act[0];
    if (!t) return null;
    const fin = preview.state.done.includes(t.id);
    const rows = t.objectives.map((o) => { const n = objTarget(o);
      return { text: o.text, n, extract: o.kind === 'extract' || o.kind === 'finish' || o.kind === 'streak', now: fin ? n : Math.max(progressOf(this.state, t, o), progressOf(preview.state, t, o)) }; });
    // extract / finish steps only count after you get out — show them open until then
    for (const r of rows) if (r.extract) r.now = 0;
    const more = moving.filter((x) => x.id !== t.id).map((x) => x.title);
    return { id: t.id, title: t.title, done: rows.every((r) => r.extract || r.now >= r.n), rows, ...(more.length ? { more } : {}) };
  }

  /** New provisional messages since the last call (each objective step is announced once). */
  check(inv: Inventory): string[] {
    const preview = applyProgress(this.state, this.facts, inv, this.sent);
    const out: string[] = [];
    for (const t of activeTasks(this.state)) for (const o of t.objectives) {
      const n = objTarget(o), was = progressOf(this.state, t, o);
      const now = progressOf(preview.state, t, o) || (preview.state.done.includes(t.id) ? n : 0);
      if (o.kind === 'extract' || o.kind === 'streak' || o.kind === 'finish' || now <= was) continue;
      const key = `${t.id}.${o.id}:${now}`;
      if (this.shown.has(key)) continue;
      this.shown.add(key);
      out.push(now >= n ? `✓ ${o.text}${n > 1 ? ` ${n}/${n}` : ''}` : `${o.text} ${now}/${n}`);
    }
    return out;
  }
}
