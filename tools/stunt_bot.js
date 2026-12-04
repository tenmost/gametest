// Stunt Bike test bot (v1.79.0). Drives every level with every bike using the REAL game code from stunt-bike/game.html
// (the "STUNT BIKE CORE" script block) and prints time, crashes and where it crashed. Run after changing levels or physics:
//   node tools/stunt_bot.js            → table          node tools/stunt_bot.js --stars → suggested STARS array
// A level is OK when every bike finishes. STARS = 3★ ≈ Dirt Rider bot time × 1.06, 2★ = 3★ × 1.35 (rounded to .5 s).
const fs = require('fs'), path = require('path');
const html = fs.readFileSync(path.join(__dirname, '..', 'stunt-bike', 'game.html'), 'utf8');
const a = html.indexOf('/* ================= STUNT BIKE CORE'), b = html.indexOf("if (typeof module !== 'undefined') module.exports = SB;");
if (a < 0 || b < 0) throw Error('STUNT BIKE CORE block not found in stunt-bike/game.html');
const SB = new Function(html.slice(a, b) + '\nreturn SB;')();
function drive(li, bi) {
  const S = SB.newRun(li, bi), crashX = [];
  while (S.state !== 'done' && S.t < 150 && crashX.length < 25) {
    const P = S.p, R = P[0], F = P[1], ang = Math.atan2(F.y - R.y, F.x - R.x), onG = S.ground[0] > 0 || S.ground[1] > 0;
    const g0 = SB.groundY(S.T, R.x + 40), g1 = SB.groundY(S.T, R.x + 40 + SB.WB), target = g0 && g1 ? Math.atan2(g1.y - g0.y, SB.WB) : 0;
    const inp = { gas: true };
    if (onG) { if (ang - target < -0.3) inp.fwd = true; else if (ang - target > 0.45) inp.back = true; }
    else { if (ang < target - 0.12) inp.fwd = true; else if (ang > target + 0.12) inp.back = true; }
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
console.log(bad ? `✗ ${bad} level(s) not finished by every bike` : '✓ every bike finishes every level');
process.exit(bad ? 1 : 0);
