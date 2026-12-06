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


// Touch HUD editor: move / resize / fade controls, Save / Cancel / Reset, saved in the profile, used in the raid.
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };
for (const [name, opts] of [['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }], ['tablet', { viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  const url = 'file:///home/claude/extraction-proto/dist/index.html';
  await pg.goto(url); await pg.evaluate(() => localStorage.clear()); await pg.goto(url); await pg.waitForTimeout(300);
  const P = () => pg.evaluate(() => JSON.parse(localStorage.getItem('extraction-proto.profile.v3')));
  const box = async (sel) => { const r = await (await pg.$(sel)).boundingBox(); return { ...r, cx: r.x + r.width / 2, cy: r.y + r.height / 2 }; };
  const cdp = await ctx.newCDPSession(pg);
  const drag = async (from, to, steps = 8) => {
    const c = cdp;
    const t = (type, x, y) => c.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
    await t('touchStart', from.x, from.y);
    for (let i = 1; i <= steps; i++) await t('touchMove', from.x + (to.x - from.x) * i / steps, from.y + (to.y - from.y) * i / steps);
    await t('touchEnd'); await pg.waitForTimeout(80);
  };
  const W = opts.viewport.width, H = opts.viewport.height;
  const fire0 = await (async () => { await pg.tap('[data-act=enter]'); await pg.waitForTimeout(300); const r = await box('#touch [data-b=fire]'); return r; })();
  await pg.evaluate(() => window.__game.world.devKill(1)); await pg.waitForTimeout(1600); await pg.tap('.rs-go'); await pg.waitForTimeout(200);

  // Open from Settings
  await pg.tap('[data-sec=settings]'); await pg.waitForTimeout(60);
  ok(/Default layout/.test(await pg.textContent('#lobby')), 'settings: Touch controls entry, default layout');
  await pg.tap('[data-act=hud]'); await pg.waitForTimeout(150);
  const handles = await pg.$$eval('.he-h', (h) => h.filter((x) => x.style.display !== 'none' && x.offsetWidth > 0).map((x) => x.dataset.id));
  ok(await pg.isVisible('#hudEdit.show') && handles.length === 10, `editor open with all 10 controls: ${handles.join(',')}`);
  const f1 = await box('#touch [data-b=fire]');
  ok(Math.abs(f1.cx - fire0.cx) < 2 && Math.abs(f1.cy - fire0.cy) < 2, 'editor shows the controls at their default places');
  await pg.screenshot({ path: `/tmp/uitest/${name}-hudedit-open.png` });

  // Move ATTACK to the left-centre, resize to 150 %, opacity 50 %
  const target = { x: W * 0.35, y: H * 0.45 };
  await drag({ x: f1.cx, y: f1.cy }, target);
  let f2 = await box('#touch [data-b=fire]');
  ok(Math.abs(f2.cx - target.x) < 3 && Math.abs(f2.cy - target.y) < 3, `drag moves ATTACK (${f2.cx.toFixed(0)},${f2.cy.toFixed(0)})`);
  await pg.$eval('[data-he=s]', (e) => { e.value = '150'; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await pg.$eval('[data-he=a]', (e) => { e.value = '50'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(80);
  f2 = await box('#touch [data-b=fire]');
  const op = await pg.$eval('#touch [data-b=fire]', (e) => getComputedStyle(e).opacity);
  ok(Math.abs(f2.width / f1.width - 1.5) < 0.03 && Math.abs(+op - 0.5) < 0.01, `size slider 150 % (${(f2.width / f1.width).toFixed(2)}×), opacity ${op}`);
  // Corner knob resize
  const k = await box('.he-h.sel .he-k');
  await drag({ x: k.cx, y: k.cy }, { x: f2.cx + (k.cx - f2.cx) * 0.7, y: f2.cy + (k.cy - f2.cy) * 0.7 });
  const f3 = await box('#touch [data-b=fire]');
  ok(f3.width < f2.width * 0.85 && Math.abs(f3.cx - f2.cx) < 3, `corner knob resizes around the centre (${(f3.width / f1.width).toFixed(2)}×)`);
  // Keep on screen
  await drag({ x: f3.cx, y: f3.cy }, { x: W + 200, y: -100 });
  const f4 = await box('#touch [data-b=fire]');
  ok(f4.x >= -1 && f4.y >= -1 && f4.x + f4.width <= W + 1 && f4.y + f4.height <= H + 1, 'a control can not be pushed off screen');
  // Cancel → back to default
  await pg.tap('[data-he=cancel]'); await pg.waitForTimeout(100);
  ok(!(await pg.isVisible('#hudEdit.show')) && !(await P()).settings.hudLayout, 'Cancel: nothing saved');
  await pg.tap('[data-act=hud]'); await pg.waitForTimeout(150);
  const f5 = await box('#touch [data-b=fire]');
  ok(Math.abs(f5.cx - fire0.cx) < 2, 'Cancel restored the default position');

  // Real layout: fire, joystick, minimap, bag moved; Save
  await drag({ x: f5.cx, y: f5.cy }, target);
  const j = await box('#touch .joy-base'); const jt = { x: W * 0.22, y: H * 0.55 };
  await drag({ x: j.cx, y: j.cy }, jt);
  const m = await box('#minimap'); const mt = { x: W * 0.12, y: H * 0.25 };
  await drag({ x: m.cx, y: m.cy }, mt);
  await pg.$eval('[data-he=s]', (e) => { e.value = '130'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await pg.waitForTimeout(60);
  const bag = await box('#bagBtn');
  await drag({ x: bag.cx, y: bag.cy }, { x: W * 0.5, y: H * 0.18 });
  await pg.screenshot({ path: `/tmp/uitest/${name}-hudedit-custom.png` });
  await pg.tap('[data-he=save]'); await pg.waitForTimeout(150);
  let lay = (await P()).settings.hudLayout;
  ok(lay && lay.fire && lay.joystick && lay.minimap && lay.bag && Math.abs(lay.minimap.s - 1.3) < 0.01 && /Custom layout in use/.test(await pg.textContent('#lobby')), `Save stores the layout in the profile (${Object.keys(lay || {}).join(',')})`);

  // Survives a reload and is used in the raid
  await pg.reload(); await pg.waitForTimeout(300);
  await pg.tap('[data-act=enter]'); await pg.waitForTimeout(300); await pg.evaluate(() => { window.__game.world.ai.enemies.length = 0; });
  const rf = await box('#touch [data-b=fire]'), rj = await box('#touch .joy-base'), rm = await box('#minimap'), rb = await box('#bagBtn');
  ok(Math.abs(rf.cx - target.x) < 3 && Math.abs(rj.cx - jt.x) < 3 && Math.abs(rm.cx - mt.x) < 3 && Math.abs(rb.cx - W * 0.5) < 3, 'after a reload the raid uses the saved layout');
  ok(await pg.$eval('#minimap canvas', (c) => c.width > 40 && c.getContext('2d').getImageData(c.width / 2, c.height / 2, 1, 1).data[3] > 0), 'moved minimap still draws');
  // Multitouch still works on the moved controls: joystick + ATTACK held together
  const c = cdp;
  const pos0 = await pg.evaluate(() => ({ ...window.__game.me.pos }));
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rj.cx, y: rj.cy, id: 1 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rj.cx, y: rj.cy - rj.width * 0.45, id: 1 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rj.cx, y: rj.cy - rj.width * 0.45, id: 1 }, { x: rf.cx, y: rf.cy, id: 2 }] });
  await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: rj.cx, y: rj.cy - rj.width * 0.45, id: 1 }, { x: rf.cx + 60, y: rf.cy, id: 2 }] });
  await pg.waitForTimeout(400);
  const live = await pg.evaluate(() => ({ mz: window.__game.input.moveZ, fire: window.__game.input.fire, pos: { ...window.__game.me.pos }, yaw: window.__game.me.yaw }));
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pg.waitForTimeout(100);
  ok(live.mz > 0.5 && live.fire && Math.hypot(live.pos.x - pos0.x, live.pos.z - pos0.z) > 0.3, `moved joystick + ATTACK work together (moveZ ${live.mz.toFixed(2)}, fire ${live.fire})`);
  const rj2 = await box('#touch .joy-base');
  ok(Math.abs(rj2.cx - jt.x) < 3, 'joystick returns to its custom resting place');
  // In-raid access from the inventory
  await pg.tap('#bagBtn'); await pg.waitForTimeout(500);
  await pg.tap('#inv [data-act=hud]'); await pg.waitForTimeout(150);
  ok(await pg.isVisible('#hudEdit.show') && !(await pg.isVisible('#inv.show')), 'inventory ⚙ Controls opens the editor during a raid');
  await pg.tap('[data-he=reset]'); await pg.waitForTimeout(80);
  const d = await box('#touch [data-b=fire]');
  ok(Math.abs(d.cx - fire0.cx) < 2, 'Reset to default shows the default layout');
  await pg.tap('[data-he=save]'); await pg.waitForTimeout(150);
  ok(!(await P()).settings.hudLayout && await pg.isVisible('#touch'), 'saved default: layout removed from the profile, controls back');
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
process.exitCode = fails ? 1 : 0;
