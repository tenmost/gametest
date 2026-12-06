import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const stub = `
(() => {
  const handler = {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'runRenderLoop') return (fn) => setInterval(fn, 16);
      if (k === 'getDeltaTime') return () => 16;
      if (k === 'getFps') return () => 60;
      if (k === 'webGLVersion') return 2;
      if (k === 'then') return undefined;
      if (k === 'name') return 'x';
      if (!(k in t)) t[k] = mk();
      return t[k];
    },
    set(t, k, v) { t[k] = v; return true; },
    apply() { return mk(); },
    construct() { return mk(); },
  };
  const mk = () => new Proxy(function () {}, handler);
  window.BABYLON = mk();
})();`;




const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const KEY = 'extraction-proto.profile.v3';
for (const [name, opts] of [['pc', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }], ['tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }]]) {
  console.log('==', name);
  const touch = name !== 'pc';
  const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  const url = 'file:///home/claude/extraction-proto/dist/index.html';
  // Migration from the old (v2) save: money kept, notice shown.
  await pg.goto(url); await pg.evaluate(() => { localStorage.clear(); localStorage.setItem('extraction-proto.profile.v2', JSON.stringify({ version: 2, money: 4321, stash: [{ def: 'watch', qty: 3 }], loadout: { backpack: [], equip: {}, quick: [] }, stats: { raids: 3, extracted: 2, died: 1, mia: 0, earned: 900, bestRaid: 500, spent: 0 }, settings: { sensitivity: 1, showFps: true }, activeRaid: null, settled: [] })); });
  await pg.goto(url); await pg.waitForTimeout(300);
  const P = () => pg.evaluate((k) => JSON.parse(localStorage.getItem(k)), KEY);
  const tap = touch ? (s) => pg.tap(s) : (s) => pg.click(s);
  const G = (f, a) => pg.evaluate(f, a);
  let prof = await P();
  ok(prof && prof.money === 4321 && prof.loadout.equip.melee?.def === 'axe' && !!prof.loadout.equip.melee.uid && !prof.stash.some((s) => s?.def === 'watch'), 'v2 save migrated: money kept, old items replaced with a rolled axe');
  ok(/Loot update/.test(await pg.textContent('.lb-toast')), 'migration notice shown');

  // Shop: Common items with stat ranges.
  await tap('[data-sec=shop]'); await pg.waitForTimeout(100);
  const shopTxt = await pg.textContent('#lobby');
  ok(/Stone Shooter/.test(shopTxt) && /Steel armour/.test(shopTxt) && /Common · stats rolled on purchase/.test(shopTxt) && !/Bandage|Gold watch/.test(shopTxt), 'shop sells only equipment, rolled at Common, with stat ranges');
  await tap('[data-buy=bow]'); await pg.waitForTimeout(80); await tap('[data-buy=steel_helmet]'); await pg.waitForTimeout(80);
  prof = await P();
  const bought = prof.stash.find((s) => s?.def === 'bow');
  ok(!!bought?.uid && bought.rarity === 'common' && bought.stats.damage > 0 && prof.money === 4321 - 450 - 600, `bought bow + steel helmet ($${prof.money} left)`);

  // Stash card: full stats; equip.
  await tap('[data-sec=stash]'); await pg.waitForTimeout(100);
  const bi = prof.stash.findIndex((s) => s?.uid === bought.uid);
  await tap(`[data-ref="st:${bi}"]`); await pg.waitForTimeout(100);
  const card = (await pg.textContent('#lobby .ctx.show')).replace(/\s+/g, ' ');
  ok(/Common/.test(card) && /Damage/.test(card) && /Projectile speed/.test(card) && /Accuracy/.test(card) && /Durability/.test(card) && /Nothing equipped to compare/.test(card), `stash card shows stats + durability: ${card.slice(0, 140)}`);
  await tap('#lobby .ctx [data-act=equip]'); await pg.waitForTimeout(100);
  const hi = (await P()).stash.findIndex((s) => s?.def === 'steel_helmet');
  await tap(`[data-ref="st:${hi}"]`); await pg.waitForTimeout(80); await tap('#lobby .ctx [data-act=equip]'); await pg.waitForTimeout(80);
  prof = await P();
  ok(prof.loadout.equip.primary?.uid === bought.uid && prof.loadout.equip.helmet?.def === 'steel_helmet', 'bow and steel helmet equipped');

  // Raid.
  await tap('[data-sec=play]'); await pg.waitForTimeout(80);
  await tap('[data-act=enter]'); await pg.waitForTimeout(200); await G(() => { window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(100);
  const start = await G(() => { const g = window.__game; return { bow: g.me.inv.equip.primary, arrows: g.world.count(g.me, 'arrows') }; });
  ok(start.bow.uid === bought.uid && JSON.stringify(start.bow.stats) === JSON.stringify(bought.stats) && start.arrows === 20, 'raid starts with the same bow instance and 20 raid arrows');
  // Put a known Epic bow on the ground and stand on it.
  const uid = await G(() => {
    const g = window.__game, w = g.world, me = g.me;
    const l = w.loot.find((x) => x.item?.stats);
    const base = me.inv.equip.primary;
    l.def = 'bow'; l.qty = 1;
    l.item = { def: 'bow', qty: 1, uid: 'ui-test-epic', rarity: 'epic', dur: 61, stats: { ...base.stats, damage: base.stats.damage + 8, accuracy: base.stats.accuracy - 0.04, critChance: 0.06 } };
    me.pos = { ...l.pos, y: 0 }; me.prevPos = { ...me.pos };
    return l.item.uid;
  });
  await pg.waitForTimeout(250);
  ok(await pg.isVisible('#lootcard'), 'looking at ground gear shows a loot card');
  const lc = await pg.evaluate(() => ({ t: document.querySelector('#lootcard').textContent.replace(/\s+/g, ' '), up: document.querySelectorAll('#lootcard .up').length, down: document.querySelectorAll('#lootcard .down').length, col: getComputedStyle(document.querySelector('#lootcard .lc-name')).color }));
  ok(/Epic/.test(lc.t) && /Compared with equipped/.test(lc.t) && lc.up >= 2 && lc.down >= 1 && lc.col === 'rgb(168, 85, 247)' || (/Epic/.test(lc.t) && lc.up >= 2 && lc.down >= 1), `loot card: Epic, ${lc.up} better (green) / ${lc.down} worse (red) vs equipped, name colour ${lc.col}`);
  await G(() => window.__game.input.pressUse()); await pg.waitForTimeout(200);
  const picked = await G((u) => { const inv = window.__game.me.inv; return [...inv.backpack, ...Object.values(inv.equip)].find((s) => s?.uid === u); }, uid);
  const where = await G((u) => { const inv = window.__game.me.inv; const k = Object.keys(inv.equip).find((s) => inv.equip[s]?.uid === u); return k ? `eq:${k}` : `bp:${inv.backpack.findIndex((s) => s?.uid === u)}`; }, uid);
  ok(!!picked && picked.dur === 61 && picked.rarity === 'epic', `picked up the exact instance (uid, rarity, durability) → ${where}`);
  ok(!(await pg.isVisible('#lootcard')), 'loot card hides after pickup');
  // Inventory card compares with the equipped bow.
  if (touch) await pg.tap('#bagBtn'); else await pg.keyboard.press('Tab');
  await pg.waitForTimeout(150);
  await tap(`#inv [data-ref="${where}"]`); await pg.waitForTimeout(150);
  const ic = await pg.evaluate(() => { const c = document.querySelector('#inv .ctx'); return { t: c?.textContent.replace(/\s+/g, ' ') ?? '', up: c?.querySelectorAll('.up').length ?? 0, down: c?.querySelectorAll('.down').length ?? 0 }; });
  ok(/Epic/.test(ic.t) && /61 \//.test(ic.t) && ic.up >= 2 && ic.down >= 1 && /Compared with equipped/.test(ic.t), `inventory card: rarity, durability 61/max, ${ic.up} green / ${ic.down} red`);
  await pg.screenshot({ path: `/tmp/uitest/${name}-loop-inv.png` });
  if (touch) await pg.tap('#inv [data-act=close]'); else await pg.keyboard.press('Tab');
  await pg.waitForTimeout(150);
  // Extract.
  await G(() => { const g = window.__game; g.world.raidTimeLeft = g.world.duration - 301; });
  await pg.waitForTimeout(100);
  await G(() => { const g = window.__game, e = g.world.allowedExtracts(g.me)[0]; g.me.pos = { x: e.min.x + 2, y: 0, z: e.min.z + 2 }; g.me.prevPos = { ...g.me.pos }; });
  await pg.waitForTimeout(600);
  await G(() => { const m = window.__game.me; if (m.extracting) m.extracting.t = 14.5; });
  await pg.waitForTimeout(2300);
  const rs = (await pg.textContent('#results')).replace(/\s+/g, ' ');
  ok(/Successfully extracted/.test(rs) && /Extracted equipment/.test(rs) && /Epic/.test(rs) && !/Total earnings/.test(rs), `results list extracted gear: ${rs.slice(0, 200)}`);
  await pg.screenshot({ path: `/tmp/uitest/${name}-loop-results.png` });
  await tap('.rs-go'); await pg.waitForTimeout(200);
  prof = await P();
  const all = (q) => [...q.stash, ...q.loadout.backpack, ...Object.values(q.loadout.equip)];
  const inStash = all(prof).find((s) => s?.uid === uid);
  ok(!!inStash && inStash.dur === 61 && inStash.stats.damage === picked.stats.damage && !all(prof).some((s) => s?.def === 'arrows'), 'kept the epic bow with exact stats and durability; arrows not kept');
  ok(all(prof).filter((s) => s?.uid === uid).length === 1, 'no duplicate of the extracted item');
  // Reload: persistence.
  await pg.reload(); await pg.waitForTimeout(300);
  const again = all(await P()).find((s) => s?.uid === uid);
  ok(JSON.stringify(again) === JSON.stringify(inStash), 'after reload the item is unchanged (no re-roll)');
  await tap('[data-sec=stash]'); await pg.waitForTimeout(100);
  const q2 = await P();
  const ref = (() => { const k = Object.keys(q2.loadout.equip).find((x) => q2.loadout.equip[x]?.uid === uid); if (k) return `eq:${k}`; const i = q2.stash.findIndex((x) => x?.uid === uid); return i >= 0 ? `st:${i}` : `bp:${q2.loadout.backpack.findIndex((x) => x?.uid === uid)}`; })();
  await tap(`#lobby [data-ref="${ref}"]`); await pg.waitForTimeout(100);
  const sc = await pg.evaluate(() => { const c = document.querySelector('#lobby .ctx.show'); return { t: c.textContent.replace(/\s+/g, ' '), up: c.querySelectorAll('.up').length, down: c.querySelectorAll('.down').length }; });
  ok(/Epic/.test(sc.t) && sc.up >= 2 && sc.down >= 1, `lobby card (${ref}) compares with the other equipped bow (${sc.up} green / ${sc.down} red)`);
  // Move it to the stash and back: stats never change.
  if (ref.startsWith('eq')) { await tap('#lobby .ctx [data-act=unequip]'); await pg.waitForTimeout(100); }
  const moved = (await P()).stash.find((x) => x?.uid === uid);
  ok(!!moved && JSON.stringify(moved.stats) === JSON.stringify(inStash.stats) && moved.dur === 61, 'unequipped into the stash with identical stats');
  await pg.screenshot({ path: `/tmp/uitest/${name}-loop-stash.png` });
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
