// Adaptive resolution must only lower the resolution when that makes the game faster.
// Run: npx tsx tests/adaptive.test.ts
import { AdaptiveResolution } from '../src/render/AdaptiveResolution';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
(globalThis as any).window = { devicePixelRatio: 1 };
function run(fpsAt: (level: number) => number, seconds = 120, mobile = false) {
  let lvl = 0;
  const eng = { setHardwareScalingLevel: (l: number) => { lvl = l; } };
  const ar = new AdaptiveResolution(eng, mobile);
  const trace: number[] = [];
  let t = 0, nextS = 1;
  while (t < seconds) { // every frame takes as long as the current resolution allows
    const dt = 1 / fpsAt(lvl);
    ar.update(dt); t += dt;
    if (t >= nextS) { trace.push(ar.percent()); nextS++; }
  }
  return { ar, trace };
}
// Browser/display caps the frame rate at 41 no matter what: resolution must stay sharp.
const capped = run(() => 41);
ok(Math.min(...capped.trace.slice(10)) >= 90, `capped at 41 fps: resolution stays high (min ${Math.min(...capped.trace.slice(10))} %, end ${capped.ar.percent()} %)`);
// 50 Hz display: never mistaken for a slow GPU
const hz50 = run(() => 50);
ok(hz50.ar.percent() === 100, `50 Hz display keeps full resolution (${hz50.ar.percent()} %)`);
// GPU-bound: fps proportional to 1/pixels — 30 fps at full res, so it must drop resolution and gain speed
const gpu = run((l) => Math.min(60, 30 * l * l), 60, true);
const endFps = Math.min(60, 30 * (1 / (gpu.ar.percent() / 100)) ** 2);
ok(gpu.ar.percent() < 90 && endFps >= 45, `GPU-bound device lowers resolution and gets faster (${gpu.ar.percent()} %, ~${endFps.toFixed(0)} fps)`);
// Fast GPU: stays at full resolution
const fast = run(() => 60);
ok(fast.ar.percent() === 100, `fast device stays at 100 % (${fast.ar.percent()} %)`);
