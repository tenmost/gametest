// RENDER AUDIT (warehouse): culling vs all-rooms-on, backface on vs off, magenta gap test with doors plugged.
// Needs a local build: /tmp/bench/{index.html (Babylon from npm as babylon.js), babylon.js, game.js}. ~15 min in SwiftShader.
// Every list must be empty: cull = a hidden room was visible, wind = missing/wrong-facing faces, gap = see-through holes.
// Rendering audit for the warehouse (SwiftShader is fine: this checks correctness, not speed).
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import { spawn } from 'node:child_process';
const srv = spawn('python3', ['-m', 'http.server', '8766', '-d', '/tmp/bench'], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 700));
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1243/chrome-linux64/chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const pg = await b.newPage({ viewport: { width: 400, height: 225 } });
const errs = []; pg.on('pageerror', (e) => errs.push(String(e)));
await pg.route(/supabase|googletagmanager|jsdelivr/, (r) => r.abort());
await pg.goto('http://localhost:8766/index.html?gfx=low');
await pg.waitForFunction(() => document.querySelector('[data-act=enter]'), null, { timeout: 60000 });
await pg.evaluate(() => document.querySelector('[data-act=enter]').click());
await pg.waitForFunction(() => window.__game && window.__game.renderer, null, { timeout: 60000 });
await pg.waitForTimeout(1000);
const res = await pg.evaluate(async () => {
  const g = window.__game, r = g.renderer, sc = r.scene, eng = sc.getEngine(), gl = eng._gl, wh = r.warehouse, map = g.world.map;
  eng.stopRenderLoop(); g.session.update = () => 1;
  eng.setHardwareScalingLevel(1); eng.setSize(320, 180);
  const W = eng.getRenderWidth(), H = eng.getRenderHeight(), N = W * H * 4;
  const whMeshes = sc.meshes.filter((m) => m.name.startsWith('wh_') || m.name.startsWith('beam'));
  const dyn = sc.meshes.filter((m) => /^(l\d+|cont\d+|fp|ch\d|wpn|ebar|ering)/.test(m.name) || m.name.includes('ch_mesh'));
  // enemies + loot + first-person arms off for every test (static geometry only)
  g.world.ai.enemies.forEach((e) => { e.pos.y = -500; e.prevPos && (e.prevPos.y = -500); });
  const read = () => { const a = new Uint8Array(N); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
  const diff = (a, b) => { let n = 0; for (let i = 0; i < N; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++; return n; };
  const setCam = (x, y, z, yaw, pitch) => { const me = g.me; me.pos.x = me.prevPos.x = x; me.pos.y = me.prevPos.y = y; me.pos.z = me.prevPos.z = z; r.sync(1, yaw, pitch, 0.016); dyn.forEach((m) => m.setEnabled(false)); };
  const frame = () => { sc.render(); return read(); };
  const box = (b, x, y, z, rad) => x > b.min.x - rad && x < b.max.x + rad && z > b.min.z - rad && z < b.max.z + rad && y + 1.8 > b.min.y && y < b.max.y;
  const free = (x, y, z) => !map.boxes.some((b) => b.kind !== 'floor' && box(b, x, y, z, 0.32));
  const Z = map.zones, w = Z.warehouse, pts = [], nav = g.world.ai.nav;
  // only spots a player can actually stand on: walkable and connected to the outside, the storage or the boss chamber (sealed nooks inside walls are skipped)
  const mid = (r) => ({ x: (r.min.x + r.max.x) / 2, y: 0, z: (r.min.z + r.max.z) / 2 });
  const anchors = [{ x: -30, y: 0, z: -38 }, nav.nearestWalkable(mid(Z.restricted).x, mid(Z.restricted).z, 12), nav.nearestWalkable(mid(Z.chamber).x, mid(Z.chamber).z, 12)].filter(Boolean);
  const reach = (x, z) => nav.walkableAt(x, z) && anchors.some((a) => nav.connected(a, { x, y: 0, z }));
  for (let x = w.min.x + 0.6; x < w.max.x - 0.4; x += 2.6) for (let z = w.min.z + 0.6; z < w.max.z - 0.4; z += 2.6) if (free(x, 0, z) && reach(x, z)) pts.push([x, 0, z]);
  for (const k of ['doorS', 'doorW', 'doorE']) { const d = Z[k]; const cx = (d.min.x + d.max.x) / 2, cz = (d.min.z + d.max.z) / 2; pts.push([cx, 0, cz]); for (const o of [-1.5, 1.5]) pts.push(d.max.x - d.min.x > 1 ? [cx, 0, cz + o] : [cx + o, 0, cz]); }
  for (let x = Z.shop.min.x + 0.4; x < -19.8; x += 1.3) pts.push([x, 3.2, -7.5]); // stair platform
  for (const z of [7, 11, 15, 18]) pts.push([6.42, (z - 6.5) / 12.2 * 3.4 + 0.2, z]); // inside the exit ramp
  for (let x = -30; x <= 30; x += 10) pts.push([x, 0, -38], [x, 0, 27]); // outside
  pts.push([-32, 0, -14], [32, 0, -14], [6.4, 0, 24]);
  const yaws = [0, 0.785, 1.57, 2.36, 3.14, 3.93, 4.71, 5.5], pitches = [-0.45, 0.05, 0.55];
  const out = { views: 0, cull: [], wind: [], gap: [] };
  // pass 1 + 2
  const mats = [...new Set(whMeshes.map((m) => m.material))].filter((m) => !/decal|halo|beam/.test(m.name)); // decals are always backface-culled (depth offset)
  for (const [x, y, z] of pts) for (const yaw of yaws) for (const pitch of pitches) {
    out.views++;
    setCam(x, y, z, yaw, pitch); wh.update({ x, y: y + 1.6, z }, 0);
    const A = frame();
    const shown = whMeshes.filter((m) => !m.isEnabled()); shown.forEach((m) => m.setEnabled(true));
    const B = frame();
    const dc = diff(A, B); if (dc > 4) out.cull.push({ p: [x, y, z].map((v) => +v.toFixed(1)), yaw, pitch, px: dc, cell: wh.cells.cellOf({ x, y, z }) });
    mats.forEach((m) => { m.unfreeze(); m.__bf = m.backFaceCulling; m.backFaceCulling = false; });
    const C = frame();
    mats.forEach((m) => { m.backFaceCulling = m.__bf; m.freeze(); });
    const dw = diff(B, C); if (dw > 4) out.wind.push({ p: [x, y, z].map((v) => +v.toFixed(1)), yaw, pitch, px: dw });
    shown.forEach((m) => m.setEnabled(false)); wh['camCell'] = null;
  }
  // pass 3: gaps — only the warehouse, magenta background, doors + ramp hole plugged
  const others = sc.meshes.filter((m) => !whMeshes.includes(m) && m.isEnabled()); others.forEach((m) => m.setEnabled(false));
  // openings that legitimately show the outside: the three doors and the hole in the north wall above the ramp
  const rp = map.ramps[0], holes = ['doorS', 'doorW', 'doorE'].map((k) => Z[k]).concat([{ min: { x: rp.x0 - 0.05, y: 3.3, z: w.max.z - 0.3 }, max: { x: rp.x1 + 0.05, y: 6.0, z: w.max.z + 0.3 } }]);
  const throughHole = (o, d) => holes.some((h) => { // ray o + t·d crosses the opening rectangle (slab test, 5 cm margin)
    let t0 = 0, t1 = 1e9; const mn = [h.min.x - 0.05, h.min.y - 0.05, h.min.z - 0.05], mx = [h.max.x + 0.05, h.max.y + 0.05, h.max.z + 0.05], oo = [o.x, o.y, o.z], dd = [d.x, d.y, d.z];
    for (let k = 0; k < 3; k++) { if (Math.abs(dd[k]) < 1e-9) { if (oo[k] < mn[k] || oo[k] > mx[k]) return false; continue; } let a = (mn[k] - oo[k]) / dd[k], b2 = (mx[k] - oo[k]) / dd[k]; if (a > b2) [a, b2] = [b2, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b2); if (t0 > t1) return false; }
    return true;
  });
  const below = (o, d) => d.y < -1e-4; // looking down at the (hidden) ground plane under the floor is not a hole: floors cover it
  sc.clearColor = new BABYLON.Color4(1, 0, 1, 1); sc.fogEnabled = false;
  whMeshes.forEach((m) => m.setEnabled(true));
  for (const [x, y, z] of pts) {
    if (wh.cells.cellOf({ x, z }) === 'out') continue;
    for (const yaw of yaws) for (const pitch of pitches) {
      setCam(x, y, z, yaw, pitch); others.forEach((m) => m.setEnabled(false));
      const A = frame(); let n = 0;
      for (let i = 0; i < N; i += 4) if (A[i] > 240 && A[i + 1] < 15 && A[i + 2] > 240) {
        const px = (i / 4) % W, py = H - 1 - Math.floor(i / 4 / W), ray = sc.createPickingRay(px + 0.5, py + 0.5, BABYLON.Matrix.Identity(), r.camera);
        if (!throughHole(ray.origin, ray.direction)) n++;
      }
      if (n > 0) out.gap.push({ p: [x, y, z].map((v) => +v.toFixed(1)), yaw, pitch, px: n });
    }
  }
  out.counts = { cull: out.cull.length, wind: out.wind.length, gap: out.gap.length, positions: pts.length };
  return out;
});
console.log(JSON.stringify({ errs, ...res }));
await b.close(); srv.kill();
