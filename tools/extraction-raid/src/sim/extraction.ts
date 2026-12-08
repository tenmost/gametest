// Extraction rules. Everything tunable lives in EXTRACT_TYPES (config.ts); new kinds of
// requirement (generators, fuel, paid vehicles, breaching a door…) plug in via registerRequirement().
import type { ExtractPoint } from './mapData';
import type { PlayerState, World } from './World';

export type ExtractRequirement =
  | { type: 'item'; item: string; qty: number; consume: boolean; label: string }
  // Planned (add a handler when implemented):
  // | { type: 'power'; generator: string; label: string }        // a generator somewhere must be running
  // | { type: 'fuel'; item: string; qty: number; label: string }  // deliver fuel to a vehicle
  // | { type: 'payment'; amount: number; label: string }         // paid vehicle extraction
  // | { type: 'breach'; object: string; label: string }          // destructible entrance must be broken
  | { type: string; label: string; [k: string]: unknown };

export interface ExtractType {
  label: string; // shown to players
  opensAt: number; // seconds after raid start
  countdown: number; // seconds the player must stay inside
  requirements: ExtractRequirement[];
}

export interface RequirementHandler {
  /** Does this player currently satisfy the requirement? */
  met(world: World, p: PlayerState, req: any): boolean;
  /** Called once, only after a successful extraction (e.g. use up a key). */
  consume?(world: World, p: PlayerState, req: any): void;
}

const HANDLERS: Record<string, RequirementHandler> = {
  item: {
    met: (w, p, r) => w.count(p, r.item) >= r.qty,
    consume: (w, p, r) => { if (r.consume) w.removeItem(p, r.item, r.qty); },
  },
  // v1.175.0: a permanent unlock (profile) — never used up
  perma: { met: (_w, p, r) => (p.perma ?? []).includes(r.item) },
};
export function registerRequirement(type: string, handler: RequirementHandler) { HANDLERS[type] = handler; }

export type ExtractStatus = 'locked' | 'requirement' | 'available' | 'extracting';
export const STATUS_LABEL: Record<ExtractStatus, string> = {
  locked: 'Locked', requirement: 'Key required', available: 'Available', extracting: 'Extracting',
};

export interface ExtractInfo {
  point: ExtractPoint;
  type: ExtractType;
  status: ExtractStatus;
  opensIn: number; // seconds until it opens (0 when open)
  missing: string[]; // labels of unmet requirements
  progress: number; // 0..1 while extracting
  remaining: number; // seconds left while extracting
}

export function requirementsMet(world: World, p: PlayerState, t: ExtractType): string[] {
  return t.requirements.filter((r) => !(HANDLERS[r.type]?.met(world, p, r) ?? false)).map((r) => r.label);
}
export function consumeRequirements(world: World, p: PlayerState, t: ExtractType) {
  for (const r of t.requirements) HANDLERS[r.type]?.consume?.(world, p, r);
}

export function insideZone(p: PlayerState, e: ExtractPoint) {
  return p.pos.x >= e.min.x && p.pos.x <= e.max.x && p.pos.z >= e.min.z && p.pos.z <= e.max.z && p.pos.y >= e.min.y - 0.5 && p.pos.y <= e.max.y;
}
