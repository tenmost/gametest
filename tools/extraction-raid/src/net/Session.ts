// Where the simulation runs. LocalSession runs it in the browser (offline prototype).
// A future NetSession would send InputCmds to a server, apply snapshots, and
// predict/reconcile the local player using the same World code.
import { SIM_DT } from '../sim/config';
import type { MapData } from '../sim/mapData';
import type { InputCmd, SimEvent } from '../sim/protocol';
import type { InvAction, Inventory } from '../sim/inventory';
import { World } from '../sim/World';

export interface Session {
  /** v1.243.0: this player is not playing right now (Paused screen / hidden tab / in a dungeon / left). When EVERYBODY is
   *  away the main map stands still, so no base is raided while nobody plays. Set by main.ts before update(). */
  away: boolean;
  readonly world: World;
  readonly localId: number;
  /** Advance time; pulls the latest local input for each fixed tick. Returns interpolation alpha. */
  update(dt: number, sample: () => InputCmd, consumed: () => void): number;
  drainEvents(): SimEvent[];
  /** Inventory request; online this becomes a message the server validates. */
  inventoryAction(a: InvAction): boolean;
  /** Leave the raid now (gear lost). */
  forfeit(): void;
  /** v1.221.0: back to camp keeping your gear (only out of a fight). '' = done, else why not. */
  leaveToCamp(): string;
  /** v1.221.0: out of a cleared dungeon: stand at its entrance again with what you carried out. */
  returnFromDungeon(dungeon: string, inv: Inventory, hp: number, tools?: Record<string, number>): boolean;
  /** Raid screen closed: stop talking to the network. */
  dispose(): void;
}

export class LocalSession implements Session {
  readonly world: World;
  readonly localId = 1;
  away = false;
  private acc = 0;

  /** Offline raid: random free spawn, optional gear carried over from the last raid. */
  constructor(map: MapData, kit: Inventory | null = null, slot?: number, duration?: number) {
    this.world = new World(map, undefined, duration);
    this.world.addPlayer(this.localId, slot, kit);
  }

  update(dt: number, sample: () => InputCmd, consumed: () => void) {
    if (this.away) return this.acc / SIM_DT;
    this.acc += Math.min(dt, 0.1);
    let steps = 0;
    while (this.acc >= SIM_DT && steps < 6) {
      this.world.step(SIM_DT, new Map([[this.localId, sample()]]));
      consumed();
      this.acc -= SIM_DT; steps++;
    }
    if (steps === 6) this.acc = 0;
    return this.acc / SIM_DT;
  }

  drainEvents() { return this.world.drainEvents(); }
  inventoryAction(a: InvAction) { return this.world.inventoryAction(this.localId, a); }
  forfeit() { this.world.forfeit(this.localId); }
  leaveToCamp() { return this.world.leaveToCamp(this.localId); }
  returnFromDungeon(dungeon: string, inv: Inventory, hp: number, tools?: Record<string, number>) { return this.world.returnFromDungeon(this.localId, dungeon, inv, hp, tools); }
  dispose() { /* nothing to close offline */ }
}
