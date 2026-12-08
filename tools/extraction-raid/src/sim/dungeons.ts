// Dungeons (v1.162.0): hidden places reached from a main raid with a unique access clue.
// A new dungeon = an entry here + its map builder + an entrance in the main map (mapData `entrances`)
// + its clue item in sim/items.ts. The flow (find clue → hidden entrance → transfer → clear → auto-extract) is shared.
import type { MapData } from './mapData';
import { buildFactoryMap } from './factory';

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
  clearCountdown: number;
  /** on the loading screen */
  tagline: string;
  guards: number;
  buildMap: () => MapData;
}

export const DUNGEONS: Record<string, DungeonDef> = {
  factory: {
    id: 'factory', name: 'Abandoned Factory', clue: 'factory_note', clueChance: 0.75,
    transfer: 5, duration: 600, clearCountdown: 10, guards: 5,
    tagline: 'Eliminate all enemies. Defeat the boss. Collect valuable loot. Extract alive.',
    buildMap: buildFactoryMap,
  },
};
export const dungeonByClue = (def: string) => Object.values(DUNGEONS).find((d) => d.clue === def) ?? null;
