// FIND MATCH ONLINE with 3 browsers (BroadcastChannel mock of Supabase Realtime): A and B search → countdown,
// C searches during the countdown and is taken in (the 30 s wait starts again), all three start the same raid.
// Needs the /tmp/bench build (index.html + game.js + babylon.js) served on :8771.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const srv = spawn('python3', ['-m', 'http.server', '8771', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 800, height: 450 } });
await ctx.addInitScript(() => { try { localStorage.setItem('ext_mode', 'online'); } catch {} }); // v1.170.2: START RAID does online only in Online mode
const mock = fs.readFileSync(new URL('./mocksb.js', import.meta.url), 'utf8');
await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: 'application/javascript', body: mock }));
await ctx.route(/googletagmanager|supabase\.co/, (r) => r.abort());
const errs = [];
const open = async (tag) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); await p.goto('http://localhost:8771/index.html?gfx=low'); await p.waitForFunction(() => document.querySelector('[data-act=online]'), null, { timeout: 60000 }); return p; };
const A = await open('A'), B = await open('B'), C = await open('C');
const btn = (p) => p.evaluate(() => document.querySelector('.lb-mm .lb-go')?.innerText.replace(/\s+/g, ' '));
const big = (p) => p.evaluate(() => { const e = document.getElementById('mmCount'); return e.classList.contains('show') ? e.innerText.replace(/\s+/g, ' ') : '-'; });
await A.evaluate(() => document.querySelector('[data-act=online]').click());
await A.waitForTimeout(1500);
console.log('A alone:', await btn(A));
await A.screenshot({ path: '/tmp/bench/shots/mm-search.png' });
// A uses the stash while searching
await A.evaluate(() => document.querySelector('[data-sec=stash]').click());
await B.evaluate(() => document.querySelector('[data-act=online]').click());
await A.waitForTimeout(2500);
console.log('A:', await btn(A), '|', await big(A));
console.log('B:', await btn(B), '|', await big(B));
await A.screenshot({ path: '/tmp/bench/shots/mm-found.png' });
await C.evaluate(() => document.querySelector('[data-act=online]').click());
await C.waitForTimeout(2500);
console.log('C:', await btn(C), '|', await big(C));
console.log('low-player note:', await C.evaluate(() => document.querySelector('.lb-mm .lowp')?.innerText ?? 'none'));
await C.screenshot({ path: '/tmp/bench/shots/mm-low.png' });
const inRaid = (p) => p.evaluate(() => !!(window.__game && window.__game.session));
for (let i = 0; i < 70 && !((await inRaid(A)) && (await inRaid(B)) && (await inRaid(C))); i++) await A.waitForTimeout(1000);
for (const [n, p] of [['A', A], ['B', B], ['C', C]]) console.log(n, await p.evaluate(() => { const g = window.__game; return g ? `id ${g.session.localId} players ${[...g.world.players.keys()].join(',')} overlay "${document.querySelector('#start h1').textContent}"` : 'not in raid'; }));
await A.waitForTimeout(3000);
console.log('A world players', await A.evaluate(() => [...window.__game.world.players.values()].map((p) => p.id + ':' + p.status).join(' ')));
console.log('errors', errs.slice(0, 8));
await b.close(); srv.kill();
