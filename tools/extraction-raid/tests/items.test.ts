import { LOOT_MIX } from '../src/sim/lootConfig'; LOOT_MIX.mapMaterialsOnly = false; // the old gear-everywhere loot (v1.220.0: materials only)
// Randomised equipment: rarity odds, stat rolls, uniqueness, balance and loot sources.
import { rollItem, rollRarity, rollFromSource, rollQualityOf, stat, compareStats } from '../src/sim/itemGen';
import { BASE_RARITY_WEIGHTS, LOOT_SOURCES, RARITIES, STAT_RANGES, BONUS_COUNT } from '../src/sim/lootConfig';
import { ITEMS, type Rarity } from '../src/sim/items';
import { makeRng } from '../src/sim/rng';
import { BOW } from '../src/sim/config';
import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { RAID as RAID_CFG } from '../src/sim/config';
RAID_CFG.practiceTarget = true; // the shooting dummy is off in the game; these tests shoot at it
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const rng = makeRng(42);
const N = 200000;

// ---------- Rarity distribution ----------
{
  const n: Record<string, number> = {};
  for (let i = 0; i < N; i++) { const r = rollRarity(BASE_RARITY_WEIGHTS, rng); n[r] = (n[r] ?? 0) + 1; }
  const pct = (r: Rarity) => (100 * (n[r] ?? 0)) / N;
  const near = (r: Rarity, want: number, tol: number) => Math.abs(pct(r) - want) < tol;
  ok(near('common', 50, 1) && near('uncommon', 30, 1) && near('rare', 15, 0.7) && near('epic', 4.5, 0.3) && near('legendary', 0.5, 0.1),
    `rarity odds ${RARITIES.map((r) => `${r} ${pct(r).toFixed(2)}%`).join(', ')}`);
}

// ---------- Stat rolls ----------
{
  const all = Object.keys(STAT_RANGES);
  let inRange = true, relevant = true;
  const uids = new Set<string>();
  const q: Record<string, number[]> = {};
  for (let i = 0; i < 20000; i++) {
    const def = all[i % all.length], rar = RARITIES[i % 5];
    const st = rollItem(def, rar, rng);
    uids.add(st.uid!);
    const R = STAT_RANGES[def];
    for (const [k, v] of Object.entries(st.stats!)) {
      const range = (R.core as any)[k] ?? (R.bonus as any)[k];
      if (!range) { relevant = false; continue; }
      const [a, b] = range; if (v < Math.min(a, b) - 1e-9 || v > Math.max(a, b) + 1e-9) inRange = false;
    }
    (q[rar] ??= []).push(rollQualityOf(st));
  }
  ok(uids.size === 20000, 'every generated item gets a unique id (20000/20000)');
  ok(inRange, 'every stat stays inside its configured range');
  ok(relevant, 'only stats relevant to the item type are rolled');
  const bow = rollItem('bow', 'legendary', rng), axe = rollItem('axe', 'legendary', rng), arm = rollItem('steel_armor', 'legendary', rng);
  ok(!('velocity' in axe.stats!) && !('damage' in arm.stats!) && 'velocity' in bow.stats! && 'reduction' in arm.stats!, 'axe has no projectile stats, armour has no weapon stats');
  const avg = (r: string) => q[r].reduce((a, b) => a + b, 0) / q[r].length;
  ok(RARITIES.every((r, i) => i === 0 || avg(r) > avg(RARITIES[i - 1])), `higher rarity = better rolls (avg quality ${RARITIES.map((r) => avg(r).toFixed(2)).join(' < ')})`);
  const bonus = (r: Rarity) => { const st = rollItem('bow', r, rng); return Object.keys(st.stats!).length - Object.keys(STAT_RANGES.bow.core).length; };
  ok(RARITIES.every((r) => bonus(r) === Math.min(BONUS_COUNT[r], Object.keys(STAT_RANGES.bow.bonus).length)), `bonus attributes grow with rarity (${RARITIES.map(bonus).join(', ')})`);
  let perfect = 0, best = 0; const M = 50000;
  for (let i = 0; i < M; i++) { const qq = rollQualityOf(rollItem('bow', 'legendary', rng)); best = Math.max(best, qq); if (qq > 0.95) perfect++; }
  ok(perfect / M < 0.005 && best > 0.85, `near-perfect rolls are extremely rare even at Legendary (${perfect}/${M} above 95%, best ${(best * 100).toFixed(0)}%)`);
}

// ---------- Bow vs Stone Shooter balance ----------
{
  const dps = (def: string) => {
    let t = 0; const M = 20000;
    for (let i = 0; i < M; i++) {
      const s = rollItem(def, RARITIES[i % 5], rng);
      const cycle = stat(s, 'fireDelay');
      t += (stat(s, 'damage') * stat(s, 'accuracy')) / cycle;
    }
    return t / M;
  };
  const b = dps('bow'), s = dps('stone_shooter');
  const cyc = (def: string) => STAT_RANGES[def].core.fireDelay!.reduce((a, c) => a + c) / 2;
  const rof = (def: string) => 1 / cyc(def);
  ok(Math.abs(b - s) / b < 0.08, `bow and stone shooter are closely balanced (expected DPS ${b.toFixed(1)} vs ${s.toFixed(1)})`);
  ok(rof('stone_shooter') > rof('bow') && STAT_RANGES.stone_shooter.core.damage![1] < STAT_RANGES.bow.core.damage![1], 'shooter fires a bit faster, bow hits a bit harder');
}

// ---------- Comparison ----------
{
  const a = rollItem('bow', 'common', rng), b = rollItem('bow', 'legendary', rng);
  a.stats!.damage = 30; b.stats!.damage = 45;
  const lines = compareStats(b, a); const dmg = lines.find((l) => l.key === 'damage')!;
  ok(dmg.delta > 0 && dmg.deltaText.startsWith('+'), `compare: higher damage marked better (${dmg.deltaText})`);
  const back = compareStats(a, b).find((l) => l.key === 'damage')!;
  ok(back.delta < 0, 'compare: lower damage marked worse');
}

// ---------- Loot sources ----------
{
  const share = (src: string, r: Rarity[]) => { let k = 0; const M = 40000; for (let i = 0; i < M; i++) if (r.includes(rollFromSource(src, rng).rarity!)) k++; return k / M; };
  const leg = (src: string) => share(src, ['legendary']);
  const good = (src: string) => share(src, ['epic', 'legendary']);
  ok(share('scavenger', ['common']) > 0.6, `scavengers mostly drop Common (${(100 * share('scavenger', ['common'])).toFixed(0)}%)`);
  ok(share('bandit', ['epic', 'legendary']) < 0.03, 'bandits rarely go above Rare');
  const rarePlus = (src: string) => share(src, ['rare', 'epic', 'legendary']);
  ok(rarePlus('scavenger') < rarePlus('bandit') && rarePlus('bandit') < rarePlus('elite') && rarePlus('elite') < rarePlus('boss'), `Rare+ odds rise by tier: ${['scavenger', 'bandit', 'elite', 'boss'].map((s) => `${s} ${(100 * rarePlus(s)).toFixed(1)}%`).join(', ')}`);
  ok(good('elite') < good('boss') && good('boss') > 0.3, `boss has the best Epic/Legendary odds (elite ${(100 * good('elite')).toFixed(1)}%, boss ${(100 * good('boss')).toFixed(1)}%)`);
  ok(leg('boss') < 0.1 && leg('low') < 0.01, `Legendary stays rare (boss ${(100 * leg('boss')).toFixed(1)}%, low-tier crate ${(100 * leg('low')).toFixed(2)}%)`);
  ok(good('high') > good('mid') && good('mid') > good('low'), 'central (high-tier) loot is the best');
  const types = new Set<string>();
  for (const src of Object.keys(LOOT_SOURCES)) for (let i = 0; i < 3000; i++) types.add(rollFromSource(src, rng).def);
  ok([...types].every((d) => ITEMS[d].equipment), `loot sources roll equipment only (${[...types].join(', ')})`);
}

// ---------- World loot: equipment + ammo only ----------
{
  const map = buildRaidMap();
  const seen = new Set<string>(); let gear = 0, legendary = 0, total = 0;
  for (let s = 0; s < 20; s++) {
    const w = new World(map, 300 + s);
    const items = [...w.loot.map((l) => l.item ?? { def: l.def, qty: l.qty }), ...w.containers.flatMap((c) => c.items), ...w.ai.enemies.flatMap((e) => e.loot)];
    for (const it of items) { seen.add(it.def); total++; if (it.stats) { gear++; if (it.rarity === 'legendary') legendary++; } }
  }
  const banned = ['watch', 'ring', 'gold_bar', 'gpu', 'circuit', 'water', 'food'];
  ok(!banned.some((d) => seen.has(d)) && seen.has('bandage'), `no old valuables generated, bandages are (items seen (items seen: ${[...seen].join(', ')})`);
  ok([...seen].every((d) => ITEMS[d].equipment || ITEMS[d].category === 'ammo' || d === 'bunker_key' || d === 'bandage' || d === 'bolas' || d === 'factory_note' || d === 'sewer_note' || d === 'freezer_note' || d === 'scrap' || d === 'repair_kit' || ITEMS[d].category === 'building' || ITEMS[d].category === 'backpack'), 'raid loot = equipment, ammo, keys, bandages, bolas, building materials, bags and the dungeon notes');
  ok(gear > 0 && legendary / gear < 0.03, `legendary share of generated gear: ${legendary}/${gear}`);
  const w = new World(map, 77);
  const all = [...w.loot.flatMap((l) => (l.item ? [l.item] : [])), ...w.containers.flatMap((c) => c.items), ...w.ai.enemies.flatMap((e) => e.loot)].filter((x) => x.uid);
  ok(new Set(all.map((x) => x.uid)).size === all.length, `all ${all.length} gear items in a raid have unique ids`);
}

// ---------- Rolled stats change combat ----------
{
  const map = buildRaidMap();
  let seq = 0;
  const shot = (damage: number) => {
    const w = new World(map, 5); w.ai.enemies = [];
    const p = w.addPlayer(1, 4); const t = w.targets[0];
    const bow = rollItem('bow', 'common', makeRng(1)); bow.stats!.damage = damage; bow.stats!.accuracy = 1;
    p.inv.equip.primary = bow; w.addItem(p, 'arrows', 5);
    const step = (n: number, c: any = {}) => { for (let i = 0; i < n; i++) w.step(1 / 60, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 0, yaw: 0, pitch: 0, buttons: 0, weapon: 0, ...c }]])); };
    p.pos = { x: t.pos.x, y: 0, z: t.pos.z - 10 }; step(10);
    step(50, { buttons: 1 }); step(60);
    const hit = w.drainEvents().find((e: any) => e.type === 'hit') as any;
    return { dmg: hit?.damage ?? 0, dur: bow.dur!, max: bow.stats!.durability };
  };
  const lo = shot(30), hi = shot(48);
  ok(hi.dmg > lo.dmg && lo.dmg > 0, `bow damage stat changes the hit (${lo.dmg} vs ${hi.dmg})`);
  ok(lo.dur < lo.max, `weapon durability drops with use (${lo.max} → ${lo.dur})`);
  const speed = (armor: string | null) => {
    const w = new World(map, 5); w.ai.enemies = [];
    const p = w.addPlayer(1, 4);
    if (armor) p.inv.equip.armor = rollItem(armor, 'common', makeRng(2));
    const z0 = p.pos.z, x0 = p.pos.x;
    for (let i = 0; i < 60; i++) w.step(1 / 60, new Map([[1, { seq: ++seq, moveX: 0, moveZ: 1, yaw: 0, pitch: 0, buttons: 0, weapon: 2 }]]));
    return Math.hypot(p.pos.z - z0, p.pos.x - x0);
  };
  const none = speed(null), steel = speed('steel_armor'), leather = speed('leather_armor');
  ok(steel < leather && leather <= none + 1e-6, `heavier armour slows movement (none ${none.toFixed(2)} m, leather ${leather.toFixed(2)} m, steel ${steel.toFixed(2)} m in 1 s)`);
}
