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
const G = (pg, f) => pg.evaluate(f);
async function boot(opts) {
  const ctx = await b.newContext(opts); const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.route('**/cdn.jsdelivr.net/**', (r) => r.abort());
  await pg.addInitScript(stub);
  await pg.goto('file:///home/claude/extraction-proto/dist/index.html'); await pg.waitForTimeout(300);
  return { ctx, pg, errs };
}
const center = async (pg, sel) => { const r = await (await pg.$(sel)).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
const me = (pg) => G(pg, () => { const g = window.__game, p = g.world.players.get(1); return { x: p.pos.x, z: p.pos.z, yaw: g.input.yaw, pitch: g.input.pitch, mx: g.input.moveX, mz: g.input.moveZ, sprint: g.input.sprint, fire: g.input.fire, aim: g.input.aim, crouch: p.crouch, active: p.active, hp: p.hp, draw: p.draw, arrows: g.world.count(p, 'arrows'), band: g.world.count(p, 'bandage'), arrowsInAir: g.world.arrows.length, bp: p.inv.backpack.map((s) => s && s.def) }; });

for (const [name, vp] of [['phone', { width: 844, height: 390 }], ['tablet', { width: 1180, height: 820 }]]) {
  console.log('==', name);
  const { ctx, pg, errs } = await boot({ viewport: vp, hasTouch: true, isMobile: true });
  const cdp = await ctx.newCDPSession(pg);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  await pg.tap('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(150);
  ok(await pg.isVisible('#touch .joy-base') && await pg.isVisible('#touch .tb.fire'), 'touch controls visible');
  await G(pg, () => { const g = window.__game, p = g.world.players.get(1); g.world.addItem(p, 'bow', 1); g.world.addItem(p, 'arrows', 10); g.world.addItem(p, 'bandage', 2); p.pos = { x: -20, y: 0, z: 35 }; // open yard north of the warehouse p.prevPos = { ...p.pos }; g.world.loot.length = 0; });

  // 1. Move + look + attack at the same time (3 fingers)
  const joy = await center(pg, '#touch .joy-base');
  const fire = await center(pg, '#touch .tb.fire');
  const lookP = { x: vp.width * 0.6, y: vp.height * 0.35 };
  await pg.tap('.hud-bar .hb[data-ref="hb:0"]'); await pg.waitForTimeout(100); // select bow
  const s0 = await me(pg);
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 1 }]);
  await touch('touchMove', [{ x: joy.x, y: joy.y - 50, id: 1 }]);
  await touch('touchStart', [{ x: joy.x, y: joy.y - 50, id: 1 }, { x: lookP.x, y: lookP.y, id: 2 }]);
  await touch('touchStart', [{ x: joy.x, y: joy.y - 50, id: 1 }, { x: lookP.x, y: lookP.y, id: 2 }, { x: fire.x, y: fire.y, id: 3 }]);
  for (let i = 1; i <= 10; i++) { await touch('touchMove', [{ x: joy.x, y: joy.y - 50, id: 1 }, { x: lookP.x + i * 8, y: lookP.y, id: 2 }, { x: fire.x, y: fire.y, id: 3 }]); await pg.waitForTimeout(40); }
  await pg.waitForTimeout(500);
  const s1 = await me(pg);
  ok(s1.mz > 0.5 && Math.hypot(s1.x - s0.x, s1.z - s0.z) > 0.5, `joystick moves player (${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)} m)`);
  ok(Math.abs(s1.yaw - s0.yaw) > 0.2, `swipe rotates camera while moving (Δyaw ${(s1.yaw - s0.yaw).toFixed(2)})`);
  ok(s1.fire && s1.arrows === s0.arrows - 1 && s1.draw === 0, `FIRE tap shoots at once while moving + looking (arrows ${s0.arrows}→${s1.arrows}, no draw bar)`);
  await touch('touchEnd', [{ x: joy.x, y: joy.y - 50, id: 1 }, { x: lookP.x + 80, y: lookP.y, id: 2 }]);
  await pg.waitForTimeout(50);
  await touch('touchEnd', []);
  await pg.waitForTimeout(200);
  const s2 = await me(pg);
  ok(s2.arrows === s0.arrows - 1 && !s2.fire && s2.mz === 0, `holding FIRE did not keep shooting; release stops movement (arrows ${s0.arrows}→${s2.arrows})`);

  // 2. Finger on a button does not rotate camera
  const jump = await center(pg, '#touch .tb.jump');
  const y0 = (await me(pg)).yaw;
  await touch('touchStart', [{ x: jump.x, y: jump.y, id: 5 }]);
  for (let i = 1; i <= 6; i++) await touch('touchMove', [{ x: jump.x - i * 20, y: jump.y, id: 5 }]);
  await touch('touchEnd', []);
  ok(Math.abs((await me(pg)).yaw - y0) < 1e-6, 'dragging from JUMP does not rotate camera');

  // 3. Sprint zone + lock
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 6 }]);
  const R = (await pg.$eval('#touch .joy-base', (e) => e.offsetWidth)) / 2;
  await touch('touchMove', [{ x: joy.x, y: joy.y - R * 1.6, id: 6 }]); await pg.waitForTimeout(60);
  const sp = await me(pg);
  ok(sp.sprint && sp.mz > 0.9, 'pushing joystick past the ring sprints');
  await touch('touchEnd', []); await pg.waitForTimeout(300);
  const lock = await me(pg);
  ok(lock.sprint && lock.mz === 1 && await pg.isVisible('.chip.sprint'), 'releasing in sprint zone locks sprint (status chip shown)');
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 7 }]); await touch('touchEnd', []);
  ok(!(await me(pg)).sprint, 'touching joystick again cancels sprint lock');

  // 4. Crouch / aim toggles, aim zoom slows look
  await pg.tap('#touch .tb.crouch'); await pg.waitForTimeout(80);
  ok((await me(pg)).crouch, 'crouch button crouches');
  await pg.tap('#touch .tb.crouch'); await pg.tap('#touch .tb.aim'); await pg.waitForTimeout(400);
  const ls = await G(pg, () => window.__game.input.lookScale);
  ok((await me(pg)).aim && ls < 0.8, `aim button zooms (look scale ${ls.toFixed(2)})`);
  await pg.tap('#touch .tb.aim');
  ok(!(await pg.isVisible('#touch .tb.reload')), 'reload button hidden (no reloadable weapon yet)');

  // 5. Contextual loot button
  await G(pg, () => { const g = window.__game, p = g.world.players.get(1); g.world.loot.push({ id: 77777, def: 'water', qty: 1, pos: { x: p.pos.x + 0.4, y: p.pos.y, z: p.pos.z } }); });
  await pg.waitForTimeout(150);
  const useVis = await pg.isVisible('#touch .tb.use');
  const useLabel = await pg.textContent('#touch .use-l');
  await pg.tap('#touch .tb.use'); await pg.waitForTimeout(100);
  ok(useVis && /Water/.test(useLabel) && (await me(pg)).bp.includes('water'), `loot button appears ("${useLabel}") and picks up`);
  ok(!(await pg.isVisible('#touch .tb.use')), 'loot button hides when nothing is near');

  // 6. Hotbar: weapon switch + bandage
  await pg.tap('.hud-bar .hb[data-ref="hb:2"]'); await pg.waitForTimeout(80);
  ok((await me(pg)).active === 2 && await pg.$eval('.hud-bar .hb[data-ref="hb:2"]', (e) => e.classList.contains('active')), 'hotbar tap switches to melee + highlights');
  await G(pg, () => { window.__game.session.inventoryAction({ type: 'assignQuick', index: 0, def: 'bandage' }); window.__game.world.devDamage(1, 40); });
  await pg.tap('.hud-bar .hb[data-ref="hb:3"]'); await pg.waitForTimeout(3300);
  const h = await me(pg);
  ok(h.hp === 85 && h.band === 1 && (await pg.textContent('.hud-bar .hb[data-ref="hb:3"] .hq')) === '1', 'hotbar bandage heals 60→85, quantity updates to 1');

  // 7. Inventory: open via top bag, touch-drag an item to another slot
  await pg.tap('#bagBtn'); await pg.waitForTimeout(150);
  ok(await pg.isVisible('#inv.show') && !(await pg.isVisible('#touch')), 'bag button opens inventory, game buttons hidden');
  const from = await G(pg, () => window.__game.world.players.get(1).inv.backpack.findIndex((s) => s?.def === 'water'));
  const a = await center(pg, `.slot[data-ref="bp:${from}"]`), c = await center(pg, '.slot[data-ref="bp:19"]');
  await touch('touchStart', [{ x: a.x, y: a.y, id: 9 }]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [{ x: a.x + (c.x - a.x) * i / 8, y: a.y + (c.y - a.y) * i / 8, id: 9 }]);
  await touch('touchEnd', []); await pg.waitForTimeout(100);
  ok((await me(pg)).bp[19] === 'water', 'touch drag moves item to another slot');
  await pg.tap('.slot[data-ref="bp:19"]'); await pg.waitForTimeout(100);
  ok(await pg.isVisible('.ctx.show [data-act=drop]'), 'tap shows item actions');
  await pg.tap('.ctx [data-act=drop]'); await pg.waitForTimeout(80);
  ok((await me(pg)).bp[19] === null, 'drop from touch actions');
  await pg.tap('[data-act=close]'); await pg.waitForTimeout(100);
  ok(await pg.isVisible('#touch'), 'closing inventory restores game buttons');
  await pg.screenshot({ path: `/tmp/uitest/${name}-controls.png` });
  await G(pg, () => { const g = window.__game, p = g.world.players.get(1); g.world.loot.push({ id: 88888, def: 'watch', qty: 1, pos: { x: p.pos.x + 0.4, y: p.pos.y, z: p.pos.z } }); });
  await touch('touchStart', [{ x: joy.x, y: joy.y, id: 11 }]); await touch('touchMove', [{ x: joy.x + 20, y: joy.y - 30, id: 11 }]);
  await pg.waitForTimeout(120);
  await pg.screenshot({ path: `/tmp/uitest/${name}-controls-active.png` });
  await touch('touchEnd', []);
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}

// ---------------- PC ----------------
console.log('== pc');
{
  const { ctx, pg, errs } = await boot({ viewport: { width: 1280, height: 720 } });
  await pg.click('[data-act=enter]'); await pg.waitForTimeout(150); await pg.evaluate(() => { if (window.__game) window.__game.world.ai.enemies.length = 0; }); await pg.waitForTimeout(150);
  ok(!(await pg.isVisible('#touch')) && !(await pg.isVisible('#touch .joy-base')), 'desktop: no joystick or touch buttons');
  await G(pg, () => { const g = window.__game, p = g.world.players.get(1); g.world.addItem(p, 'bow', 1); g.world.addItem(p, 'arrows', 5); g.world.addItem(p, 'bandage', 1); p.pos = { x: -20, y: 0, z: 35 }; // open yard north of the warehouse p.prevPos = { ...p.pos }; g.world.loot.length = 0; });
  // In headless the pointer lock may not engage; the game falls back to drag-look. Simulate keys/mouse buttons.
  const s0 = await me(pg);
  await pg.keyboard.down('KeyW'); await pg.waitForTimeout(400); await pg.keyboard.up('KeyW');
  ok(Math.hypot((await me(pg)).x - s0.x, (await me(pg)).z - s0.z) > 0.5, 'W moves');
  await pg.keyboard.down('ControlLeft'); await pg.waitForTimeout(80);
  ok((await me(pg)).crouch, 'Ctrl crouches'); await pg.keyboard.up('ControlLeft'); await pg.waitForTimeout(80);
  await pg.keyboard.press('Digit1'); await pg.waitForTimeout(80);
  ok((await me(pg)).active === 0, '1 selects primary (bow)');
  await pg.mouse.move(640, 360); await pg.mouse.down({ button: 'right' }); await pg.waitForTimeout(400);
  const ls = await G(pg, () => window.__game.input.lookScale);
  ok((await me(pg)).aim && ls < 0.8, `right mouse aims (zoom ${ls.toFixed(2)})`);
  await pg.mouse.down({ button: 'left' }); await pg.waitForTimeout(700); await pg.mouse.up({ button: 'left' }); await pg.waitForTimeout(100);
  await pg.mouse.up({ button: 'right' });
  ok((await me(pg)).arrows === 4, 'left mouse draws + shoots (arrow used)');
  await G(pg, () => { const g = window.__game, p = g.world.players.get(1); g.world.loot.push({ id: 99999, def: 'food', qty: 1, pos: { x: p.pos.x + 0.4, y: p.pos.y, z: p.pos.z } }); g.input.pitch = 1.3; });
  await pg.waitForTimeout(100);
  const prompt = await pg.textContent('#prompt');
  await pg.keyboard.press('KeyE'); await pg.waitForTimeout(100);
  ok((await me(pg)).bp.includes('food') && /\[E\]/.test(prompt), `E picks up ("${prompt}")`);
  await pg.keyboard.press('KeyR'); await pg.keyboard.press('Digit3'); await pg.waitForTimeout(80);
  ok((await me(pg)).active === 2, 'R is harmless; 3 selects melee');
  await G(pg, () => { window.__game.session.inventoryAction({ type: 'assignQuick', index: 0, def: 'bandage' }); window.__game.world.devDamage(1, 30); });
  await pg.keyboard.press('Digit4'); await pg.waitForTimeout(3300);
  ok((await me(pg)).hp === 95, 'key 4 uses assigned bandage (70→95)');
  const keys = await pg.$$eval('.hud-bar .hb .hk', (e) => e.map((x) => x.textContent).join(''));
  ok(keys === '1234567', 'hotbar shows key numbers 1–7');
  await pg.keyboard.press('Tab'); await pg.waitForTimeout(100);
  ok(await pg.isVisible('#inv.show'), 'TAB opens inventory'); await pg.keyboard.press('Tab');
  ok(!(await pg.isVisible('#inv.show')), 'TAB closes inventory');
  await pg.waitForTimeout(100); await pg.screenshot({ path: '/tmp/uitest/pc-controls.png' });
  // Hybrid: a touch switches a desktop to touch UI
  const cdp = await ctx.newCDPSession(pg);
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
