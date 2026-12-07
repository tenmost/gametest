// Main warehouse: one-way rear route, sealed boss chamber, one-way exit ramp, no shortcuts, no sight lines.
import { buildRaidMap, inTerritory, type Box, type Rect } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { PLAYER, SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
import { BoxGrid, isFree } from '../src/sim/physics';
import { v3, type V3 } from '../src/sim/math';

const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap();
const Zn = map.zones;
const inR = (r: Rect, p: { x: number; z: number }, m = 0) => p.x >= r.min.x - m && p.x <= r.max.x + m && p.z >= r.min.z - m && p.z <= r.max.z + m;

// ---------- Ground-level connectivity (0.25 m grid, standing player, no jumping) ----------
const C = 0.25, W = map.size.w, D = map.size.d, NX = Math.ceil(W / C), NZ = Math.ceil(D / C);
const idx = (i: number, j: number) => j * NX + i;
const cell = (x: number, z: number) => idx(Math.floor((x + W / 2) / C), Math.floor((z + D / 2) / C));
const cx = (k: number) => -W / 2 + ((k % NX) + 0.5) * C, cz = (k: number) => -D / 2 + (((k / NX) | 0) + 0.5) * C;
function walkable(extra: Box[] = []) {
  const grid = new BoxGrid([...map.boxes, ...extra]);
  const w = new Uint8Array(NX * NZ);
  for (let k = 0; k < w.length; k++) { const x = cx(k), z = cz(k); w[k] = isFree(v3(x, 0.02, z), PLAYER.radius, PLAYER.height, grid.near(x - 1, z - 1, x + 1, z + 1)) ? 1 : 0; }
  return w;
}
function flood(w: Uint8Array, x: number, z: number) {
  const seen = new Uint8Array(w.length), q = [cell(x, z)];
  seen[q[0]] = 1;
  while (q.length) {
    const k = q.pop()!, i = k % NX, j = (k / NX) | 0;
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
      const n = idx(a, b); if (!seen[n] && w[n]) { seen[n] = 1; q.push(n); }
    }
  }
  return seen;
}
const any = (seen: Uint8Array, r: Rect) => { for (let k = 0; k < seen.length; k++) if (seen[k] && inR(r, { x: cx(k), z: cz(k) })) return true; return false; };
const base = walkable();
const outside = flood(base, map.spawns[4].pos.x, map.spawns[4].pos.z); // S2 spawn
ok(any(outside, Zn.shop), 'shop area is reachable from outside on foot');
ok(!any(outside, Zn.restricted), 'restricted storage is NOT reachable on foot from outside (only by the drop)');
const landing = v3(-21.6, 0, -4);
const rest = flood(base, landing.x, landing.z);
ok(!rest[cell(map.spawns[4].pos.x, map.spawns[4].pos.z)] && !any(rest, Zn.shop), 'from the drop zone you cannot walk back to the shop or outside');
ok(any(rest, Zn.chamber), 'from the drop zone you can walk to the boss chamber');
// Seal the tunnel door: the chamber must then be unreachable → the tunnel is the ONLY way in.
const door: Box = { min: v3(Zn.tunnel.max.x - 2.44, 0, 1.6), max: v3(Zn.tunnel.max.x, 3, 2.2), kind: 'wall' };
ok(!any(flood(walkable([door]), landing.x, landing.z), { min: v3(Zn.chamber.min.x, 0, Zn.tunnel.max.z + 0.5), max: Zn.chamber.max }), 'tunnel sealed → boss chamber unreachable (no other way in)');
// Seal the chamber's interior strip in front of the ramp: the ramp must then be unreachable → you must cross the chamber.
const rampFoot = v3((Zn.ramp.min.x + Zn.ramp.max.x) / 2, 0, Zn.ramp.min.z - 0.6);
ok(rest[cell(rampFoot.x, rampFoot.z)] === 1, 'ramp foot reachable from the restricted zone (through the chamber)');
const midChamber: Box = { min: v3(Zn.ramp.max.x + 0.6, 0, Zn.tunnel.max.z + 0.2), max: v3(Zn.tunnel.min.x - 0.3, 3, Zn.chamber.max.z), kind: 'wall' };
const midChamber2: Box = { min: v3(Zn.chamber.min.x, 0, Zn.chamber.min.z), max: v3(Zn.tunnel.min.x - 0.3, 3, Zn.tunnel.max.z + 0.2), kind: 'wall' };
ok(!flood(walkable([midChamber, midChamber2]), landing.x, landing.z)[cell(rampFoot.x, rampFoot.z)], 'with the chamber floor blocked the ramp is unreachable (no corridor around the chamber)');

// ---------- Climb analysis: nothing in the restricted zone lets you jump back up to the window ----------
{
  const jump = (PLAYER.jumpVel * PLAYER.jumpVel) / (2 * PLAYER.gravity);
  const inside = map.boxes.filter((b) => b.kind !== 'floor' && b.kind !== 'roof' && b.max.y < 6.5 && inR(Zn.restricted, { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }) && !inR(Zn.chamber, { x: (b.min.x + b.max.x) / 2, z: (b.min.z + b.max.z) / 2 }));
  let reach = 0, grew = true;
  while (grew) { grew = false; for (const b of inside) if (b.max.y > reach && b.max.y <= reach + jump + 0.01) { reach = b.max.y; grew = true; } }
  ok(reach + jump < 3.2 - 0.3, `highest standable point in storage ${reach.toFixed(2)} m + jump ${jump.toFixed(2)} m stays below the 3.2 m window`);
}

// ---------- Simulated walks ----------
let seq = 0;
const cmd = (yaw: number, mz: number, mx = 0, buttons = 0) => ({ seq: ++seq, moveX: mx, moveZ: mz, yaw, pitch: 0, buttons, weapon: 0 });
function setup(x: number, y: number, z: number) {
  const w = new World(map, 3); w.ai.enemies.length = 0;
  const p = w.addPlayer(1); p.pos = v3(x, y, z); p.vel = v3(); return { w, p };
}
const run = (w: World, secs: number, f: (t: number) => ReturnType<typeof cmd>) => { for (let t = 0; t < secs; t += SIM_DT) w.step(SIM_DT, new Map([[1, f(t)]])); };
const yawTo = (dx: number, dz: number) => Math.atan2(dx, dz);

// 1) Rear entrance: climb the broken stairs (jumping the gaps), cross the window, drop in — no damage.
{
  const { w, p } = setup(-8.5, 0, -7.4);
  let maxY = 0;
  run(w, 9, (t) => { maxY = Math.max(maxY, p.pos.y); return p.pos.x > -19.8 ? cmd(yawTo(-1, 0), 1, 0, Math.round(t / SIM_DT) % 2 ? Btn.Jump : 0) : cmd(yawTo(0, 1), 1); });
  run(w, 3, () => cmd(yawTo(0, 1), 1));
  ok(maxY > 3.1, `climbed the broken stairs to the platform (max height ${maxY.toFixed(2)} m)`);
  ok(p.pos.z > -5.8 && p.pos.y < 0.05 && inR(Zn.restricted, p.pos), `dropped into restricted storage (${p.pos.x.toFixed(1)}, ${p.pos.y.toFixed(2)}, ${p.pos.z.toFixed(1)})`);
  ok(p.hp === PLAYER.maxHp && p.status === 'alive', `no fall damage (hp ${p.hp})`);
  // Try to get back: run + jump into the divider below the window from many angles.
  let topY = 0;
  for (const dx of [-1, -0.5, 0, 0.5, 1]) {
    p.pos = v3(-21.6 + dx, 0, -4.5); p.vel = v3();
    run(w, 3, (t) => { topY = Math.max(topY, p.pos.y); return cmd(yawTo(dx * 0.2, -1), 1, 0, Btn.Jump | (t % 0.5 < 0.25 ? Btn.Sprint : 0)); });
  }
  ok(topY < 1.5 && p.pos.z > -5.85, `can't jump back up to the window (max ${topY.toFixed(2)} m)`);
}

// 2) Exit: walk up the inclined container from the chamber floor, out onto the ledge, drop outside.
{
  const { w, p } = setup(rampFoot.x, 0, rampFoot.z - 1);
  let maxY = 0, insideTube = 0;
  let lastTube = v3();
  run(w, 8, () => { maxY = Math.max(maxY, p.pos.y); if (inR(Zn.ramp, p.pos)) { insideTube++; lastTube = { ...p.pos }; } return cmd(0, 1); });
  ok(maxY > 3.3 && lastTube.y > 3.2, `ran up through the container (max ${maxY.toFixed(2)} m)`);
  const bz = map.areas.find((a) => a.name === 'Main market')!.max.z;
  ok(p.pos.y < 0.05 && p.pos.z > bz && p.hp === PLAYER.maxHp && p.status === 'alive', `dropped outside the north wall, no fall damage (${p.pos.x.toFixed(1)}, ${p.pos.y.toFixed(2)}, ${p.pos.z.toFixed(1)}, hp ${p.hp})`);
  // Try to get back in from outside: jump at the hole from below and from the sides.
  let topY = 0;
  for (const [x, z, yaw] of [[rampFoot.x, bz + 0.6, yawTo(0, -1)], [rampFoot.x - 1, bz + 2, yawTo(0.3, -1)], [rampFoot.x + 1, bz + 2, yawTo(-0.3, -1)]] as [number, number, number][]) {
    p.pos = v3(x, 0, z); p.vel = v3();
    run(w, 3, (t) => { topY = Math.max(topY, p.pos.y); return cmd(yaw, 1, 0, Math.round(t / SIM_DT) % 2 ? Btn.Jump : 0); });
  }
  ok(topY < 1.5, `can't climb back in through the exit (max ${topY.toFixed(2)} m)`);
}

// ---------- Sight lines: nobody outside the chamber can see a boss / guard inside it ----------
{
  const w = new World(map, 4);
  const ter = map.territories.market;
  const targets: V3[] = [];
  for (let x = Zn.chamber.min.x + 0.5; x < Zn.chamber.max.x; x += 1.5) for (let z = Zn.chamber.min.z + 0.5; z < Zn.chamber.max.z; z += 1.5) {
    const p = v3(x, 0, z);
    if (!inTerritory(ter, p)) continue; // tunnel + ramp are not boss ground
    if (!isFree(v3(x, 0.02, z), 0.4, 1.8, map.boxes)) continue;
    for (const y of [0.5, 1.5, 2.6]) targets.push(v3(x, y, z));
  }
  const eyes: V3[] = [];
  const eye = (x: number, z: number, y0 = 0) => { if (isFree(v3(x, y0 + 0.02, z), 0.3, 1.8, map.boxes)) eyes.push(v3(x, y0 + 1.62, z)); };
  for (let x = -60; x <= 60; x += 2.5) for (let z = -60; z <= 60; z += 2.5) {
    const p = { x, z };
    if (inR(Zn.chamber, p)) continue;
    eye(x, z);
  }
  for (let x = Zn.shop.min.x; x < -19.6; x += 1) for (let z = -9.3; z < -6.2; z += 1) eye(x, z, 3.2); // on the stair platform
  for (let x = Zn.tunnel.max.x - 2.2; x <= Zn.tunnel.max.x - 0.2; x += 0.5) for (let z = -1; z <= 1.8; z += 0.7) eye(x, z); // right in front of the tunnel door
  for (let x = Zn.tunnel.max.x - 2.1; x <= Zn.tunnel.max.x - 0.3; x += 0.6) for (let z = 2.4; z <= 5.7; z += 0.8) eye(x, z); // inside the tunnel's first leg (before the corner)
  let seen = 0, checks = 0, example = '';
  for (const e of eyes) for (const t of targets) {
    if (Math.hypot(e.x - t.x, e.z - t.z) > 120) continue;
    checks++;
    if (w.ai.los(e, t)) { seen++; if (!example) example = `(${e.x.toFixed(1)},${e.y.toFixed(1)},${e.z.toFixed(1)}) → (${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)})`; }
  }
  ok(seen === 0, `no line of sight into the boss chamber from outside, the shop, the stairs, storage or the tunnel's first leg (${checks} checks)${seen ? ' e.g. ' + example : ''}`);
}

// ---------- Boss + guards spawn inside and never leave the chamber ----------
{
  for (let s = 0; s < 20; s++) {
    const w = new World(map, 500 + s);
    const g = w.ai.enemies.filter((e) => e.kind === 'boss' || e.kind === 'elite');
    if (!g.every((e) => inTerritory(map.territories.market, e.pos))) { ok(false, `seed ${500 + s}: boss/elite spawned outside the chamber`); break; }
    if (s === 19) ok(true, 'boss + 4 elite guards always spawn inside the chamber (20 raids)');
  }
  const st = new World(map, 77).ai.enemies.filter((e) => e.area === 'storage');
  ok(st.length === 2 && st.every((e) => inR(Zn.restricted, e.pos) && !inR(Zn.chamber, e.pos)), `2 bandits guard the restricted storage (${st.length})`);
  // Chase: player shows up in the chamber, then flees through the tunnel into storage and on to the platform window.
  const w = new World(map, 9);
  w.ai.enemies.splice(0, w.ai.enemies.length, ...w.ai.enemies.filter((e) => e.kind === 'boss' || e.kind === 'elite'));
  const p = w.addPlayer(1); p.hp = 1e9;
  const route: [number, number][] = [[14, 11], [10, 11], [10, 7.3], [18.8, 7.3], [18.8, 1], [10, -3], [-10, 0], [-21, -4]];
  let worst = 0, i = 0, engaged = false;
  p.pos = v3(14, 0, 11);
  for (let t = 0; t < 40; t += SIM_DT) {
    const [tx, tz] = route[Math.min(i, route.length - 1)];
    if (Math.hypot(tx - p.pos.x, tz - p.pos.z) < 0.6 && i < route.length - 1) i++;
    w.step(SIM_DT, new Map([[1, cmd(yawTo(tx - p.pos.x, tz - p.pos.z), t < 3 ? 0 : 1, 0, Btn.Sprint)]]));
    if (process.env.DBG && Math.round(t / SIM_DT) % 120 === 0) console.log(t.toFixed(1), p.pos.x.toFixed(1), p.pos.z.toFixed(1), p.status, w.ai.enemies.map((e) => `${e.kind}:${e.state}@${e.pos.x.toFixed(0)},${e.pos.z.toFixed(0)}`).join(' '));
    for (const e of w.ai.enemies) {
      if (e.state === 'chase') engaged = true;
      if (!inTerritory(map.territories.market, e.pos, 0.5)) { if (process.env.DBG && !worst) console.log('OUT', t.toFixed(2), e.kind, e.state, e.pos.x.toFixed(2), e.pos.z.toFixed(2)); worst = Math.max(worst, 1); }
    }
  }
  ok(engaged, 'boss / guards engage a player inside the chamber');
  ok(worst === 0, 'boss and guards never leave the chamber (not even into the tunnel) while chasing');
}
