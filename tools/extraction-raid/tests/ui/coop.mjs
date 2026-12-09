// v1.203.0 co-op test: party code join, party raid, WebRTC direct link, sync, spectator, guest reload + rejoin.
// Run from anywhere after build_site.py; needs /tmp/bench/node_modules/babylonjs (npm i babylonjs@8) for the 3D engine.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const srv = spawn('python3', ['-m', 'http.server', '8772', '-d', '/home/claude/gametest'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
// Each player has its OWN browser profile (separate contexts); the Supabase mock's messages are relayed by this script.
const RB = `class RB { constructor(n) { this.n = n; RB.all.push(this); } postMessage(d) { window.__relayOut(JSON.stringify({ n: this.n, d })); for (const b of RB.all) if (b !== this && b.n === this.n) setTimeout(() => b.onmessage?.({ data: d }), 0); } close() { RB.all = RB.all.filter((b) => b !== this); } }
RB.all = []; window.__relayIn = (s) => { const { n, d } = JSON.parse(s); for (const b of RB.all) if (b.n === n) b.onmessage?.({ data: d }); };
`;
const mock = RB + fs.readFileSync('/home/claude/gametest/tools/extraction-raid/tests/ui/mocksb.js', 'utf8').replace(/new BroadcastChannel\(/g, 'new RB(');
const bab = fs.readFileSync('/tmp/bench/node_modules/babylonjs/babylon.js');
const pages = new Set();
const mkCtx = async () => {
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('ext_mode', 'online'); localStorage.setItem('ext_intro', '1'); localStorage.setItem('ext_net', '1'); } catch {} });
  await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: 'application/javascript', body: mock }));
  await ctx.route(/babylonjs/, (r) => r.fulfill({ contentType: 'application/javascript', body: bab }));
  await ctx.route(/googletagmanager|supabase\.co|googlesyndication|fonts\.g/, (r) => r.abort());
  return ctx;
};
const errs = [];
const URL0 = 'http://localhost:8772/fallscar/game.html?gfx=low&start=0';
const hook = (p, tag) => { p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); p.on('dialog', (d) => d.accept()); };
const open = async (tag) => { const ctx = await mkCtx(); const p = await ctx.newPage(); hook(p, tag); pages.add(p);
  await p.exposeFunction('__relayOut', (msg) => { for (const q of pages) if (q !== p && !q.isClosed()) q.evaluate((m) => window.__relayIn?.(m), msg).catch(() => {}); }); await p.goto(URL0); await p.waitForFunction(() => document.querySelector('[data-act=party]'), null, { timeout: 90000 }); return p; };
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const A = await open('A'), B = await open('B');
await A.waitForTimeout(2500);
// --- party by code
await A.evaluate(() => document.querySelector('[data-act=party]').click());
await A.waitForTimeout(800);
const code = await A.evaluate(() => document.querySelector('#partyPanel .code .c')?.textContent);
ok(/^[A-Z0-9]{5}$/.test(code || ''), `A shows a party code (${code})`);
ok(await A.evaluate(() => !/Players in the camp/.test(document.getElementById('partyPanel').innerText)), 'no public list of players in the camp');
await B.evaluate(() => document.querySelector('[data-act=party]').click());
await B.waitForTimeout(500);
await B.evaluate((c) => { const i = document.getElementById('ppCode'); i.value = c; document.querySelector('#partyPanel [data-pa=join]').click(); }, code);
await B.waitForTimeout(4000);
ok(await A.evaluate(() => /Party 2\/4/.test(document.getElementById('partyPanel').innerText)), 'B joined A\'s party with the code');
const wrong = await (async () => { const C = await open('C'); await C.waitForFunction(() => document.querySelector('[data-act=party]'), null, { timeout: 90000 }); await C.waitForTimeout(2000); await C.evaluate(() => document.querySelector('[data-act=party]').click()); await C.evaluate(() => { const i = document.getElementById('ppCode'); i.value = 'ZZZZZ'; document.querySelector('#partyPanel [data-pa=join]').click(); }); await C.waitForTimeout(3000); const n = await A.evaluate(() => document.getElementById('partyPanel').innerText.match(/Party (\d)\/4/)?.[1]); pages.delete(C); await C.close(); return n; })();
ok(wrong === '2', 'a wrong code does not get anyone in');
await A.evaluate(() => document.querySelector('#partyPanel [data-pa=close]')?.click());
await B.evaluate(() => document.querySelector('#partyPanel [data-pa=close]')?.click());
await A.waitForTimeout(600);
console.log('A box:', await A.evaluate(() => document.querySelector('.lb-mm').innerText.replace(/\s+/g, ' ')));
console.log('B box:', await B.evaluate(() => document.querySelector('.lb-mm').innerText.replace(/\s+/g, ' ')));
// --- start
await A.evaluate(() => document.querySelector('[data-act="party-raid"]').click());
const inRaid = (p) => p.evaluate(() => !!(window.__game && window.__game.session && window.__game.renderer));
const t0 = Date.now();
for (let i = 0; i < 90 && !((await inRaid(A)) && (await inRaid(B))); i++) await A.waitForTimeout(1000);
ok((await inRaid(A)) && (await inRaid(B)), `both in the raid after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
for (const p of [A, B]) await p.evaluate(() => document.getElementById('start').click());
await A.waitForTimeout(6000);
const net = (p) => p.evaluate(() => { const g = window.__game, r = g.session.room ?? null; return { id: g.session.localId, path: (window).__room?.stats?.path }; });
const st = (p) => p.evaluate(() => { const g = window.__game, w = g.world; return { id: g.session.localId, players: [...w.players.values()].map((p) => [p.id, p.status, +p.pos.x.toFixed(1), +p.pos.z.toFixed(1), p.side ?? '']), allowed: w.allowedExtracts(g.me).map((e) => e.id).join(''), t: w.raidTimeLeft.toFixed(1) }; });
console.log('A', JSON.stringify(await st(A))); console.log('B', JSON.stringify(await st(B)));
const panel = (p) => p.evaluate(() => [...document.querySelectorAll('div')].find((d) => d.textContent.startsWith('NET '))?.textContent);
console.log('A net:', await panel(A)); console.log('B net:', await panel(B));
ok(/direct/.test(await panel(B) || ''), 'guest talks to the host over a direct WebRTC link');
// movement sync: guest walks
const bPos0 = await B.evaluate(() => ({ ...window.__game.me.pos }));
await B.evaluate(() => { window.__game.input.moveZ = 1; });
await B.waitForTimeout(2000);
await B.evaluate(() => { window.__game.input.moveZ = 0; });
await B.waitForTimeout(1200);
const bMe = await B.evaluate(() => ({ ...window.__game.me.pos }));
const bOnA = await A.evaluate((id) => ({ ...window.__game.world.players.get(id).pos }), (await st(B)).id);
ok(Math.hypot(bMe.x - bPos0.x, bMe.z - bPos0.z) > 1, `guest moved ${Math.hypot(bMe.x - bPos0.x, bMe.z - bPos0.z).toFixed(1)} m`);
ok(Math.hypot(bMe.x - bOnA.x, bMe.z - bOnA.z) < 1, `host sees the guest where it is (${Math.hypot(bMe.x - bOnA.x, bMe.z - bOnA.z).toFixed(2)} m off)`);
const aOnB = await B.evaluate(() => ({ ...window.__game.world.players.get(1).pos })), aMe = await A.evaluate(() => ({ ...window.__game.me.pos }));
ok(Math.hypot(aMe.x - aOnB.x, aMe.z - aOnB.z) < 1, 'guest sees the host where it is');
// friendly fire off
const hp0 = await B.evaluate(() => window.__game.me.hp);
await A.evaluate((id) => { const w = window.__game.world; w.damage(1, id, 50, 'body', 'axe'); }, (await st(B)).id);
await A.waitForTimeout(800);
ok((await B.evaluate(() => window.__game.me.hp)) === hp0, 'host can\'t hurt the guest (friendly fire off)');
// --- spectator: host dies, guest alive
await A.evaluate(() => { const w = window.__game.world, me = window.__game.me; w.damage(9, me.id, 9999, 'body', 'axe'); });
await A.waitForTimeout(2000);
const spectA = await A.evaluate(() => document.getElementById('spect')?.classList.contains('show') ? document.querySelector('#spect .n').textContent : null);
ok(!!spectA, `host died → spectating its friend (${spectA})`);
await A.screenshot({ path: '/tmp/bench/shots/coop-spectate.png' });
const tA = await A.evaluate(() => window.__game?.world.raidTimeLeft);
await B.waitForTimeout(2500);
const tA2 = await A.evaluate(() => window.__game?.world.raidTimeLeft);
ok(tA2 < tA, 'the raid keeps running on the dead host');
ok(await B.evaluate(() => window.__game.me.status === 'alive' && window.__game.session.silentMs() < 1500), 'guest keeps playing, host still sending');
// --- guest reload + rejoin
const bid = (await st(B)).id;
await B.evaluate(() => { window.__game.input.moveZ = 1; }); await B.waitForTimeout(1500); await B.evaluate(() => { window.__game.input.moveZ = 0; });
await B.waitForTimeout(800);
const before = await A.evaluate((id) => { const p = window.__game.world.players.get(id); return { x: p.pos.x, z: p.pos.z, inv: JSON.stringify(p.inv) }; }, bid);
B.on('console', (m) => { if (m.type() === 'error' || /resume|raid|join/i.test(m.text())) console.log('B console:', m.type(), m.text().slice(0, 300)); });
console.log('B res before reload', await B.evaluate(() => sessionStorage.getItem('ext_resume')?.slice(0, 60)));
await B.reload();
for (let i = 0; i < 40; i++) {
  await B.waitForTimeout(1000);
  const d = await B.evaluate(() => ({ g: !!window.__game, res: !!sessionStorage.getItem('ext_resume'), load: document.getElementById('raidLoad')?.innerText?.replace(/\s+/g, ' ').slice(0, 90), toast: document.querySelector('.lb-toast')?.innerText?.slice(0, 120) }));
  if (i % 3 === 0 || d.g) console.log('B after reload', i, JSON.stringify(d));
  if (d.g && await B.evaluate(() => !!window.__game?.renderer)) break;
}
await B.waitForTimeout(4000);
const back = await B.evaluate(() => window.__game ? { id: window.__game.session.localId, st: window.__game.me.status, x: window.__game.me.pos.x, z: window.__game.me.pos.z, inv: JSON.stringify(window.__game.me.inv) } : null);
console.log('back', back && { ...back, inv: back.inv.length });
console.log('B dbg', await B.evaluate(() => ({ res: sessionStorage.getItem('ext_resume')?.slice(0, 80), key: sessionStorage.getItem('ext_rkey'), lobby: document.querySelector('.lb-toast, .lb-note, #lobby')?.innerText?.slice(0, 200), prof: Object.keys(localStorage).join(','), ar: JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith('extraction-proto.profile')) || 'null'))?.activeRaid })));
ok(!!back && back.id === bid && back.st === 'alive', 'guest got back into the same raid after a reload');
ok(!!back && Math.hypot(back.x - before.x, back.z - before.z) < 3, 'same place after the reload');
ok(!!back && back.inv === before.inv, 'same bag after the reload (nothing duplicated or lost)');
ok(await A.evaluate((id) => [...window.__game.world.players.values()].filter((p) => p.id === id).length === 1, bid), 'no duplicate player on the host');
// guest extracts later? → host leaves spectate → background host
await A.evaluate(() => document.querySelector('#spect [data-s=out]').click());
await A.waitForTimeout(3500);
ok(await A.evaluate(() => !window.__game) && await B.evaluate(() => window.__game?.me.status === 'alive' && window.__game.session.silentMs() < 2000), 'host back in camp, raid still runs for the guest (background host)');
console.log('B net after:', await panel(B));
console.log('errors:', errs.length ? errs.slice(0, 8) : 'none');
await b.close(); srv.kill();
