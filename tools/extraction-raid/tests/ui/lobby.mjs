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
for (const [name, opts] of [['pc', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }], ['tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }]]) {
  console.log('==', name);
  const touchDev = !name.startsWith('pc');
  const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  const url = 'file:///home/claude/extraction-proto/dist/index.html';
  await pg.goto(url); await pg.evaluate(() => localStorage.clear()); await pg.goto(url); await pg.waitForTimeout(300);
  const tap = touchDev ? (s) => pg.tap(s) : (s) => pg.click(s);
  const money = async () => +(await pg.textContent('.lb-money')).replace(/[^0-9]/g, '');
  const P = () => pg.evaluate(() => JSON.parse(localStorage.getItem('extraction-proto.profile.v3')));
  const all = (q) => [...q.stash, ...q.loadout.backpack, ...Object.values(q.loadout.equip)].filter(Boolean);
  ok(await pg.isVisible('#lobby.show') && (await money()) === 2500 && !(await pg.isVisible('#touch')), 'opens in lobby with $2,500, no game controls');
  ok(/Melee weapon\s*Axe/.test((await pg.textContent('.lb-lo')).replace(/\s+/g, ' ')) && !!(await P()).loadout.equip.melee.uid, 'loadout shows the starter axe (a rolled item)');
  await pg.screenshot({ path: `/tmp/uitest/${name}-lobby.png` });
  // Shop: equipment only, Common rolls
  await tap('[data-sec=shop]'); await pg.waitForTimeout(80);
  const shopTxt = (await pg.textContent('#lobby')).replace(/\s+/g, ' ');
  ok(!/Bandage|Gold watch|Vest|Bunker key|Arrows|Plate carrier/.test(shopTxt) && /Stone Shooter/.test(shopTxt), 'shop lists only current equipment (no legacy items)');
  await tap('[data-buy=bow]'); await tap('[data-buy=stone_shooter]'); await tap('[data-buy=leather_armor]'); await pg.waitForTimeout(80);
  ok((await money()) === 2500 - 450 - 450 - 380, `bought bow, stone shooter, leather armour → $${await money()}`);
  await tap('[data-buy=steel_armor]'); await pg.waitForTimeout(80);
  ok((await money()) === 270 && await pg.$eval('[data-buy=bow]', (e) => e.classList.contains('no')), 'bought steel armour ($270 left); unaffordable items greyed out');
  if (touchDev) await pg.tap('[data-buy=bow]', { force: true }); else await pg.click('[data-buy=bow]', { force: true });
  await pg.waitForTimeout(80);
  ok((await money()) === 270 && /Not enough money/.test(await pg.textContent('.lb-toast')), 'insufficient funds blocks purchase');
  let pr = await P();
  const ids = all(pr).filter((s) => s.uid).map((s) => s.uid);
  ok(new Set(ids).size === ids.length && pr.stash.filter(Boolean).every((s) => s.rarity === 'common' && s.stats), 'every bought item is a unique Common instance with stats');
  await pg.screenshot({ path: `/tmp/uitest/${name}-shop.png` });
  // Stash: equip bow (drag on PC / tap on touch) + steel armour (double-click / tap), pack the shooter
  await tap('[data-sec=stash]'); await pg.waitForTimeout(80);
  const si = async (def) => (await P()).stash.findIndex((s) => s && s.def === def);
  const bowUid = pr.stash.find((s) => s?.def === 'bow').uid;
  if (!touchDev) {
    const a = await (await pg.$(`.lb-stash .slot[data-ref="st:${await si('bow')}"]`)).boundingBox();
    const c = await (await pg.$('.lb-stash .slot[data-ref="eq:primary"]')).boundingBox();
    await pg.mouse.move(a.x + 15, a.y + 15); await pg.mouse.down(); await pg.mouse.move(a.x + 40, a.y + 40, { steps: 4 }); await pg.mouse.move(c.x + 15, c.y + 15, { steps: 6 }); await pg.mouse.up();
    await pg.waitForTimeout(80);
    await pg.dblclick(`.lb-stash .slot[data-ref="st:${await si('steel_armor')}"]`); await pg.waitForTimeout(80);
  } else {
    await tap(`.lb-stash .slot[data-ref="st:${await si('bow')}"]`); await tap('.ctx [data-act=equip]'); await pg.waitForTimeout(80);
    await tap(`.lb-stash .slot[data-ref="st:${await si('steel_armor')}"]`); await tap('.ctx [data-act=equip]'); await pg.waitForTimeout(80);
  }
  pr = await P();
  ok(pr.loadout.equip.primary?.uid === bowUid && pr.loadout.equip.armor?.def === 'steel_armor', `equip bow + steel armour (${touchDev ? 'tap' : 'drag / double-click'})`);
  // Inspect the leather armour: full stats compared with the equipped steel armour.
  await tap(`.lb-stash .slot[data-ref="st:${await si('leather_armor')}"]`); await pg.waitForTimeout(80);
  const card = await pg.evaluate(() => { const c = document.querySelector('#lobby .ctx.show'); return { t: c.textContent.replace(/\s+/g, ' '), up: c.querySelectorAll('.up').length, down: c.querySelectorAll('.down').length }; });
  ok(/Common/.test(card.t) && /Damage reduction/.test(card.t) && /Compared with equipped/.test(card.t) && /Steel armour/.test(card.t) && card.up + card.down >= 3, `stash card compares leather with equipped steel armour (${card.up} green / ${card.down} red)`);
  await tap(`.lb-stash .slot[data-ref="st:${await si('stone_shooter')}"]`); await tap('.ctx [data-act=equip]'); await pg.waitForTimeout(80);
  pr = await P();
  ok(pr.loadout.equip.secondary?.def === 'stone_shooter', 'stone shooter equipped as secondary');
  await pg.screenshot({ path: `/tmp/uitest/${name}-stash.png` });
  // Play → enter raid
  await tap('[data-sec=play]'); await pg.waitForTimeout(60);
  ok(/Primary weapon\s*Bow/.test((await pg.textContent('.lb-lo')).replace(/\s+/g, ' ')), 'Play screen shows the bow in the loadout');
  await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(300);
  const g = await pg.evaluate(() => { const g = window.__game; return { bow: g.me.inv.equip.primary?.uid, armor: g.me.inv.equip.armor?.def, arrows: g.world.count(g.me, 'arrows'), stones: g.world.count(g.me, 'stones'), lobby: document.getElementById('lobby').classList.contains('show') }; });
  ok(g.bow === bowUid && g.armor === 'steel_armor' && g.arrows === 20 && g.stones === 24 && !g.lobby, 'raid starts with the prepared loadout + 20 arrows + 24 stones');
  ok(!!(await P()).activeRaid, 'profile marks gear as in-raid');
  // Extract with looted gear (plus an old legacy item that must not be kept)
  const loot = await pg.evaluate(() => { const g = window.__game; const l = g.world.loot.find((x) => x.item?.stats); const st = l.item; g.world.loot.splice(g.world.loot.indexOf(l), 1); g.world.addStack(g.me, st); g.world.addItem(g.me, 'watch', 2);
    g.world.raidTimeLeft = g.world.duration - 400; const e = g.world.allowedExtracts(g.me)[0]; g.me.pos = { x: e.min.x + 2, y: 0, z: e.min.z + 2 }; g.me.prevPos = { ...g.me.pos }; return JSON.parse(JSON.stringify(st)); });
  await pg.waitForTimeout(400);
  await pg.evaluate(() => { window.__game.me.extracting.t = 14.6; });
  await pg.waitForTimeout(2000);
  const txt = (await pg.textContent('#results')).replace(/\s+/g, ' ');
  ok(/Successfully extracted/i.test(txt) && /Extracted equipment/.test(txt) && /Bow/.test(txt) && !/Gold watch/.test(txt) && !/Total earnings/.test(txt), `results list gear, no money, no legacy items: ${txt.slice(0, 150)}…`);
  await pg.screenshot({ path: `/tmp/uitest/${name}-results.png` });
  await tap('.rs-go'); await pg.waitForTimeout(200);
  pr = await P();
  ok(await pg.isVisible('#lobby.show') && (await money()) === 270 && pr.money === 270, 'back in lobby, money unchanged (no money rewards)');
  const kept = all(pr).find((s) => s.uid === loot.uid);
  ok(!!kept && JSON.stringify(kept) === JSON.stringify(loot) && pr.loadout.equip.primary?.uid === bowUid && !all(pr).some((s) => s.def === 'watch' || s.def === 'arrows' || s.def === 'stones'), 'looted gear kept with exact stats; ammo and legacy items not kept');
  const again = await pg.evaluate(() => window.__game.profiles.settleRaid({ raidId: 'x', outcome: 'extracted', inventory: window.__game.me.inv, time: 1, extract: 'A' }));
  ok(!again.ok && all(await P()).filter((s) => s.uid === loot.uid).length === 1, 'no second settlement possible (no duplication)');
  // Persistence across reload
  await pg.reload(); await pg.waitForTimeout(300);
  ok((await money()) === 270 && /Primary weapon\s*Bow/.test((await pg.textContent('.lb-lo')).replace(/\s+/g, ' ')) && JSON.stringify(all(await P()).find((s) => s.uid === loot.uid)) === JSON.stringify(loot), 'money, loadout and item stats survive a page reload');
  // Death: loadout lost, stash safe
  const stashBefore = JSON.stringify((await P()).stash);
  await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(200);
  await pg.evaluate(() => window.__game.world.devKill(1)); await pg.waitForTimeout(1600);
  ok(/Killed in action/i.test(await pg.textContent('#results h1')) && /Bow/.test(await pg.textContent('#results')), 'death results list lost bow');
  await tap('.rs-go'); await pg.waitForTimeout(150);
  pr = await P();
  ok(!pr.loadout.equip.primary && !pr.loadout.equip.armor && !pr.loadout.equip.melee && JSON.stringify(pr.stash) === stashBefore && pr.money === 270, 'death: loadout gone, stash + money untouched');
  // No weapon → free axe
  await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => window.__game.me.inv.equip.melee?.def === 'axe'), 'no weapon in loadout: raid starts with a free axe');
  // Close the game mid-raid → counted as lost
  await pg.reload(); await pg.waitForTimeout(300);
  pr = await P();
  ok(!pr.activeRaid && /still running/.test(await pg.textContent('.lb-toast')), 'closing mid-raid counts as lost (notice shown)');
  // Leave raid from pause menu
  await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(200);
  await pg.evaluate(() => { document.getElementById('start').style.display = 'flex'; });
  const onTop = await pg.evaluate(() => { const r = document.getElementById('leaveRaid').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.id === 'leaveRaid'; });
  ok(onTop, 'pause screen shows a reachable Leave raid button');
  await pg.$eval('#leaveRaid', (e) => e.click()); await pg.waitForTimeout(1600);
  ok(/Left the raid/i.test(await pg.textContent('#results h1')), 'leave raid → failed raid results');
  await tap('.rs-go'); await pg.waitForTimeout(150);
  await tap('[data-sec=stats]'); await pg.waitForTimeout(60);
  const st = (await pg.textContent('.lb-stats')).replace(/\s+/g, ' ');
  ok(/4 ?Raids/.test(st) && /1 ?Extracted/.test(st) && /\$0 ?Total earned/.test(st), `statistics: ${st}`);
  await tap('[data-sec=settings]'); await pg.waitForTimeout(60);
  await pg.$eval('[data-set=showFps]', (e) => { e.checked = false; e.dispatchEvent(new Event('input', { bubbles: true })); });
  ok((await P()).settings.showFps === false, 'settings saved');
  await pg.$eval('[data-set=showFps]', (e) => { e.checked = true; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await tap('[data-sec=play]');
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
