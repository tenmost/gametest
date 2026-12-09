// Dungeons (v1.162.0): hidden places reached from a main raid with a unique access clue.
// A new dungeon = an entry here + its map builder + an entrance in the main map (mapData `entrances`)
// + its clue item in sim/items.ts. The flow (find clue → hidden entrance → transfer → clear → auto-extract) is shared.
import type { MapData } from './mapData';
import { buildFactoryMap } from './factory';
import { buildSewersMap, SEWERS } from './sewers';
import { buildFreezerMap, FREEZER } from './freezer';

export interface DungeonDef {
  id: string;
  name: string;
  /** item that opens it (carried in the backpack; used up by the transfer) */
  clue: string;
  /** chance that the clue is somewhere in a main raid (at most one per raid) */
  clueChance: number;
  /** seconds standing in the entrance before the transfer */
  transfer: number;
  /** dungeon timer (seconds); the main raid's timer does not carry over */
  duration: number;
  /** seconds from "cleared" to the automatic extraction */
  /** seconds until the automatic exit after the clear; 0 = none, the player leaves with X / LEAVE NOW (v1.184.0) */
  clearCountdown: number;
  /** on the loading screen */
  tagline: string;
  guards: number;
  buildMap: () => MapData;
  /** v1.165.0 — everything that used to be written for the factory only */
  /** short name for banners: "<short> CLEARED" */
  short: string;
  /** boss name (tracker, messages) */
  boss: string;
  /** what the guards are called in messages ("guard", "enemy") */
  foes: string;
  /** loading-screen picture (extraction-raid/loading/<pic>.jpg) */
  pic: string;
  /** loading-screen status lines while the map is built */
  loadLines: [string, string];
  /** minimap badge colour for the clue carrier */
  badge: string;
  /** own random stream for the clue (the dungeons never move each other's clue) */
  clueSeed: number;
  /** chance the clue is on an enemy instead of in a crate */
  clueOnEnemy: number;
  /** only in red (high-tier) crates (harder to find) */
  clueRedOnly?: boolean;
  /** never on scavengers (harder to find) */
  clueNoScav?: boolean;
  /** where the hidden entrance is (clue tutorial card) */
  where: string;
  /** v1.198.0: how hard it is, shown before you go in (clue card, entrance message, loading screen) */
  diff: 'Hard' | 'Very hard' | 'Extreme';
}

export const DUNGEONS: Record<string, DungeonDef> = {
  factory: {
    id: 'factory', name: 'Abandoned Factory', clue: 'factory_note', clueChance: 0.75,
    transfer: 5, duration: 600, clearCountdown: 0, guards: 5,
    tagline: 'Eliminate all enemies. Defeat the boss. Collect valuable loot. Come back out alive.',
    buildMap: buildFactoryMap,
    short: 'FACTORY', diff: 'Hard', boss: 'The Foreman', foes: 'guard', pic: 'factory', badge: '#f0b445',
    loadLines: ['Opening the factory gates…', 'Waking up the guards…'],
    clueSeed: 0xc1e5, clueOnEnemy: 0.4,
    where: 'First floor of the unfinished building at the Construction Site (climb the stairs or the fallen crane).',
  },
  sewers: {
    id: 'sewers', name: 'Abandoned Sewers', clue: 'sewer_note', clueChance: 0.6,
    transfer: 5, duration: 600, clearCountdown: 0, get guards() { return SEWERS.guards; },
    tagline: 'Explore the darkness. Eliminate all enemies. Defeat the boss. Come back out alive.',
    buildMap: buildSewersMap,
    short: 'SEWERS', diff: 'Very hard', boss: 'The Drainkeeper', foes: 'enemy', pic: 'sewers', badge: '#8fd16a',
    loadLines: ['Lifting the manhole cover…', 'Something is moving in the dark…'],
    clueSeed: 0x5e3e, clueOnEnemy: 0.5, clueRedOnly: true, clueNoScav: true,
    where: 'A round manhole cover in the main road in front of the Mega Mart, west of the car park.',
  },
  freezer: {
    id: 'freezer', name: 'Abandoned Freezer', clue: 'freezer_note', clueChance: 0.5,
    transfer: 5, duration: 600, clearCountdown: 0, get guards() { return FREEZER.guards; },
    tagline: 'Enter the frozen darkness. Eliminate all enemies. Defeat The Butcher. Come back out alive.',
    buildMap: buildFreezerMap,
    short: 'FREEZER', diff: 'Extreme', get boss() { return FREEZER.bossName; }, foes: 'guard', pic: 'freezer', badge: '#8fd8ff',
    loadLines: ['Forcing the freezer door…', 'Frost on every hook…'],
    // relatively hard to find (Dainis): only half the raids have one, never on scavengers
    clueSeed: 0xf2ee, clueOnEnemy: 0.45, clueNoScav: true,
    where: 'A heavy frozen FREEZER door inside the Mega Mart shop, on the back wall between the broken stairs and the shelves.',
  },
};
export const dungeonByClue = (def: string) => Object.values(DUNGEONS).find((d) => d.clue === def) ?? null;

/** Colour of each difficulty label. */
export const DIFF_COL: Record<DungeonDef['diff'], string> = { Hard: '#f0a030', 'Very hard': '#ff6b3d', Extreme: '#e0314b' };
