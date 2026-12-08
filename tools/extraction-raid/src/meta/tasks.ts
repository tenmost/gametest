// Task system (v1.158.0): story chapters of main tasks with objectives and rewards.
// Pure data + pure functions (server-portable, like economy.ts). Add a chapter = add entries to CHAPTERS / TASKS;
// add a new kind of objective = one case in `objCount` (and, if it needs a new raid fact, a field in RaidFacts).
//
// Rules: one main task is active at a time (the first one not completed). Progress from a raid only counts when
// the player EXTRACTS; dying / MIA / leaving throws that raid's progress away (earlier confirmed progress stays).
// A completed task waits for "Claim reward"; the next task becomes active straight away. Rewards are never given twice.
import type { ItemStack, Rarity } from '../sim/items';
import { ITEMS, rarityOf } from '../sim/items';
import type { MapData as RaidMap } from '../sim/mapData';
import { SEWERS, SEWER_TAGS } from '../sim/sewers';
import { FREEZER, FREEZER_TAGS } from '../sim/freezer';
import { BACKPACK_SIZE, EQUIP_SLOTS, type Inventory } from '../sim/inventory';

// ---- Configurable balance ------------------------------------------------------------------
/** Stash: every player starts with 20 slots (2 rows of 10); task rewards add +5 at a time up to 50 (v1.160.0). */
export const STASH_START = 20;
export const STASH_MAX = 78; // 50 from Chapter One + 4 Factory Clue (v1.162.0) + 4 Heavy Metal (v1.164.0) + 5 Sewer Clue + 5 Beneath the Streets (v1.165.0) + 5 Frozen Secrets + 5 Frozen Warrior (v1.176.0)
/** Backpack (raid bag): level 1 starts with 10 slots; tasks open +5 up to the full 20 (= BACKPACK_SIZE). */
export const PACK_START = 10;
export const PACK_MAX = BACKPACK_SIZE;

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

/** Areas players can discover (entering the area during a raid). */
export const AREAS: { id: string; name: string }[] = [
  { id: 'megamart', name: 'Mega Mart' },
  { id: 'petrol', name: 'Petrol Station' },
  { id: 'garage', name: 'Repair Garage' },
  { id: 'military', name: 'Military Base' },
  { id: 'construction', name: 'Construction Site' },
];

// ---- Definitions ---------------------------------------------------------------------------
export type Objective =
  | { id: string; kind: 'extract'; text: string }
  | { id: string; kind: 'visit'; area: string; text: string }
  | { id: string; kind: 'kill'; kinds: string[]; n: number; text: string }
  | { id: string; kind: 'killTag'; tag: string; text: string; /** how many with that tag (default 1) */ n?: number }
  /** something that happened in the raid (RaidFacts.events), e.g. 'clue:factory', 'enter:factory', 'extract:factory' */
  | { id: string; kind: 'event'; event: string; text: string }
  /** an item found in a raid and carried out; no `tier` = any rarity */
  | { id: string; kind: 'collect'; defs?: string[]; cats?: string[]; tier?: TierId; text: string }
  /** the raid is extracted AND every other objective of the task is done (put it last) */
  | { id: string; kind: 'finish'; text: string };

export interface Reward { stash?: number; pack?: number; crates?: string[] }
export interface TaskDef { id: string; chapter: number; title: string; story: string; objectives: Objective[]; reward: Reward;
  /** Only raids that START with this task active count (a raid that finishes the task before it gives it nothing). */
  fresh?: boolean }

export const CHAPTERS: { n: number; title: string }[] = [
  { n: 1, title: 'Chapter One — The Fall' },
  { n: 2, title: 'Chapter Two — Forgotten Secrets' },
  // Next chapters (planned): classified documents, alien research, mysterious keys, underground labs, hidden dungeons, more bosses.
];

const tierObjs = (id: string, what: string, sel: { defs?: string[]; cats?: string[] }): Objective[] =>
  TIERS.map((t) => ({ id: `${id}_${t.id}`, kind: 'collect' as const, ...sel, tier: t.id, text: `${what} — ${t.label}` }));

export const TASKS: TaskDef[] = [
  { id: 'c1_first_steps', chapter: 1, title: 'First Steps',
    story: 'The broadcasts stopped weeks ago. Out there is a dead city full of supplies — and things that want you dead. Go in, look around, and come back alive.',
    objectives: [{ id: 'extract', kind: 'extract', text: 'Enter the map and extract alive' }], reward: { stash: 5, pack: 5 } },
  { id: 'c1_territory', chapter: 1, title: 'Know Your Territory',
    story: 'Every survivor needs to know the ground. Scout the landmarks of the district so you know where the loot — and the danger — is.',
    objectives: AREAS.map((a) => ({ id: `visit_${a.id}`, kind: 'visit' as const, area: a.id, text: `Discover the ${a.name}` })), reward: { stash: 5 } },
  { id: 'c1_survive', chapter: 1, title: 'Learning to Survive',
    story: 'Scavengers and bandits pick the ruins clean and shoot on sight. Thin them out and prove you can hold your own.',
    objectives: [{ id: 'kills', kind: 'kill', kinds: ['scavenger', 'bandit', 'elite'], n: 5, text: 'Eliminate regular enemies' }], reward: { crates: ['crate_common'] } },
  { id: 'c1_military', chapter: 1, title: 'Military Secrets',
    story: 'The army pulled out of the base in the north-west, but someone stayed behind. The Commander guards whatever they left. Take him down.',
    objectives: [{ id: 'commander', kind: 'killTag', tag: 'commander', text: 'Eliminate The Commander (Military Base)' }], reward: { stash: 5 } },
  { id: 'c1_collector1', chapter: 1, title: 'Weapon Collector I',
    story: 'A good Arrow Thrower can keep you alive. Find them in raids — a crate prize does not count — and bring one of each tier home.',
    objectives: tierObjs('bow', 'Extract with an Arrow Thrower', { defs: ['bow'] }), reward: { pack: 5, crates: ['crate_weapon'] } },
  { id: 'c1_collector2', chapter: 1, title: 'Weapon Collector II',
    story: 'Stone Shooters are everywhere in the district. Learn which ones are worth carrying: bring one of each tier home.',
    objectives: tierObjs('shooter', 'Extract with a Stone Shooter', { defs: ['stone_shooter'] }), reward: { stash: 5 } },
  { id: 'c1_armor', chapter: 1, title: 'Protective Gear',
    story: 'Wood, leather or steel — armour is what keeps you breathing. Find body armour of every tier in raids.',
    objectives: tierObjs('armor', 'Extract with body armour', { cats: ['armor'] }), reward: { crates: ['crate_armor'] } },
  { id: 'c1_helmets', chapter: 1, title: 'Head Protection',
    story: 'Headshots end raids. Find helmets of every tier and bring them back to the stash.',
    objectives: tierObjs('helmet', 'Extract with a helmet', { cats: ['helmet'] }), reward: { stash: 5 } },
  { id: 'c1_hunter', chapter: 1, title: 'Mini-Boss Hunter',
    story: 'The district\'s warlords keep the best gear for themselves. Hunt every one of them down — one raid at a time is fine.',
    objectives: MINIBOSSES.map((m) => ({ id: `mb_${m.tag}`, kind: 'killTag' as const, tag: m.tag, text: `Eliminate ${m.name} (${m.where})` })), reward: { crates: ['crate_rare'] } },
  { id: 'c1_truth', chapter: 1, title: 'The Beginning of the Truth',
    story: 'Everything points to the Mega Mart. Deep in its sealed storage, The Butcher guards what the invaders left behind. End him — and find out what really happened.',
    objectives: [{ id: 'butcher', kind: 'killTag', tag: 'butcher', text: 'Eliminate The Butcher (main building)' }], reward: { crates: ['crate_legendary'], stash: 5 } },
  // ---- Chapter Two (v1.162.0) — the factory can be found and entered without this task too
  { id: 'c2_factory_clue', chapter: 2, title: 'Factory Clue',
    story: 'Rumors suggest that an abandoned factory is hidden somewhere beyond the Construction Zone. Find the missing document, discover the entrance and investigate what remains inside.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:factory', text: 'Find the Factory Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:factory', text: 'Discover the hidden factory entrance' },
      { id: 'enter', kind: 'event', event: 'enter:factory', text: 'Enter the Abandoned Factory' },
      { id: 'guards', kind: 'killTag', tag: 'fguard', n: 5, text: 'Eliminate all five factory guards' },
      { id: 'foreman', kind: 'killTag', tag: 'foreman', text: 'Defeat The Foreman' },
      { id: 'extract', kind: 'event', event: 'extract:factory', text: 'Successfully extract from the factory' },
    ], reward: { stash: 4, crates: ['crate_legendary'] } },
  // v1.164.0 — The Foreman's exclusive set; the three pieces may come home over several factory raids
  { id: 'c2_heavy_metal', chapter: 2, title: 'Heavy Metal', fresh: true,
    story: "Return to the Abandoned Factory and recover The Foreman's unique industrial weapon and protective equipment.",
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:factory', text: 'Find another Factory Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:factory', text: 'Enter the Abandoned Factory' },
      { id: 'foreman', kind: 'killTag', tag: 'foreman', text: 'Defeat The Foreman' },
      { id: 'hammer', kind: 'collect', defs: ['factory_hammer'], text: 'Obtain the Heavy Industrial Hammer (any rarity)' },
      { id: 'armor', kind: 'collect', defs: ['foreman_armor'], text: "Obtain Foreman's Steel Armour (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['foreman_helmet'], text: "Obtain Foreman's Steel Helmet (any rarity)" },
      { id: 'extract', kind: 'finish', text: 'Successfully extract with the recovered equipment' },
    ], reward: { stash: 4, crates: ['crate_rare'] } },
  // v1.165.0 — the second dungeon
  { id: 'c2_sewer_clue', chapter: 2, title: 'Sewer Clue',
    story: 'A mysterious document reveals the existence of abandoned underground sewers. Discover the hidden entrance and investigate what remains beneath the streets.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:sewers', text: 'Find the Sewer Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:sewers', text: 'Discover the hidden sewer entrance' },
      { id: 'enter', kind: 'event', event: 'enter:sewers', text: 'Enter the Abandoned Sewers' },
      { id: 'guards', kind: 'killTag', tag: SEWER_TAGS.guard, n: SEWERS.guards, text: 'Eliminate all enemies' },
      { id: 'boss', kind: 'killTag', tag: SEWER_TAGS.boss, text: 'Defeat The Drainkeeper' },
      { id: 'extract', kind: 'event', event: 'extract:sewers', text: 'Successfully extract' },
    ], reward: { stash: 5 } },
  { id: 'c2_beneath_streets', chapter: 2, title: 'Beneath the Streets', fresh: true,
    story: "The Drainkeeper wears distinctive reinforced steel equipment. Return to the Sewers and recover his protective gear.",
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:sewers', text: 'Find another Sewer Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:sewers', text: 'Return to the Abandoned Sewers' },
      { id: 'boss', kind: 'killTag', tag: SEWER_TAGS.boss, text: 'Defeat The Drainkeeper' },
      { id: 'armor', kind: 'collect', defs: ['drain_armor'], text: "Obtain Drainkeeper's Steel Armour (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['drain_helmet'], text: "Obtain Drainkeeper's Steel Helmet (any rarity)" },
      { id: 'extract', kind: 'finish', text: 'Successfully extract with the recovered equipment' },
    ], reward: { stash: 5 } },
  // ---- the Abandoned Freezer (v1.176.0)
  { id: 'c2_frozen_secrets', chapter: 2, title: 'Frozen Secrets',
    story: 'A mysterious document reveals the existence of an abandoned industrial freezer. Investigate the frozen facility and recover a tool that could open a new escape route through the mountains.',
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:freezer', text: 'Find the Freezer Access Note' },
      { id: 'entrance', kind: 'event', event: 'entrance:freezer', text: 'Discover the freezer entrance' },
      { id: 'enter', kind: 'event', event: 'enter:freezer', text: 'Enter the Abandoned Freezer' },
      { id: 'guards', kind: 'killTag', tag: FREEZER_TAGS.guard, n: FREEZER.guards, text: 'Eliminate all 5 guards' },
      { id: 'boss', kind: 'killTag', tag: FREEZER_TAGS.boss, text: `Defeat ${FREEZER.bossName}` },
      { id: 'pick', kind: 'collect', defs: ['ice_pick'], text: 'Recover the Ice Pick' },
      { id: 'extract', kind: 'event', event: 'extract:freezer', text: 'Successfully extract from the Freezer' },
    ], reward: { stash: 5 } },
  { id: 'c2_frozen_warrior', chapter: 2, title: 'Frozen Warrior', fresh: true,
    story: `${FREEZER.bossName} wears distinctive reinforced winter equipment. Return to the Abandoned Freezer and recover his unique protective gear.`,
    objectives: [
      { id: 'note', kind: 'event', event: 'clue:freezer', text: 'Find another Freezer Access Note' },
      { id: 'enter', kind: 'event', event: 'enter:freezer', text: 'Return to the Abandoned Freezer' },
      { id: 'boss', kind: 'killTag', tag: FREEZER_TAGS.boss, text: `Defeat ${FREEZER.bossName}` },
      { id: 'armor', kind: 'collect', defs: ['frost_armor'], text: "Obtain The Butcher's Frost Steel Armor (any rarity)" },
      { id: 'helmet', kind: 'collect', defs: ['frost_helmet'], text: "Obtain The Butcher's Frost Steel Helmet (any rarity)" },
      { id: 'extract', kind: 'finish', text: 'Successfully extract with the recovered equipment' },
    ], reward: { stash: 5, crates: ['crate_rare'] } },
];
export const taskById = (id: string) => TASKS.find((t) => t.id === id);
const claimedSum = (s: { claimed: string[] }, k: 'stash' | 'pack') => s.claimed.reduce((a, id) => a + (taskById(id)?.reward[k] ?? 0), 0);
/** Stash size earned so far: 20 + the claimed stash rewards (max 50). */
export const stashSizeOf = (s: { claimed: string[] }) => Math.min(STASH_MAX, STASH_START + claimedSum(s, 'stash'));
/** Backpack size earned so far: 10 + the claimed backpack rewards (max 20). */
export const packSizeOf = (s: { claimed: string[] }) => Math.min(PACK_MAX, PACK_START + claimedSum(s, 'pack'));
export const objTarget = (o: Objective) => (o.kind === 'kill' ? o.n : o.kind === 'killTag' ? o.n ?? 1 : 1);
export const rewardText = (r: Reward) => [
  ...(r.stash ? [`+${r.stash} stash slots`] : []),
  ...(r.pack ? [`+${r.pack} backpack slots`] : []),
  ...(r.crates ?? []).map((c) => ITEMS[c].name),
].join(' · ');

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
}
export const newTaskState = (): TaskState => ({ done: [], claimed: [], progress: {}, stashBonus: 0 });

export const activeTask = (s: TaskState) => TASKS.find((t) => !s.done.includes(t.id)) ?? null;
export const claimable = (s: TaskState) => TASKS.filter((t) => s.done.includes(t.id) && !s.claimed.includes(t.id));
export const progressOf = (s: TaskState, t: TaskDef, o: Objective) => Math.min(objTarget(o), s.progress[`${t.id}.${o.id}`] ?? 0);
export const taskComplete = (s: TaskState, t: TaskDef) => t.objectives.every((o) => progressOf(s, t, o) >= objTarget(o));

// ---- Player level (v1.159.0) -----------------------------------------------------------------
// Level comes ONLY from story tasks (no stat boosts). Each task is worth TASK_XP; objectives done in the
// active task fill the bar part of the way. Chapter One = levels 1–10; finishing all ten tasks fills Level 10.
export const TASK_XP = 100;
export const LEVEL_MAX = 16; // one level per story task (Chapter One = 10, Chapter Two adds one per task)
export interface LevelInfo { level: number; xp: number; into: number; need: number; max: boolean }
export function xpOf(s: TaskState): number {
  let xp = s.done.length * TASK_XP;
  const t = activeTask(s);
  if (t) xp += Math.floor(TASK_XP * t.objectives.reduce((a, o) => a + progressOf(s, t, o) / objTarget(o), 0) / t.objectives.length);
  return xp;
}
export function levelOf(xp: number): LevelInfo {
  const level = Math.min(LEVEL_MAX, 1 + Math.floor(xp / TASK_XP));
  const into = xp - (level - 1) * TASK_XP;
  return { level, xp, into: Math.min(into, TASK_XP), need: TASK_XP, max: level >= LEVEL_MAX && into >= TASK_XP };
}
export const levelInfo = (s: TaskState) => levelOf(xpOf(s));

// ---- Raid facts ----------------------------------------------------------------------------
/** What happened in one raid (only applied when the player extracted). */
export interface RaidFacts {
  /** Area ids entered. */
  visited: string[];
  /** Enemies this player killed. */
  kills: { kind: string; tag?: string }[];
  /** Item uids the player brought INTO the raid (not "found"). */
  broughtIn: string[];
  /** Story moments (v1.162.0): 'clue:factory', 'entrance:factory', 'enter:factory', 'extract:factory'. */
  events?: string[];
}

/** Equipment found during the raid and carried out: not brought in, not from a reward crate. */
export function foundItems(inv: Inventory, broughtIn: string[]): ItemStack[] {
  const inn = new Set(broughtIn);
  const all = [...inv.backpack, ...EQUIP_SLOTS.map((s) => inv.equip[s])];
  // a permanent tool (Ice Pick) is never brought in as an item (it rides along as kit.perma), so one in the bag was found
  return all.filter((s): s is ItemStack => !!s && !s.crate && ((!!s.uid && !!s.stats && !inn.has(s.uid)) || ITEMS[s.def].category === 'tool'));
}

/** How much this raid adds to one objective. */
function objCount(o: Objective, f: RaidFacts, found: ItemStack[]): number {
  switch (o.kind) {
    case 'extract': return 1;
    case 'visit': return f.visited.includes(o.area) ? 1 : 0;
    case 'kill': return f.kills.filter((k) => o.kinds.includes(k.kind) && !k.tag).length;
    case 'killTag': return o.n ? f.kills.filter((k) => k.tag === o.tag).length : f.kills.some((k) => k.tag === o.tag) ? 1 : 0;
    case 'event': return (f.events ?? []).includes(o.event) ? 1 : 0;
    case 'collect': return found.some((s) => (!o.defs || o.defs.includes(s.def)) && (!o.cats || o.cats.includes(ITEMS[s.def].category)) && (!o.tier || tierOf(rarityOf(s)) === o.tier)) ? 1 : 0;
    case 'finish': return 1; // checked in applyRaid: only once everything else is done
  }
}

export interface TaskNews { lines: string[]; completed: string[]; /** XP before → after this raid. */ xp?: [number, number] }

/**
 * Apply an EXTRACTED raid to the task state. The active task takes the raid's facts; if that completes it,
 * the next task becomes active and gets the same facts too (one raid can finish several tasks).
 */
export function applyRaid(prev: TaskState, f: RaidFacts, inv: Inventory): { state: TaskState; news: TaskNews } {
  const s: TaskState = JSON.parse(JSON.stringify(prev));
  const found = foundItems(inv, f.broughtIn);
  const news: TaskNews = { lines: [], completed: [] };
  const startId = activeTask(prev)?.id;
  for (let guard = 0; guard < TASKS.length; guard++) {
    const t = activeTask(s);
    if (!t) break;
    if (t.fresh && t.id !== startId) break; // became active during this raid: progress starts next raid
    for (const o of t.objectives) {
      const before = progressOf(s, t, o), n = objTarget(o);
      if (before >= n) continue;
      if (o.kind === 'finish' && !t.objectives.every((x) => x === o || progressOf(s, t, x) >= objTarget(x))) continue;
      const add = objCount(o, f, found);
      if (!add) continue;
      const after = Math.min(n, before + add);
      s.progress[`${t.id}.${o.id}`] = after;
      news.lines.push(`${t.title}: ${o.text}${n > 1 ? ` ${after}/${n}` : ''}${after >= n ? ' ✓' : ''}`);
    }
    if (!taskComplete(s, t)) break;
    s.done.push(t.id);
    news.completed.push(t.title);
  }
  news.xp = [xpOf(prev), xpOf(s)];
  return { state: s, news };
}

// ---- In-raid preview (provisional progress, shown as notifications) -------------------------
/** Which area (if any) a position is in. */
export function areaAt(map: RaidMap, x: number, z: number): string | null {
  const inR = (r: { min: { x: number; z: number }; max: { x: number; z: number } } | undefined) => !!r && x >= r.min.x && x <= r.max.x && z >= r.min.z && z <= r.max.z;
  if (inR(map.zones.warehouse)) return 'megamart';
  if (inR(map.crash?.area)) return 'petrol';
  if (inR(map.garage?.area)) return 'garage';
  if (inR(map.military?.area)) return 'military';
  if (map.construction && inR(map.construction.area) && !inR(map.construction.areaCut)) return 'construction';
  return null;
}

/**
 * Follows one raid for the local player: collects facts and reports objectives that would be completed
 * (or advanced) if the player extracts now. Nothing here is saved; the profile only changes on extraction.
 */
export class RaidTracker {
  facts: RaidFacts;
  private shown = new Set<string>();
  constructor(private state: TaskState, broughtIn: string[]) { this.facts = { visited: [], kills: [], broughtIn, events: [] }; }

  visit(area: string | null) { if (area && !this.facts.visited.includes(area)) { this.facts.visited.push(area); return true; } return false; }
  kill(kind: string, tag?: string) { this.facts.kills.push({ kind, ...(tag ? { tag } : {}) }); }
  /** A story moment (v1.162.0). */
  event(e: string) { const ev = (this.facts.events ??= []); if (ev.includes(e)) return false; ev.push(e); return true; }

  /** v1.173.0: the active task as it stands right now (saved progress + this raid, not confirmed yet) for the in-raid tracker. */
  view(inv: Inventory): { id: string; title: string; done: boolean; rows: { text: string; now: number; n: number; extract: boolean }[] } | null {
    const t = activeTask(this.state);
    if (!t) return null;
    const preview = applyRaid(this.state, this.facts, inv), fin = preview.state.done.includes(t.id);
    const rows = t.objectives.map((o) => { const n = objTarget(o);
      return { text: o.text, n, extract: o.kind === 'extract' || o.kind === 'finish', now: fin ? n : Math.max(progressOf(this.state, t, o), progressOf(preview.state, t, o)) }; });
    // extract / finish steps only count after you get out — show them open until then
    for (const r of rows) if (r.extract) r.now = 0;
    return { id: t.id, title: t.title, done: rows.every((r) => r.extract || r.now >= r.n), rows };
  }

  /** New provisional messages since the last call (each objective step is announced once). */
  check(inv: Inventory): string[] {
    const t = activeTask(this.state);
    if (!t) return [];
    const preview = applyRaid(this.state, this.facts, inv);
    const out: string[] = [];
    for (const o of t.objectives) {
      const n = objTarget(o), was = progressOf(this.state, t, o);
      const now = progressOf(preview.state, t, o) || (preview.state.done.includes(t.id) ? n : 0);
      if (o.kind === 'extract' || now <= was) continue;
      const key = `${o.id}:${now}`;
      if (this.shown.has(key)) continue;
      this.shown.add(key);
      out.push(now >= n ? `✓ ${o.text}${n > 1 ? ` ${n}/${n}` : ''}` : `${o.text} ${now}/${n}`);
    }
    return out;
  }
}
