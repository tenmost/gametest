// v1.198.0: tougher bosses (own health + speed), armoured guards, dungeon difficulty labels.
import { World } from '../src/sim/World';
import { buildRaidMap } from '../src/sim/mapData';
import { DUNGEONS } from '../src/sim/dungeons';
import { ITEMS } from '../src/sim/items';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const w = new World(buildRaidMap(), 11);
const by = (t: string) => w.ai.enemies.find((e) => e.tag === t);
const mech = by('mechanic'), cmd = by('commander');
ok(!!mech && mech.maxHp === 450 && mech.type.run > 4.2, `The Mechanic: ${mech?.maxHp} hp, runs ${mech?.type.run}`);
ok(!!cmd && cmd.maxHp === 520, `The Commander: ${cmd?.maxHp} hp`);
const guards = w.ai.enemies.filter((e) => ['market', 'garage', 'military', 'storage'].includes(e.area) && e.kind !== 'scavenger' && !e.type.boss && e.kind !== 'miniboss');
ok(guards.length > 5 && guards.every((e) => e.armor.helmet && e.armor.armor && ITEMS[e.armor.armor.def].material !== 'wood'), `${guards.length} boss-area guards wear a helmet + leather/steel armour`);
const hp: Record<string, number> = {};
for (const d of Object.values(DUNGEONS)) {
  const dw = new World(d.buildMap(), 5);
  const boss = dw.ai.enemies.find((e) => e.kind === 'miniboss')!;
  hp[d.id] = boss.maxHp;
  const gs = dw.ai.enemies.filter((e) => e !== boss);
  ok(gs.every((e) => e.armor.helmet && e.armor.armor), `${d.name}: every guard armoured`);
  ok(!!d.diff, `${d.name}: difficulty ${d.diff}`);
}
ok(hp.factory >= 600 && hp.sewers > hp.factory && hp.freezer > hp.sewers, `dungeon bosses get tougher: ${JSON.stringify(hp)}`);
