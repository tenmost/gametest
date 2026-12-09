// v1.221.0: no working exits and no clock on the main map; back to camp out of a fight; dungeons drop you at their entrance.
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import * as Inv from '../src/sim/inventory';
import { DUNGEONS } from '../src/sim/dungeons';
import type { InputCmd } from '../src/sim/protocol';

let bad = 0;
const ok = (c: boolean, m: string) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) bad++; };
const idle = (): InputCmd => ({ moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 2 } as any);
const run = (w: World, sec: number) => { for (let t = 0; t < sec; t += SIM_DT) w.step(SIM_DT, new Map([[1, idle()]])); };

const map = buildRaidMap();
{
  const w = new World(map, 4242);
  const p = w.addPlayer(1, 0, null);
  for (const e of w.ai.enemies) e.state = 'dead' as any; // a quiet district for this test
  ok(!w.timed, 'main map has no clock');
  ok(w.allowedExtracts(p).length === 0, 'no exit works for anyone');
  const ex = map.extracts[0];
  if (ex) { p.pos = { x: (ex.min.x + ex.max.x) / 2, y: 0, z: (ex.min.z + ex.max.z) / 2 }; p.prevPos = { ...p.pos }; }
  run(w, 60);
  ok(p.status === 'alive' && !p.extracting, `standing in an old exit zone does nothing (${p.status})`);
  w.devSkipTime(3600); run(w, 1);
  ok(p.status === 'alive', 'an hour later the raid is still on (no time-out)');
  ok(!Object.values(w.drainEvents()).some((e: any) => e.type === 'raidEnded'), 'no raidEnded event');
  // back to camp
  p.hurtAt = w.elapsed;
  const why = w.leaveToCamp(1);
  ok(/fight/.test(why) && p.status === 'alive', `can't leave right after being hurt ("${why}")`);
  p.hurtAt = -999;
  ok(w.leaveToCamp(1) === '' && p.status === 'extracted' && p.extractedAt === 'Camp', 'out of a fight: back to camp, counts as a safe return');
}
{
  // dungeon return
  const w = new World(map, 99);
  const p = w.addPlayer(1, 0, null);
  for (const id of ['factory', 'sewers', 'freezer']) {
    const en = map.entrances!.find((e) => e.dungeon === id)!;
    p.status = 'dungeon';
    const kit = Inv.newInventory(6); kit.equip.backpack = { def: 'backpack_basic', qty: 1 }; kit.equip.melee = { def: 'axe', qty: 1 };
    kit.backpack[0] = { def: 'bandage', qty: 2 };
    ok(w.returnFromDungeon(1, id, kit, 37), `${DUNGEONS[id].short}: return works`);
    const inside = p.pos.x >= en.min.x && p.pos.x <= en.max.x && p.pos.z >= en.min.z && p.pos.z <= en.max.z && p.pos.y >= en.min.y - 0.1 && p.pos.y <= en.max.y;
    ok(p.status === 'alive' && inside, `${DUNGEONS[id].short}: alive at its entrance (${p.pos.x.toFixed(1)}, ${p.pos.y.toFixed(2)}, ${p.pos.z.toFixed(1)})`);
    ok(p.hp === 37 && p.inv.backpack[0]?.def === 'bandage' && p.inv.backpack.length === 6, `${DUNGEONS[id].short}: keeps health + what was carried out`);
    run(w, 2);
    ok(p.status === 'alive' && !p.portal, `${DUNGEONS[id].short}: doesn't fall into the entrance again`);
  }
  ok(!w.returnFromDungeon(1, 'factory', Inv.newInventory(6), 50), 'only a player who is in a dungeon can come back');
}
{
  // a dungeon keeps its clock
  const d = DUNGEONS.factory;
  const w = new World(d.buildMap(), 5, d.duration);
  ok(w.timed, 'a dungeon still has its clock');
}
console.log(bad ? `${bad} failed` : 'all ok');
process.exit(bad ? 1 : 0);
