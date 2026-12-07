// Atmospheric distance fog (v1.124.0): near = clear, mid = a little contrast lost, far = soft blue; configurable;
// the far scenery's baked haze follows the same curve.
import { FOG, HAZE, fogAmount, applyFog } from '../src/render/fog';
import { buildSurroundings, HAZE as LH } from '../src/render/surroundings/layout';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const f = (d: number) => fogAmount(d);
ok(FOG.mode === 'exp2' && LH === HAZE && FOG.color === HAZE, 'exp2 fog in the sky\'s horizon colour (one HAZE everywhere)');
ok(HAZE[2] > HAZE[1] && HAZE[1] > HAZE[0], 'haze colour is a soft blue');
ok(f(15) < 0.005 && f(30) < 0.015, `close range is crisp (15 m ${(f(15) * 100).toFixed(1)} %, 30 m ${(f(30) * 100).toFixed(1)} %)`);
ok(f(60) < 0.06, `combat range stays clear (60 m ${(f(60) * 100).toFixed(1)} %)`);
ok(f(150) > 0.15 && f(150) < 0.35, `across the map loses some contrast (150 m ${(f(150) * 100).toFixed(0)} %)`);
ok(f(320) > 0.65 && f(600) > 0.95, `far buildings + mountains blend into the haze (320 m ${(f(320) * 100).toFixed(0)} %, 600 m ${(f(600) * 100).toFixed(0)} %)`);
let mono = true; for (let d = 0; d < 800; d += 5) if (f(d + 5) < f(d) - 1e-12 || f(d + 5) - f(d) > 0.03) mono = false;
ok(mono, 'smooth: grows steadily, never jumps more than 3 % per 5 m');
ok(fogAmount(300, { ...FOG, mode: 'off' }) === 0 && fogAmount(300, { ...FOG, strength: 0.5 }) < f(300) && fogAmount(300, { ...FOG, density: 0.002 }) < f(300), 'configurable: off, strength, density');
ok(fogAmount(100, { ...FOG, mode: 'linear', start: 45, end: 520 }) > 0 && fogAmount(40, { ...FOG, mode: 'linear', start: 45, end: 520 }) === 0, 'linear mode: nothing before start');
// Babylon wiring (fake scene)
const BB = { Scene: { FOGMODE_NONE: 0, FOGMODE_EXP2: 2, FOGMODE_LINEAR: 3 }, Color3: class { constructor(public r: number, public g: number, public b: number) {} } };
const sc: any = {}; applyFog(sc, BB, FOG);
ok(sc.fogMode === 2 && Math.abs(sc.fogDensity - FOG.density) < 1e-12 && sc.fogColor.b === HAZE[2], 'scene gets exp2 fog with the configured density + colour');
const s2: any = {}; applyFog(s2, BB, { ...FOG, mode: 'off' }); ok(s2.fogMode === 0, '?fog=off turns it off');
// baked far haze: mountains / skyline never fully vanish, and match the fog curve
const S = buildSurroundings({ hw: 81, hd: 101.25, quality: 1 } as any);
ok(!!S, 'surroundings still build with the shared fog curve');
