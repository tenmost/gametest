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
for (const [name, opts] of [['pc', { viewport: { width: 1280, height: 720 } }], ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  await pg.goto('file:///home/claude/extraction-proto/dist/index.html'); await pg.waitForTimeout(300);
  await pg.evaluate(() => localStorage.clear());
  const tap = name === 'pc' ? (s) => pg.click(s) : (s) => pg.tap(s);
  await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(200);
  const G = (f) => pg.evaluate(f);
  const info = await G(() => { const g = window.__game, p = g.me; return { side: g.world.spawnOf(p).side, exits: g.world.allowedExtracts(p).map((e) => e.id) }; });
  ok(info.exits.join('') === (info.side === 'north' ? 'CD' : 'B'), `spawned ${info.side}, exits ${info.exits.join('/')}`);
  // Exits are shown ON the minimap (no separate list): count pixels of each status colour.
  const px = (rgb) => pg.$eval('#minimap canvas', (c, rgb) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - rgb[0]) < 6 && Math.abs(d[i + 1] - rgb[1]) < 6 && Math.abs(d[i + 2] - rgb[2]) < 6) n++; return n; }, rgb);
  const GREEN = [61, 255, 138], ORANGE = [255, 179, 71], GREY = [154, 163, 171], BLUE = [95, 211, 255];
  ok(!(await pg.$('#exlist, .exrow')), 'no permanent extraction list on screen');
  const south = info.side === 'south'; // since v1.100.0 the south side only has bunker B (extraction A was deleted)
  ok((south || await px(GREY) > 20) && await px(ORANGE) > 20 && await px(GREEN) === 0, `minimap marks own exits: locked (grey ${await px(GREY)} px) + key needed (orange ${await px(ORANGE)} px)`);
  ok(await pg.$eval('#minimap canvas', (c) => c.width > 40), 'minimap canvas drawn');
  // Standard exit: skip to 5:00, teleport, extract.
  await G(() => { const g = window.__game; g.world.raidTimeLeft = g.world.duration - 301; g.world.addItem(g.me, 'watch', 1); g.world.addItem(g.me, 'bow', 1); if (g.world.spawnOf(g.me).side === 'south') g.world.addItem(g.me, 'bunker_key', 1); });
  await pg.waitForTimeout(150);
  ok(await px(GREEN) > 20, `standard exit turns green on the minimap after 5 min (${await px(GREEN)} px)`);
  await G(() => { const g = window.__game, e = g.world.allowedExtracts(g.me)[0]; g.me.pos = { x: e.min.x + 2, y: 0, z: e.min.z + 2 }; g.me.prevPos = { ...g.me.pos }; });
  await pg.waitForTimeout(800);
  ok(await pg.isVisible('#exbar.show') && /Extracting at/.test(await pg.textContent('#exbar')), `countdown shown: ${(await pg.textContent('#exbar')).replace(/\s+/g, ' ')}`);
  ok(await px(BLUE) > 20, `minimap shows the exit as extracting (${await px(BLUE)} px)`);
  await pg.screenshot({ path: `/tmp/uitest/${name}-extracting.png` });
  await G(() => { const m = window.__game.me; m.extracting.t = 14.5; });
  await pg.waitForTimeout(2200);
  ok(await pg.isVisible('#results.show') && /Successfully extracted/i.test(await pg.textContent('#results h1')), `results: "${await pg.textContent('#results h1')}"`);
  const rsTxt = (await pg.textContent('#results .rs-card')).replace(/\s+/g, ' ');
  ok(/Extracted equipment/.test(rsTxt) && /Arrow Thrower/.test(rsTxt) && !/Gold watch/.test(rsTxt) && !/Total earnings/.test(rsTxt), `results list extracted gear, no money: ${rsTxt.slice(0, 160)}`);
  await pg.screenshot({ path: `/tmp/uitest/${name}-results-extracted.png` });
  await tap('.rs-go'); await pg.waitForTimeout(200); await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(300);
  const kit = await G(() => { const g = window.__game; return { watch: g.world.count(g.me, 'watch'), bow: !!g.me.inv.equip.primary, time: g.world.raidTimeLeft }; });
  ok(kit.watch === 0 && kit.bow && kit.time > 890, 'next raid: watch not kept, bow kept, fresh 15:00 timer');
  // Death loses everything.
  await G(() => window.__game.world.devKill(1));
  await pg.waitForTimeout(1600);
  ok(/Killed in action/i.test(await pg.textContent('#results h1')) && (await pg.$$('.rs-line.lost')).length >= 1, 'death: results show lost items');
  await pg.screenshot({ path: `/tmp/uitest/${name}-results-dead.png` });
  await tap('.rs-go'); await pg.waitForTimeout(200); await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(300);
  const kit2 = await G(() => { const g = window.__game; return { watch: g.world.count(g.me, 'watch'), primary: g.me.inv.equip.primary, melee: g.me.inv.equip.melee?.def }; });
  ok(kit2.watch === 0 && !kit2.primary && kit2.melee === 'axe', 'after death: fresh axe + empty backpack');
  // Timeout.
  await G(() => { window.__game.world.raidTimeLeft = 0.2; });
  await pg.waitForTimeout(1800);
  ok(/Missing in action/i.test(await pg.textContent('#results h1')), 'timeout: missing in action');
  await tap('.rs-go'); await pg.waitForTimeout(200); await tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(300);
  // Bunker exit needs a key.
  await G(() => { const g = window.__game, e = g.world.allowedExtracts(g.me).find((x) => x.type === 'bunker'); g.me.pos = { x: e.min.x + 2, y: 0, z: e.min.z + 2 }; g.me.prevPos = { ...g.me.pos }; });
  await pg.waitForTimeout(300);
  ok(!(await pg.isVisible('#exbar.show')) && /needs Bunker key/.test(await pg.textContent('#msg')), `bunker without key: "${await pg.textContent('#msg')}"`);
  await G(() => { const g = window.__game; g.world.addItem(g.me, 'bunker_key', 1); });
  await pg.waitForTimeout(300);
  ok(await pg.isVisible('#exbar.show'), 'bunker countdown starts once the key is carried');
  await pg.screenshot({ path: `/tmp/uitest/${name}-extracting.png` });
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
