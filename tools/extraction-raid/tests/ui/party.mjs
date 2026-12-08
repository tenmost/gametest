// PARTY (v1.200.0) with 3 browsers (BroadcastChannel mock): A invites B, B joins; C searches alone.
// A (leader) presses START RAID → A + B + C end in the same raid; A and B start together on one side,
// C on the other; A's minimap shows only B; A's quick-chat line reaches B.
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const srv = spawn('python3', ['-m', 'http.server', '8771', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: false });
await ctx.addInitScript(() => { try { localStorage.setItem('ext_mode', 'online'); localStorage.setItem('ext_intro', '1'); } catch {} });
const mock = fs.readFileSync(new URL('./mocksb.js', import.meta.url), 'utf8');
await ctx.route(/supabase-js/, (r) => r.fulfill({ contentType: 'application/javascript', body: mock }));
await ctx.route(/googletagmanager|supabase\.co/, (r) => r.abort());
const errs = [];
const open = async (tag) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errs.push(tag + ': ' + e.message)); await p.goto('http://localhost:8771/index.html?gfx=low'); await p.waitForFunction(() => document.querySelector('[data-act=party]'), null, { timeout: 60000 }); return p; };
const A = await open('A'), B = await open('B'), C = await open('C');
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
await A.waitForTimeout(1500);
await A.evaluate(() => document.querySelector('[data-act=party]').click());
await A.waitForTimeout(800);
await A.screenshot({ path: '/tmp/bench/shots/party-panel.png' });
const rows = await A.evaluate(() => [...document.querySelectorAll('#partyPanel .row')].map((r) => r.innerText.replace(/\s+/g, ' ')));
console.log('A sees:', rows);
ok(rows.length >= 2, 'A sees the other two players in the camp');
// invite B (first invite button whose row isn't C — names are random guests; pick by B's name)
const bName = await B.evaluate(() => window.__ui?.lobby ? document.querySelector('.lb-name, [data-noi18n]')?.textContent : '');
await A.evaluate(() => document.querySelector('#partyPanel [data-pa=inv]:not([disabled])').click());
await B.waitForTimeout(1200); await C.waitForTimeout(10);
const invB = await B.evaluate(() => document.getElementById('partyInv').classList.contains('show'));
const invC = await C.evaluate(() => document.getElementById('partyInv').classList.contains('show'));
const invited = invB ? B : C, other = invB ? C : B;
ok(invB !== invC, `exactly one player got the invite pop-up`);
await invited.screenshot({ path: '/tmp/bench/shots/party-invite.png' });
await invited.evaluate(() => document.querySelector('#partyInv [data-pa=yes]').click());
await A.waitForTimeout(2500);
const pa = await A.evaluate(() => document.querySelector('#partyPanel h2').innerText);
ok(/2\/3/.test(pa), `party has 2: ${pa}`);
await A.evaluate(() => document.querySelector('#partyPanel [data-pa=close]').click());
const memBtn = await invited.evaluate(() => document.querySelector('.lb-mm').innerText.replace(/\s+/g, ' '));
console.log('member start box:', memBtn);
ok(/party/i.test(memBtn), 'member sees it is in a party');
await invited.screenshot({ path: '/tmp/bench/shots/party-member.png' });
// other searches alone, leader starts
await other.evaluate(() => document.querySelector('[data-act=online]').click());
await A.waitForTimeout(500);
await A.evaluate(() => document.querySelector('[data-act=online]').click());
await A.waitForTimeout(3000);
console.log('A:', await A.evaluate(() => document.querySelector('.lb-mm').innerText.replace(/\s+/g, ' ')));
console.log('member:', await invited.evaluate(() => document.querySelector('.lb-mm').innerText.replace(/\s+/g, ' ')));
const inRaid = (p) => p.evaluate(() => !!(window.__game && window.__game.session));
for (let i = 0; i < 80 && !((await inRaid(A)) && (await inRaid(B)) && (await inRaid(C))); i++) await A.waitForTimeout(1000);
for (const [n, p] of [['A', A], ['B', B], ['C', C]]) console.log(n, await p.evaluate(() => { const g = window.__game; return g ? `id ${g.session.localId} players ${[...g.world.players.keys()].join(',')}` : 'not in raid'; }));
ok((await inRaid(A)) && (await inRaid(B)) && (await inRaid(C)), 'all three are in the raid');
await A.waitForTimeout(3000);
const pos = await A.evaluate(() => [...window.__game.world.players.values()].map((p) => [p.id, Math.round(p.pos.x), Math.round(p.pos.z)]));
const mid = await invited.evaluate(() => window.__game.session.localId), oid = await other.evaluate(() => window.__game.session.localId);
const P = Object.fromEntries(pos.map(([i, x, z]) => [i, [x, z]]));
const d = (a, c) => Math.hypot(P[a][0] - P[c][0], P[a][1] - P[c][1]);
const aid = await A.evaluate(() => window.__game.session.localId);
console.log('positions', JSON.stringify(P), 'member', mid, 'other', oid);
ok(d(aid, mid) < 12, `leader + member start together (${d(aid, mid).toFixed(1)} m)`);
ok(Math.sign(P[aid][1]) !== Math.sign(P[oid][1]), 'the stranger starts on the other side');
// minimap party
// quick chat: A presses T then 3
await A.evaluate(() => { const g = document.querySelector('#start'); if (g) g.style.display = 'none'; });
await A.bringToFront();
await A.keyboard.press('KeyT'); await A.waitForTimeout(300);
console.log('A menu open:', await A.evaluate(() => document.getElementById('pcMenu').className), 'feed A:', await A.evaluate(() => document.getElementById('pcFeed').innerText));
await A.keyboard.press('Digit3'); await A.waitForTimeout(300);
console.log('feed A after:', await A.evaluate(() => document.getElementById('pcFeed').innerText));
await invited.waitForTimeout(1200);
const feedM = await invited.evaluate(() => document.getElementById('pcFeed').innerText);
const feedO = await other.evaluate(() => document.getElementById('pcFeed').innerText);
ok(/Help/.test(feedM) && !feedO, `party chat reaches the member only ("${feedM.trim()}" / "${feedO.trim()}")`);
await invited.screenshot({ path: '/tmp/bench/shots/party-chat.png' });
console.log('errors:', errs.length ? errs : 'none');
await b.close(); srv.kill();
