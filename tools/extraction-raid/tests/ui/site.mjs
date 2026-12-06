import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { readFileSync, existsSync, statSync } from 'fs';
import path from 'path';
const ROOT = '/home/claude/gametest';
const stub = readFileSync('/tmp/uitest/loop.mjs', 'utf8').match(/const stub = `([\s\S]*?)`;/)[1];
const ok = (c, m) => console.log((c ? 'PASS ' : 'FAIL ') + m);
const types = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.jpg': 'image/jpeg' };
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome' });
for (const [name, opts] of [['pc', { viewport: { width: 1366, height: 768 } }], ['phone', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }]]) {
  console.log('==', name);
  const ctx = await b.newContext(opts);
  await ctx.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.host !== 'site.test') return r.abort();
    let p = path.join(ROOT, decodeURIComponent(u.pathname));
    if (existsSync(p) && statSync(p).isDirectory()) p = path.join(p, 'index.html');
    if (!existsSync(p)) return r.fulfill({ status: 404, body: 'nf' });
    r.fulfill({ status: 200, contentType: types[path.extname(p)] || 'application/octet-stream', body: readFileSync(p) });
  });
  await ctx.addInitScript(stub);
  const pg = await ctx.newPage(); const errs = [];
  pg.on('pageerror', (e) => errs.push(e.message));
  await pg.goto('http://site.test/'); await pg.waitForTimeout(400);
  const card = await pg.$('#games a.card[href="/extraction-raid/"]');
  ok(!!card && /TEST/.test(await card.textContent()) && /Extraction Raid/.test(await card.textContent()), 'catalog: Extraction Raid card with TEST label');
  ok((await pg.$$eval('#jjSide a[href="/extraction-raid/"] .jjNew', (x) => x.map((e) => e.textContent))).join() === 'TEST', 'site menu lists it with a TEST pill');
  await pg.screenshot({ path: `/tmp/sitetest/${name}-catalog.png` });
  await pg.goto('http://site.test/extraction-raid/'); await pg.waitForTimeout(2500);
  ok(/noindex/.test(await pg.$eval('meta[name=robots]', (m) => m.content)), 'game page is noindex (test build)');
  const fr = pg.frame({ url: /game\.html/ });
  ok(!!fr, 'game loads inside the site frame');
  const st = await fr.evaluate(() => ({ inFrame: document.documentElement.classList.contains('inFrame'), lobby: document.getElementById('lobby')?.classList.contains('show'), badge: document.querySelector('.lb-save')?.textContent, name: document.querySelector('.lb-head b')?.textContent, dev: !!document.getElementById('devToggle') }));
  ok(st.inFrame && st.lobby, 'frame mode on, lobby open');
  ok(st.name === 'Guest' && /LOG IN/.test(st.badge || ''), `guest lobby: "${st.name}" + "${st.badge}"`);
  ok(!st.dev, 'developer tools hidden for players');
  await pg.screenshot({ path: `/tmp/sitetest/${name}-gamepage.png` });
  // Play a short raid inside the frame: enter, extract, back in the lobby.
  if (name === 'phone') {
    ok(await fr.evaluate(() => document.getElementById('fsPill')?.classList.contains('on')), 'phone sideways: "Tap for full screen" pill shows');
    // Full screen itself can't be granted in a headless test; the player's first tap does it. Use the frame's own viewport instead:
    await pg.evaluate(() => { const b = document.getElementById('frameBox'); b.style.position = 'fixed'; b.style.inset = '0'; b.style.zIndex = '99'; });
    await pg.waitForTimeout(300);
  }
  if (name === 'phone') await pg.screenshot({ path: `/tmp/sitetest/${name}-gameframe.png` });
  const eb = await fr.evaluate(() => { const r = document.querySelector('[data-act=enter]').getBoundingClientRect(); return { b: r.bottom, h: innerHeight }; });
  ok(eb.b <= eb.h, `Enter raid fits inside the game frame (${Math.round(eb.b)} ≤ ${eb.h})`);
  await fr.$eval('[data-act=enter]', (b) => b.click()); await pg.waitForTimeout(400);
  const inRaid = await fr.evaluate(() => !!window.__game && !document.getElementById('lobby').classList.contains('show'));
  ok(inRaid, 'raid starts inside the site frame');
  // LOG IN button opens the site's account page in the whole tab
  await fr.evaluate(() => { window.__game.world.devKill?.(1); });
  await pg.waitForTimeout(2000);
  await fr.$eval('.rs-go', (b) => b.click()).catch(() => {}); await pg.waitForTimeout(300);
  await fr.$eval('.lb-save.guest', (b) => b.click()); await pg.waitForTimeout(800);
  ok(/\/account\/$/.test(pg.url()), `LOG IN goes to the site account page (${pg.url()})`);
  const acc = await pg.$('#myGames') ? true : /account/.test(await pg.content());
  ok(acc, 'account page opened');
  ok(errs.length === 0, `no page errors ${JSON.stringify(errs)}`);
  await ctx.close();
}
await b.close();
