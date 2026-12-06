// WAREHOUSE OVERLAP AUDIT: finds coplanar, same-facing, overlapping triangles with different colours in the opaque
// warehouse meshes (= flicker / z-fighting). Each hit names the code that made both quads (window.__whDebug tags).
// Needs the /tmp/bench build (local babylon.js + game.js, see render-audit.mjs). Must print "... 0".
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '8767', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 320, height: 180 } });
await pg.addInitScript(() => { window.__whDebug = true; });
await pg.route(/supabase|googletagmanager|jsdelivr/, (r) => r.abort());
await pg.goto('http://localhost:8767/index.html?gfx=low');
await pg.waitForFunction(() => document.querySelector('[data-act=enter]'), null, { timeout: 60000 });
await pg.evaluate(() => document.querySelector('[data-act=enter]').click());
await pg.waitForFunction(() => window.__game && window.__game.renderer, null, { timeout: 60000 });
const res = await pg.evaluate(() => {
  const sc = window.__game.renderer.scene;
  const tris = [];
  for (const m of sc.meshes) {
    if (!m.name.startsWith('wh_') || /decal|halo|glow/.test(m.name) || m.thinInstanceCount) continue;
    const P = m.getVerticesData('position'), C = m.getVerticesData('color'), U = m.getVerticesData('uv'), I = m.getIndices();
    for (let t = 0; t < I.length; t += 3) {
      const v = [I[t], I[t + 1], I[t + 2]].map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      const e1 = v[1].map((x, k) => x - v[0][k]), e2 = v[2].map((x, k) => x - v[0][k]);
      let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
      const L = Math.hypot(...n); if (L < 1e-9) continue; n = n.map((x) => x / L);
      const ax = Math.abs(n[0]) > 0.99 ? 0 : Math.abs(n[1]) > 0.99 ? 1 : Math.abs(n[2]) > 0.99 ? 2 : -1;
      if (ax < 0) continue; // only axis-aligned planes (all boxes)
      const i0 = I[t];
      tris.push({ m: m.name, ax, s: Math.sign(n[ax]), d: Math.round(v[0][ax] * 500), q: v.map((p) => p.filter((_, k) => k !== ax)), col: C ? [C[i0 * 4], C[i0 * 4 + 1], C[i0 * 4 + 2]].map((x) => x.toFixed(2)).join(',') : '', uv: U ? U[i0 * 2].toFixed(2) : '' , id: m.name + ':' + Math.floor(t / 6), tag: (m.metadata?.tags || [])[Math.floor(t / 6)] });
    }
  }
  const buckets = new Map();
  for (const t of tris) { const k = t.ax + '|' + t.s + '|' + t.d; (buckets.get(k) ?? buckets.set(k, []).get(k)).push(t); }
  const inside = (p, q) => { // p strictly inside triangle q
    const s = (a, b, c) => (a[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (a[1] - c[1]);
    const d1 = s(p, q[0], q[1]), d2 = s(p, q[1], q[2]), d3 = s(p, q[2], q[0]);
    return (d1 > 1e-5 && d2 > 1e-5 && d3 > 1e-5) || (d1 < -1e-5 && d2 < -1e-5 && d3 < -1e-5);
  };
  const cen = (q) => [(q[0][0] + q[1][0] + q[2][0]) / 3, (q[0][1] + q[1][1] + q[2][1]) / 3];
  const hits = [];
  for (const [k, list] of buckets) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], c = list[j];
      if (a.id === c.id) continue;
      const ov = inside(cen(a.q), c.q) || inside(cen(c.q), a.q) || a.q.some((p) => inside(p, c.q)) || c.q.some((p) => inside(p, a.q));
      if (!ov) continue;
      if (a.m === c.m && a.col === c.col) continue; // same surface + same colour: identical pixels even if they overlap
      hits.push({ k, ta: a.tag, tb: c.tag, a: a.m, b: c.m, at: cen(a.q).map((x) => +x.toFixed(2)), plane: (a.d / 500).toFixed(3), colA: a.col, colB: c.col });
    }
  }
  const byPair = {}; for (const h of hits) { const key = h.ta + ' × ' + h.tb + ' @ ax' + h.k.split('|')[0] + (h.k.split('|')[1] > 0 ? '+' : '-') + '=' + h.plane; byPair[key] = byPair[key] || { n: 0, at: h.at }; byPair[key].n++; }
  return { tris: tris.length, hits: hits.length, pairs: byPair };
});
console.log(res.tris, res.hits); for (const [k, v] of Object.entries(res.pairs)) console.log(v.n, k, JSON.stringify(v.at));
await b.close(); srv.kill();
