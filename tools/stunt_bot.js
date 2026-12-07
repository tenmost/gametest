// Stunt Bike test bot (v1.126.0: the bot leans in the air like a player — GAS = nose down, BRAKE = nose up). Drives every level with every bike using the REAL game code from stunt-bike/game.html
// (the "STUNT BIKE CORE" script block) and prints time, crashes and where it crashed. Run after changing levels or physics:
//   node tools/stunt_bot.js            → table          node tools/stunt_bot.js --stars → suggested STARS array
// A level is OK when every bike finishes. STARS = 3★ ≈ Dirt Rider bot time × 1.06, 2★ = 3★ × 1.35 (rounded to .5 s).
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'stunt-bike', 'game.html'), 'utf8');
const a = html.indexOf('/* ================= STUNT BIKE CORE'), b = html.indexOf("if (typeof module !== 'undefined') module.exports = SB;");
if (a < 0 || b < 0) throw Error('STUNT BIKE CORE block not found in stunt-bike/game.html');
const SB = new Function(html.slice(a, b) + '\nreturn SB;')();
// a simple "good player": on the ground hold GAS; in the air lean (GAS = nose down, BRAKE = nose up)
// so the bike's angle matches the ground where it will land
function pilot(S) {
  if (S.state !== 'ride') return { gas: true };
  const P = S.p, R = P[0], F = P[1], DT = SB.DT;
  const air = S.ground[0] <= 0 && S.ground[1] <= 0;
  const ang = Math.atan2(F.y - R.y, F.x - R.x), wrap = d => Math.atan2(Math.sin(d), Math.cos(d));
  const vel = q => [(q.x - q.px) / DT, (q.y - q.py) / DT];
  const [fvx, fvy] = vel(F), [rvx, rvy] = vel(R), L = Math.hypot(F.x - R.x, F.y - R.y);
  const w = ((fvx - rvx) * -(F.y - R.y) / L + (fvy - rvy) * (F.x - R.x) / L) / L;   // + = nose down
  if (!air) {
    const g0 = SB.groundY(S.T, R.x + 40), g1 = SB.groundY(S.T, R.x + 40 + SB.WB);
    const tg = g0 && g1 ? Math.atan2(g1.y - g0.y, SB.WB) : 0, d = wrap(tg - ang);
    return { gas: d < .55 };                                   // let go of GAS when the front lifts a lot (wheelie)
  }
  // where will it land? walk the flight path until it meets the ground
  let x = R.x, y = R.y, vx = rvx, vy = rvy, t = 0, tg = 0;
  for (; t < 3; t += .02) { vy += SB.G * .02; x += vx * .02; y += vy * .02; const g = SB.groundY(S.T, x); if (g && y >= g.y - S.B.r - 4) { const g1 = SB.groundY(S.T, x + SB.WB); tg = g1 ? Math.atan2(g1.y - g.y, SB.WB) : 0; break; } }
  const d = wrap(tg - ang), wantW = Math.max(-5, Math.min(5, d / Math.max(.25, t) * 1.2));
  return { gas: wantW > w + .4, brake: wantW < w - .4 };
}
function drive(li, bi, gasOnly) {
  const S = SB.newRun(li, bi), crashX = [];
  while (S.state !== 'done' && S.t < 150 && crashX.length < 25) {
    const P = S.p, inp = gasOnly ? { gas: true } : pilot(S);       // v1.126.0: no auto-landing — the bot must lean with GAS/BRAKE in the air
    SB.step(S, inp); for (const e of S.events) if (e === 'crash') crashX.push(Math.round(P[2].x));
  }
  return { done: S.finished, t: +SB.time(S).toFixed(2), crashes: S.crashes, crashX };
}
const stars = []; let bad = 0;
SB.LEVELS.forEach((L, li) => {
  const r = SB.BIKES.map((_, bi) => drive(li, bi)); if (r.some(x => !x.done)) bad++;
  const base = r[0].crashes === 0 ? r[0].t : r[0].t - 1.5, s3 = Math.round(base * 1.06 * 2) / 2; stars.push([s3, Math.round(s3 * 1.35 * 2) / 2]);
  console.log(String(li + 1).padStart(2), L.name.padEnd(14), '|', r.map(x => (x.done ? x.t + 's' : 'DNF') + ' c' + x.crashes + (x.crashX.length ? ' @' + x.crashX.slice(0, 4).join(',') : '')).join(' | '), '| STARS now', JSON.stringify(SB.STARS[li]));
});
if (process.argv.includes('--stars')) console.log('suggested STARS =', JSON.stringify(stars));
// v1.126.0 (Dainis: "too easy — just holding gas finished everything"): a rider who ONLY holds gas must crash on most levels
const easy = SB.LEVELS.filter((_, li) => { const r = drive(li, 0, true); return r.done && r.crashes === 0; }).length;
console.log('gas-only rider finishes', easy, 'of', SB.LEVELS.length, 'levels without a crash (must be ≤ 2)'); if (easy > 2) bad++;
console.log(bad ? `✗ ${bad} level(s) not finished by every bike` : '✓ every bike finishes every level');
process.exit(bad ? 1 : 0);
