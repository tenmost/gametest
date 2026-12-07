// Two players in one browser (BroadcastChannel mock of Supabase Realtime): room, start, sync, combat, inventory, leave.
// Needs /tmp/bench (index.html + game.js + babylon.js built by mk.sh-style script, served on :8771).
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const srv = spawn('python3', ['-m', 'http.server', '8771', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 800, height: 450 } });
const mock = fs.readFileSync(new URL('./mocksb.js', import.meta.url), 'utf8');
await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: 'application/javascript', body: mock }));
await ctx.route(/googletagmanager|supabase\.co/, (r) => r.abort());
const errs = [];
const open = async (url, tag) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(tag + ' console: ' + m.text()); }); await p.goto(url); return p; };
const H = await open('http://localhost:8771/index.html?gfx=low', 'H');
await H.waitForFunction(() => document.querySelector('[data-act=online]'), null, { timeout: 60000 });
await H.evaluate(() => document.querySelector('[data-act=online]').click());
await H.evaluate(() => document.querySelector('#onl [data-a=create]').click());
await H.waitForFunction(() => document.querySelector('#onl .code'), null, { timeout: 10000 });
const code = await H.evaluate(() => document.querySelector('#onl .code').textContent);
console.log('code', code);
const G = await open('http://localhost:8771/index.html?gfx=low&join=' + code, 'G');
await G.waitForFunction(() => document.querySelector('#onl .code'), null, { timeout: 60000 });
await H.waitForTimeout(500);
console.log('host list:', await H.evaluate(() => [...document.querySelectorAll('#onl li')].map((l) => l.textContent).join(' | ')));
console.log('guest list:', await G.evaluate(() => [...document.querySelectorAll('#onl li')].map((l) => l.textContent).join(' | ')));
await H.screenshot({ path: '/tmp/bench/shots/net-room.png' });
await H.evaluate(() => document.querySelector('#onl [data-a=start]').click());
await G.waitForFunction(() => window.__game && window.__game.renderer, null, { timeout: 30000 });
await G.evaluate(() => document.getElementById('start').click());
await G.waitForTimeout(2500);
await H.evaluate(() => { const g = window.__game; g.renderer.scene.getEngine().stopRenderLoop(); setInterval(() => { g.session.update(0.05, () => g.input.buildCmd(), () => g.input.consumed()); g.session.drainEvents(); }, 50); });

const st = async (p) => p.evaluate(() => { const g = window.__game, w = g.world; return { id: g.session.localId, players: [...w.players.values()].map((p) => [p.id, p.status, p.pos.x.toFixed(1), p.pos.z.toFixed(1), p.inv.equip.melee?.def]), enemies: w.ai.enemies.slice(0, 3).map((e) => [e.id, e.state, e.pos.x.toFixed(1), e.pos.z.toFixed(1)]), loot: w.loot.length, cont: w.containers.length, t: w.raidTimeLeft.toFixed(1), sent: window.__sent, kb: ((window.__bytes||0)/1024).toFixed(0) }; });
console.log('H', JSON.stringify(await st(H)), await H.evaluate(()=>document.visibilityState));
console.log('G', JSON.stringify(await st(G)));
// guest walks forward for 2 s
await G.evaluate(() => { const i = window.__game.input; i.moveZ = 1; });
await G.waitForTimeout(2000);
await G.evaluate(() => { const i = window.__game.input; i.moveZ = 0; });
await G.waitForTimeout(600);
console.log('after walk');
console.log('H', JSON.stringify(await st(H)), await H.evaluate(()=>document.visibilityState));
console.log('G', JSON.stringify(await st(G)));
// host looks at guest and screenshots
await H.evaluate(() => { const g = window.__game, gp = [...g.world.players.values()].find((p) => p.id !== 1), me = g.me; g.input.yaw = Math.atan2(gp.pos.x - me.pos.x, gp.pos.z - me.pos.z); g.input.pitch = 0.05; });
await H.waitForTimeout(800);
await H.screenshot({ path: '/tmp/bench/shots/net-host-sees-guest.png' });
console.log('tag', await H.evaluate(() => { const m = window.__game.renderer.scene.getMeshByName('ptag2'); return m ? [m.isEnabled(), m.position.toString(), m.isVisible, m.layerMask, m.renderingGroupId, window.__game.renderer.scene.activeCamera.layerMask, m.material?.name] : 'none'; }));
await G.evaluate(() => { const g = window.__game, hp = g.world.players.get(1), me = g.me; g.input.yaw = Math.atan2(hp.pos.x - me.pos.x, hp.pos.z - me.pos.z); g.input.pitch = 0.05; });
await G.waitForTimeout(800);
await G.screenshot({ path: '/tmp/bench/shots/net-guest-sees-host.png' });
const hs = { x: -1, y: 0, z: -58, s: 1 };
await G.evaluate((h) => { const me = window.__game.me; me.pos = { x: h.x + 4, y: h.y, z: h.z + h.s * 9 }; me.prevPos = { ...me.pos }; }, hs);
await H.evaluate((h) => { const p = window.__game.world.players.get(2); p.pos = { x: h.x + 4, y: h.y, z: h.z + h.s * 9 }; window.__hs = h; }, hs);
await G.waitForTimeout(1500);
await H.evaluate(() => { const g = window.__game, gp = g.world.players.get(2), me = g.me; const h = window.__hs; me.pos = { x: h.x + 2, y: h.y, z: h.z + h.s * 4 }; const yaw = Math.atan2(gp.pos.x - me.pos.x, gp.pos.z - me.pos.z); for (let i = 0; i < 30; i++) g.renderer.sync(1, yaw, 0.05, 0.05); g.renderer.scene.render(); }); await H.waitForTimeout(500); await H.evaluate(() => window.__game.renderer.scene.render());
await H.screenshot({ path: '/tmp/bench/shots/net-host-sees-guest.png' });
console.log('tag', await H.evaluate(() => { const m = window.__game.renderer.scene.getMeshByName('ptag2'); return m ? [m.isEnabled(), m.position.toString(), m.isVisible, m.layerMask, m.renderingGroupId, window.__game.renderer.scene.activeCamera.layerMask, m.material?.name] : 'none'; }));
// combat: put guest next to an enemy (both copies), face it, swing
const tgt = await H.evaluate(() => { const g = window.__game, e = g.world.ai.enemies.find((e) => e.state !== 'dead' && !e.type.boss); const p = g.world.players.get(2); p.pos = { x: e.pos.x + 1.2, y: e.pos.y, z: e.pos.z }; return { id: e.id, x: e.pos.x, y: e.pos.y, z: e.pos.z, hp: e.hp }; });
await G.evaluate((t) => { const g = window.__game, me = g.me; me.pos = { x: t.x + 1.2, y: t.y, z: t.z }; me.prevPos = { ...me.pos }; g.input.yaw = Math.atan2(-1.2, 0); g.input.pitch = 0.1; window.__ev = []; const d = g.session.drainEvents.bind(g.session); g.session.drainEvents = () => { const e = d(); window.__ev.push(...e.map((x) => x.type)); return e; }; }, tgt);
for (let k = 0; k < 6; k++) { await G.evaluate(() => { window.__game.input.fire = true; }); await G.waitForTimeout(150); console.log('host p2', await H.evaluate(() => { const p = window.__game.world.players.get(2); return [p.swingT.toFixed(2), p.meleeCd.toFixed(2), p.active, p.yaw.toFixed(2), p.prevButtons]; }), 'guest lastcmd', await G.evaluate(() => JSON.stringify(window.__game.session.lastCmd?.buttons))); await G.evaluate(() => { window.__game.input.fire = false; }); await G.waitForTimeout(600); }
console.log('enemy before', tgt.hp, 'host now', await H.evaluate((id) => window.__game.world.ai.byId(id).hp, tgt.id), 'guest mirror', await G.evaluate((id) => window.__game.world.ai.byId(id).hp, tgt.id));
console.log('guest hp', await G.evaluate(() => window.__game.me.hp), 'events', await G.evaluate(() => [...new Set(window.__ev)].join(',')));
await G.screenshot({ path: '/tmp/bench/shots/net-guest-fight.png' });
// guest drops its axe from the inventory
await G.evaluate(() => window.__game.session.inventoryAction({ type: 'drop', from: { kind: 'eq', slot: 'melee' } }));
await G.waitForTimeout(800);
console.log('after drop: host guest melee', await H.evaluate(() => window.__game.world.players.get(2).inv.equip.melee?.def ?? null), 'guest', await G.evaluate(() => window.__game.me.inv.equip.melee?.def ?? null), 'loot H/G', await H.evaluate(() => window.__game.world.loot.length), await G.evaluate(() => window.__game.world.loot.length));
// guest leaves raid
await G.evaluate(() => window.__game.session.forfeit());
await G.waitForTimeout(1500);
console.log('after guest leave H', JSON.stringify(await st(H)));
console.log('errors', errs.slice(0, 10));
await b.close(); srv.kill();
