import { LOOT_MIX } from '../src/sim/lootConfig'; LOOT_MIX.mapMaterialsOnly = false; // the old gear-everywhere loot (v1.220.0: materials only)
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT, EXTRACT_TYPES, RAID } from '../src/sim/config';
import { Btn, InputCmd } from '../src/sim/protocol';
import { isFree } from '../src/sim/physics';
import { segBox } from '../src/sim/math';
import { ITEMS } from '../src/sim/items';
import { LocalSession } from '../src/net/Session';
import { worth } from './lootWorth';
import { RAID as RAID_CFG } from '../src/sim/config';
RAID_CFG.extracts = true; // the old exits + raid clock (off in the game since v1.221.0)
RAID_CFG.practiceTarget = true; // the shooting dummy is off in the game; these tests shoot at it
let seq = 0;
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();

// ---------- Map structure ----------
ok(map.spawns.length === 6 && map.spawns.filter((s) => s.side === 'north').length === 3, '6 spawns: 3 north, 3 south');
ok(map.extracts.map((e) => `${e.id}${e.side[0]}${e.type[0]}`).join() === 'Bnb,Dsb,Eas,Mam', 'B north, D south (key exits at the tunnel), E free standard exit for everyone (v1.174.0), M mountain climb (v1.175.0)');
ok(!map.boxes.some((b) => b.kind === 'extractWall' || b.kind === 'bunker' || b.kind === 'shipping' && Math.abs(b.min.z) > 55), 'no block walls, roofs or red cover blocks round the exits (v1.123.0, Dainis)');
ok(map.spawns.every((s) => isFree(s.pos, 0.3, 1.8, map.boxes)), 'spawns not inside geometry');
// No direct line of sight between any two spawns (eye height, solid boxes only).
let visible = 0, minDist = 1e9;
for (const a of map.spawns) for (const b of map.spawns) if (a.slot < b.slot) {
  minDist = Math.min(minDist, Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z));
  const p = { x: a.pos.x, y: 1.6, z: a.pos.z }, d = { x: b.pos.x - a.pos.x, y: 0, z: b.pos.z - a.pos.z };
  if (!map.boxes.some((bx) => bx.kind !== 'floor' && segBox(p, d, bx.min, bx.max) >= 0)) { visible++; console.log('   visible:', a.name, b.name); }
}
ok(visible === 0, 'no spawn can see another spawn');
ok(minDist > 40, `spawns at least 40 m apart (min ${minDist.toFixed(0)} m)`);
// v1.123.0 (Dainis): the exits are open zones now (no walls) — the old 30–40 m sightline rule is dropped.
for (const e of map.extracts) ok(isFree({ x: e.min.x + 2, y: 0, z: e.min.z + 2 }, 0.3, 1.8, map.boxes), `extract ${e.id} zone is walkable`);
// v1.122.0: weapons + armour only inside breakable crates/barrels; red (high areas) beat yellow ones.
{
  let red = 0, yel = 0, nr = 0, ny = 0, keys = 0, looseGear = 0, looseAxe = 0;
  for (const seed of [4242, 7, 99, 1234]) {
    const w = new World(map, seed);
    for (const b of w.breakables) for (const it of b.items) if (it.stats) { if (b.tone === 'red') { red += worth(it.def) * (1 + ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(it.rarity ?? 'common')); nr++; } else { yel += worth(it.def) * (1 + ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(it.rarity ?? 'common')); ny++; } }
    keys += w.breakables.reduce((a, c) => a + c.items.filter((i) => i.def === 'bunker_key').length, 0);
    for (const l of w.loot) { if (l.def === 'axe') looseAxe++; else if (l.item?.stats) looseGear++; }
    ok(!w.loot.some((x) => x.def === 'bunker_key'), `seed ${seed}: no bunker key lying loose`);
  }
  ok(red / nr > yel / ny, `red crates hold better gear than yellow ones (${(red / nr).toFixed(0)} > ${(yel / ny).toFixed(0)})`);
  ok(keys >= 8, `bunker keys are in crates (${keys} over 4 raids)`);
  ok(looseGear === 0 && looseAxe > 0, `loose loot: no armour / ranged weapons, an axe now and then (${looseAxe} axes)`);
  const w = new World(map, 4242);
  ok(w.breakables.every((b) => b.max === (b.tone === 'red' ? 3 : 2)) && w.breakables.some((b) => b.kind === 'barrel') && w.breakables.some((b) => b.kind === 'crate'),
    `${w.breakables.length} breakables: yellow 2 hits, red 3 hits, crates + barrels`);
}

// ---------- Spawns ----------
{
  const w = new World(map, 7);
  const slots = [1, 2, 3, 4].map((id) => w.addPlayer(id).slot);
  ok(new Set(slots).size === 4, `4 players get 4 different spawns ${slots}`);
  let full = false; try { w.addPlayer(5); } catch { full = true; }
  ok(full, 'fifth player refused (private co-op: max 4 per raid, v1.203.0)');
  for (const p of w.players.values()) {
    const ids = w.allowedExtracts(p).map((e) => e.id).join('');
    const side = w.spawnOf(p).side;
    ok(side === 'north' ? ids === 'DE' : ids === 'BE', `${w.spawnOf(p).name} (${side}) may only use ${ids}`);
    p.side = side === 'north' ? 'south' : 'north'; // a 4th party member on the other side's slot uses the party's exits
    const ids2 = w.allowedExtracts(p).map((e) => e.id).join('');
    ok(side === 'north' ? ids2 === 'BE' : ids2 === 'DE', 'party side decides the exits (v1.203.0)');
    delete p.side;
  }
}

// ---------- Extraction rules ----------
// No standard exit is left on the map (v1.123.0): the rules are tested on a test-only standard exit T (south side).
const mapT = { ...map, extracts: [...map.extracts, { id: 'T', type: 'standard' as const, side: 'south' as const, min: { x: 4, y: 0, z: -70 }, max: { x: 14, y: 3, z: -62 } }] };
const mk = (slot: number) => {
  const w = new World(mapT, 11);
  const p = w.addPlayer(1, slot);
  w.ai.enemies = []; // exit rules only (v1.240.0: melee patrols now walk up and fight)
  const step = (n: number, c: Partial<InputCmd> = {}) => { for (let i = 0; i < n; i++) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: p.active, ...c }]])); };
  const put = (id: string, inside = true) => {
    const e = mapT.extracts.find((x) => x.id === id)!;
    p.pos = inside ? { x: e.min.x + 2, y: 0, z: e.min.z + 2 } : { x: e.min.x - 6, y: 0, z: e.min.z - 6 };
    p.prevPos = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 };
  };
  return { w, p, step, put, ev: () => w.drainEvents() };
};
const ST = EXTRACT_TYPES.standard, BU = EXTRACT_TYPES.bunker;
{
  const { w, p, step, put, ev } = mk(0); // N1 → may use T (test standard exit) and D (bunker)
  put('B'); step(5); ok(!p.extracting, 'own-side exit B does nothing for a north spawn');
  put('T'); step(5);
  ok(w.extractInfo(p, mapT.extracts.find((x) => x.id === 'T')!).status === 'locked' && !p.extracting, 'standard T locked at raid start');
  ok(ev().some((e) => e.type === 'extractBlocked'), 'entering a locked zone tells the player why');
  w.raidTimeLeft = w.duration - ST.opensAt; // jump to 5:00 elapsed
  step(2);
  ok(!!p.extracting && p.extracting.id === 'T', 'T opens after 5 minutes and countdown starts');
  step(Math.round(8 / SIM_DT));
  put('T', false); step(2);
  ok(!p.extracting && ev().some((e) => e.type === 'extractCancelled'), 'leaving the zone cancels the countdown');
  put('T'); step(Math.round((ST.countdown - 1) / SIM_DT));
  ok(p.status === 'alive', 'countdown restarted from zero (not done after 14 s)');
  step(Math.round(1.2 / SIM_DT));
  ok(p.status === 'extracted' && p.extractedAt === 'T', `extracted at T after ${ST.countdown} s`);
}
{
  const { w, p, step, put } = mk(3); // S1 → A (standard), B (bunker)
  put('B'); step(3);
  ok(w.extractInfo(p, map.extracts.find((x) => x.id === 'B')!).status === 'requirement' && !p.extracting, 'bunker B without key: key required');
  w.addItem(p, 'bunker_key', 1);
  step(2);
  ok(!!p.extracting && w.extractInfo(p, map.extracts.find((x) => x.id === 'B')!).status === 'extracting', 'bunker open from start; key starts countdown');
  step(Math.round(5 / SIM_DT)); put('B', false); step(2);
  ok(w.count(p, 'bunker_key') === 1, 'cancelled bunker extraction keeps the key');
  put('B'); step(Math.round((BU.countdown + 0.3) / SIM_DT));
  ok(p.status === 'extracted' && w.count(p, 'bunker_key') === 0, `extracted at B after ${BU.countdown} s; key consumed only on success`);
}
{
  const { w, p, step, put } = mk(3);
  w.addItem(p, 'bunker_key', 1); put('B'); step(2);
  const k = p.inv.backpack.findIndex((s) => s?.def === 'bunker_key');
  w.inventoryAction(1, { type: 'drop', from: { kind: 'bp', i: k } }); step(2);
  ok(!p.extracting, 'dropping the key mid-countdown cancels extraction');
}
{
  const { w, p, step } = mk(1);
  w.raidTimeLeft = 0.5; step(60);
  ok(p.status === 'mia', 'raid timeout → missing in action');
  ok(RAID.duration === 900 && new World(map, 1, 120).duration === 120, 'raid length 15 min by default and configurable');
}
{
  const { w, p } = mk(2);
  w.devKill(1);
  ok(p.status === 'dead' && !w.inventoryAction(1, { type: 'quickHeal' }), 'death ends the raid; no more actions');
}
// ---------- Kit carry-over ----------
{
  const s1 = new LocalSession(map, null, 0);
  const p1 = s1.world.players.get(1)!;
  s1.world.addItem(p1, 'akr47', 1); s1.world.addItem(p1, 'watch', 1); s1.world.addItem(p1, 'rounds_hp', 12);
  const kit = JSON.parse(JSON.stringify(p1.inv));
  const s2 = new LocalSession(map, kit);
  const p2 = s2.world.players.get(1)!;
  ok(s2.world.count(p2, 'watch') === 1 && s2.world.count(p2, 'rounds_hp') === 12 && p2.inv.equip.primary?.def === 'akr47', 'extracted kit is carried into the next raid');
  const s3 = new LocalSession(map, null);
  const p3 = s3.world.players.get(1)!;
  ok(p3.inv.backpack.every((x) => !x || x.def === 'planks' || x.def === 'metal_sheet') && p3.inv.equip.melee?.def === 'axe' && !p3.inv.equip.primary, 'after death/timeout: fresh axe + only the starting building materials');
}

// ---------- Combat still works on the new map ----------
{
  const w = new World(map, 5);
  const p = w.addPlayer(1, 4);
  const t = w.targets[0];
  const step = (n: number, c: Partial<InputCmd> = {}) => { for (let i = 0; i < n; i++) w.step(SIM_DT, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: p.active, ...c }]])); };
  p.pos = { x: t.pos.x, y: 0, z: t.pos.z - 1.2 }; step(20);
  step(1, { pitch: 0.2, buttons: Btn.Fire }); step(45, { pitch: 0.2 });
  ok(w.drainEvents().some((e) => e.type === 'hit' && e.weapon === 'axe'), 'axe hits the target');
  w.addItem(p, 'bow', 1); w.addItem(p, 'arrows', 5);
  p.pos = { x: t.pos.x, y: 0, z: t.pos.z - 10 }; step(10, { weapon: 0 });
  step(50, { weapon: 0, buttons: Btn.Fire }); step(60, { weapon: 0 });
  ok(w.drainEvents().some((e) => e.type === 'hit' && e.weapon === 'bow') && w.count(p, 'arrows') === 4, 'bow hits the target and uses an arrow');
}
