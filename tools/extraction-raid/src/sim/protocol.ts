// Message shapes for future networking. Today they flow in-process; later the
// client sends InputCmd to the server and receives snapshots + events.
import type { V3 } from './math';

export const Btn = { Fire: 1, Jump: 2, Crouch: 4, Sprint: 8, Interact: 16, Aim: 32, Reload: 64 } as const;

/** One tick of player intent. Look angles are client-authoritative (sent absolute). */
export interface InputCmd {
  seq: number;
  moveX: number; // -1..1 strafe (right +)
  moveZ: number; // -1..1 forward +
  yaw: number;
  pitch: number;
  buttons: number; // Btn bitmask
  weapon: number; // selected weapon: 0 primary, 1 secondary, 2 melee
  /** Online guest only: where the guest's own browser moved its body (client-side movement). */
  own?: { p: [number, number, number]; v: [number, number, number]; c: 0 | 1; g: 0 | 1 };
  /** Build hammer in hand (weapon 3): [piece index, material 0 wood / 1 metal, extra rotation 0..3] */
  bs?: [number, number, number];
}

export interface PlayerSnapshot {
  id: number; slot: number; pos: V3; vel: V3; yaw: number; pitch: number;
  crouch: boolean; hp: number; draw: number; lastSeq: number; active: number;
}

export type SimEvent =
  | { type: 'arrowFired'; owner: number; arrow: number; power: number }
  | { type: 'melee'; owner: number }
  | { type: 'hit'; owner: number; victim: number; damage: number; zone: 'head' | 'body' | 'legs'; killed: boolean; weapon: 'axe' | 'bow'; absorbed?: number; crit?: boolean }
  | { type: 'arrowStuck'; arrow: number }
  /** Firearms (Dec 2026): a reload started / finished, an empty click, a bullet hitting the world */
  | { type: 'gunReload'; player: number; done: boolean }
  | { type: 'dryFire'; player: number }
  | { type: 'gunJam'; player: number }
  | { type: 'enemyReload'; enemy: number }
  | { type: 'bossRage'; enemy: number }
  | { type: 'bossCall'; enemy: number; n: number }
  | { type: 'bossFocus'; enemy: number; player: number }
  | { type: 'bulletHit'; owner: number; x: number; y: number; z: number }
  | { type: 'pickup'; player: number; def: string; qty: number }
  | { type: 'containerOpened'; player: number; container: number; count: number }
  | { type: 'breakableHit'; player: number; id: number; hits: number; max: number }
  | { type: 'breakableBroken'; player: number; id: number; count: number }
  | { type: 'spawned'; player: number; slot: number }
  | { type: 'respawn'; id: number }
  | { type: 'dropped'; player: number; def: string; qty: number }
  | { type: 'invFail'; player: number; reason: string }
  | { type: 'useStarted'; player: number; def: string; duration: number }
  | { type: 'useCancelled'; player: number; reason: string }
  | { type: 'healed'; player: number; amount: number }
  | { type: 'repaired'; player: number; def: string }
  | { type: 'hurt'; player: number; damage: number }
  // Extraction events go only to the player concerned (never broadcast).
  | { type: 'extractStarted'; player: number; extract: string; duration: number }
  | { type: 'extractCancelled'; player: number; extract: string; reason: string }
  | { type: 'extractBlocked'; player: number; extract: string; reason: string }
  // Dungeons (v1.162.0): only to the player concerned (the entrance is secret).
  | { type: 'dungeonStart'; player: number; dungeon: string; duration: number }
  | { type: 'dungeonCancel'; player: number; dungeon: string; reason: string }
  | { type: 'dungeonEnter'; player: number; dungeon: string; party?: number[]; carrier?: number }
  | { type: 'dungeonWait'; player: number; dungeon: string; waiting: number[] }
  | { type: 'dungeonCleared'; countdown: number }
  | { type: 'dungeonAlarm'; player: number }
  | { type: 'playerKilled'; victim: number; killer: number; weapon: string }
  // Bolas (v1.181.0)
  | { type: 'bolasThrown'; owner: number; arrow: number }
  | { type: 'tangled'; player: number; by: number }
  | { type: 'untangled'; player: number }
  | { type: 'enemyTangled'; enemy: number; time: number; by: number }
  // Building (Dec 2026)
  | { type: 'built'; player: number; piece: number; kind: string; mat: string }
  | { type: 'buildHit'; piece: number; hp: number; max: number; by: number; fix?: boolean }
  | { type: 'knock'; player: number; x: number; y: number; z: number }
  | { type: 'bedSet'; player: number; piece: number }
  | { type: 'purge'; count: number; x: number; z: number; wave: number; level: number }
  | { type: 'salvaged'; player: number; kind: string; item: string; qty: number; left: number }
  | { type: 'lockOpened'; player: number; place: string }
  | { type: 'purgeHeld' }
  | { type: 'sentryShot'; piece: number; x: number; y: number; z: number }
  | { type: 'toolMade'; player: number; tool: string }
  | { type: 'toolRepaired'; player: number; tool: string }
  | { type: 'toolWorn'; player: number; tool: string }
  | { type: 'respawned'; player: number; x: number; y: number; z: number; cause: string }
  | { type: 'buildGone'; piece: number; kind: string; mat: string; x: number; y: number; z: number; how: 'broken' | 'removed' | 'collapsed'; by: number }
  | { type: 'doorToggled'; player: number; piece: number; open: boolean }
  | { type: 'dungeonReturn'; player: number; dungeon: string }
  | { type: 'raidEnded'; player: number; outcome: 'extracted' | 'dead' | 'mia' }
  | { type: 'playerHit'; player: number; damage: number; absorbed: number; zone: 'head' | 'body' | 'legs'; from: V3 | null; broke: string | null; kind?: 'melee' | 'projectile' | 'bullet' | 'ap'; crit?: boolean }
  | { type: 'enemyWindup'; enemy: number; attack: string; windup: number }
  | { type: 'enemyStunned'; enemy: number; time: number }
  | { type: 'enemyKilled'; enemy: number; name: string; boss: boolean; kind?: string; tag?: string; /** Player id who landed the killing blow. */ killer?: number;
      /** v1.196.0: killing blow weapon class, head hit, shot distance; tangled; a road patrol; only melee hits from the killer */
      w?: string; head?: boolean; dist?: number; tangled?: boolean; patrol?: boolean; pure?: boolean };
