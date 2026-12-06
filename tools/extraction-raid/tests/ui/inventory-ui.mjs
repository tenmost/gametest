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
const devices = [
  ['pc', { viewport: { width: 1280, height: 720 } }],
  ['tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }],
  ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }],
];
for (const [name, opts] of devices) {
  const touch = name !== 'pc';
  const ctx = await b.newContext(opts);
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  await pg.goto('file:///home/claude/extraction-proto/dist/index.html');
  await pg.waitForTimeout(300);
  await pg.click('[data-act=enter]'); await pg.waitForTimeout(150);
  const tap = touch ? (s) => pg.tap(s) : (s) => pg.click(s);
  await pg.evaluate(() => { const g = window.__game; const p = g.world.players.get(1); for (const [d, q] of [['bow',1],['arrows',25],['bandage',3],['water',2],['food',2],['watch',1],['ring',2],['circuit',1]]) g.world.addItem(p, d, q); g.world.devDamage(1, 30); });
  await pg.waitForTimeout(100);
  await pg.screenshot({ path: `/tmp/uitest/${name}-hud.png` });
  if (touch) await pg.tap('#bagBtn'); else await pg.keyboard.press('Tab');
  await pg.waitForTimeout(150);
  // select bandage → Add to hotbar
  const bi = await pg.evaluate(() => window.__game.world.players.get(1).inv.backpack.findIndex((s) => s?.def === 'bandage'));
  await tap(`.slot[data-ref="bp:${bi}"]`); await pg.waitForTimeout(100);
  await tap('.ctx [data-act=quick]'); await pg.waitForTimeout(100);
  if (!touch) {
    // drag water onto hotbar slot 5
    const wi = await pg.evaluate(() => window.__game.world.players.get(1).inv.backpack.findIndex((s) => s?.def === 'water'));
    const a = await (await pg.$(`.slot[data-ref="bp:${wi}"]`)).boundingBox();
    const h = await (await pg.$('.in-inv .hb[data-ref="hb:4"]')).boundingBox();
    await pg.mouse.move(a.x + 20, a.y + 20); await pg.mouse.down(); await pg.mouse.move(a.x + 50, a.y + 50, { steps: 4 }); await pg.mouse.move(h.x + 20, h.y + 20, { steps: 6 }); await pg.mouse.up();
  } else {
    const fi = await pg.evaluate(() => window.__game.world.players.get(1).inv.backpack.findIndex((s) => s?.def === 'food'));
    await tap(`.slot[data-ref="bp:${fi}"]`); await tap('.ctx [data-act=move]'); await tap('.in-inv .hb[data-ref="hb:5"]');
  }
  await pg.waitForTimeout(100);
  // select watch to show the context card for screenshot
  const wi2 = await pg.evaluate(() => window.__game.world.players.get(1).inv.backpack.findIndex((s) => s?.def === 'watch'));
  await tap(`.slot[data-ref="bp:${wi2}"]`); await pg.waitForTimeout(150);
  await pg.screenshot({ path: `/tmp/uitest/${name}-inv.png` });
  const quick = await pg.evaluate(() => window.__game.world.players.get(1).inv.quick);
  // close and use bandage from HUD hotbar (key 4 on PC, tap on touch)
  if (touch) await pg.tap('[data-act=close]'); else await pg.keyboard.press('Tab');
  await pg.waitForTimeout(100);
  if (touch) await pg.tap('.hud-bar .hb[data-ref="hb:3"]'); else await pg.keyboard.press('Digit4');
  await pg.waitForTimeout(3300);
  const st = await pg.evaluate(() => { const g = window.__game, p = g.world.players.get(1); return { hp: p.hp, band: g.world.count(p, 'bandage'), active: p.active }; });
  const hbq = await pg.$eval('.hud-bar .hb[data-ref="hb:3"] .hq', (e) => e.textContent);
  // weapon switch via hotbar 1
  if (touch) await pg.tap('.hud-bar .hb[data-ref="hb:0"]'); else await pg.keyboard.press('Digit1');
  await pg.waitForTimeout(100);
  const act = await pg.evaluate(() => window.__game.world.players.get(1).active);
  console.log(name, { quick, ...st, hotbarBandageQty: hbq, activeAfterKey1: act, errs });
  await pg.screenshot({ path: `/tmp/uitest/${name}-hud2.png` });
  await ctx.close();
}
await b.close();
