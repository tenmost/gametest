import { buildRaidMap } from '../src/sim/mapData';
import { World } from '../src/sim/World';
import { SIM_DT } from '../src/sim/config';
import { Btn } from '../src/sim/protocol';
const w = new World(buildRaidMap(), 777);
for (let i = 1; i <= 4; i++) w.addPlayer(i, i - 1, null);
const ai: any = w.ai; const T: Record<string, number[]> = {};
const wrap = (o: any, n: string, tag: string) => { const f = o[n].bind(o); o[n] = (...a: any[]) => { const t = performance.now(); const r = f(...a); (T[tag] ??= []).push(performance.now() - t); return r; }; };
wrap(ai, 'think', 'think'); wrap(ai, 'act', 'act'); wrap(ai.nav, 'findPath', 'path'); wrap(ai, 'canSee', 'canSee');
const step: number[] = [];
for (let f = 0; f < 3600; f++) {
  const t = f / 60, inp = new Map();
  for (let i = 1; i <= 4; i++) inp.set(i, { seq: 0, moveX: Math.sin(t * .3 + i), moveZ: 1, yaw: t * .2 + i, pitch: 0, buttons: Btn.Sprint, weapon: 0 });
  const a = performance.now(); w.step(SIM_DT, inp); step.push(performance.now() - a);
}
const q = (a: number[], p: number) => [...a].sort((x, y) => x - y)[Math.floor(a.length * p)]?.toFixed(3);
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0).toFixed(0);
console.log('step p50', q(step, .5), 'p99', q(step, .99), 'max', q(step, .9999));
for (const [k, a] of Object.entries(T)) console.log(k, 'n', a.length, 'total ms', sum(a), 'p99', q(a, .99), 'max', Math.max(...a).toFixed(2));
