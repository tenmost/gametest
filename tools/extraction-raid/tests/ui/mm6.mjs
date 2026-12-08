// v1.187.0: FIND MATCH ONLINE with 6 browsers (mock Realtime) — all six land in the same raid, 3 per side.
// Needs the /tmp/bench build on :8771 and a machine with enough memory for six 3D pages (the 8 GB / 2-core cloud box crashes).
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const srv = spawn('python3', ['-m', 'http.server', '8771', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 640, height: 360 } });
await ctx.addInitScript(() => { try { localStorage.setItem('ext_mode', 'online'); } catch {} });
const mock = fs.readFileSync(new URL('./mocksb.js', import.meta.url), 'utf8');
await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: 'application/javascript', body: mock }));
await ctx.route(/googletagmanager|supabase\.co/, (r) => r.abort());
const errs = [];
const open = async (tag) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); await p.goto('http://localhost:8771/index.html?gfx=low'); await p.waitForFunction(() => document.querySelector('[data-act=online]'), null, { timeout: 90000 }); return p; };
const P = []; for (const t of 'ABCDEF') P.push(await open(t));
for (const p of P) { await p.evaluate(() => document.querySelector('[data-act=online]').click()); await p.waitForTimeout(300); }
const inRaid = (p) => p.evaluate(() => !!(window.__game && window.__game.session));
for (let i = 0; i < 60; i++) { const r = await Promise.all(P.map(inRaid)); if (r.every(Boolean)) break; await P[0].waitForTimeout(1000); }
await P[0].waitForTimeout(4000);
for (const [i, p] of P.entries()) console.log('ABCDEF'[i], await p.evaluate(() => { const g = window.__game; return g ? `id ${g.session.localId} sees ${g.world.players.size}` : 'not in raid'; }));
console.log('host world', await P[0].evaluate(() => [...window.__game.world.players.values()].map((p) => `${p.id}:${window.__game.world.map.spawns[p.slot].side}:${p.status}`).join(' ')));
console.log('errors', errs.slice(0, 8));
await b.close(); srv.kill();
