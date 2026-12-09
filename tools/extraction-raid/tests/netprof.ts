// Phase 1 profiling: host simulation cost + snapshot traffic (no network, no Babylon).
import { buildRaidMap } from '../src/sim/mapData';
import { SIM_DT } from '../src/sim/config';
import { Btn, type InputCmd } from '../src/sim/protocol';
(globalThis as any).window = globalThis; (globalThis as any).localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
(async () => {
const { HostSession } = await import('../src/net/Online');
const map = buildRaidMap();
const N = +(process.argv[2] ?? 4);
const sent: { t: string; bytes: number; at: number; parts: Record<string, number> }[] = [];
let clock = 0;
const rec = (m: any, to: string) => { const parts: Record<string, number> = {}; for (const k of Object.keys(m)) parts[k] = JSON.stringify(m[k]).length;
  sent.push({ t: m.t, bytes: JSON.stringify(m).length, at: clock, parts, to } as any); };
const room: any = { key: 'h', name: 'Host', level: 3, acc: true, send(m: any) { rec(m, '*'); }, sendTo(k: string, m: any) { rec(m, k); }, connectPeer() {}, direct: () => true };
const seats: any = { h: { id: 1, slot: 0 } };
for (let i = 2; i <= N; i++) seats['g' + i] = { id: i, slot: i - 1 };
const go: any = { t: 'go', raid: 'r', seed: 777, dur: 900, host: 'h', seats };
const s = new HostSession(room, map, null, go);
const st: number[] = [], bc: number[] = [], ai: number[] = [];
const ws = s.world.step.bind(s.world); (s.world as any).step = (dt: number, i: any) => { const a = performance.now(); ws(dt, i); st.push(performance.now() - a); };
const aiS = (s.world as any).ai.update?.bind((s.world as any).ai); if (aiS) (s.world as any).ai.update = (...x: any[]) => { const a = performance.now(); const r = aiS(...x); ai.push(performance.now() - a); return r; };
const bS = (s as any).broadcast.bind(s); (s as any).broadcast = () => { const a = performance.now(); bS(); bc.push(performance.now() - a); };
for (let i = 2; i <= N; i++) (room.onRaid)({ t: 'join', id: i, k: 'g' + i, n: 'G' + i, lv: 2, ac: 1, kit: null });
const cmd = (t: number): InputCmd => ({ seq: 0, moveX: Math.sin(t * .3), moveZ: 1, yaw: t * .2, pitch: 0, buttons: (Math.floor(t * 2) % 5 === 0 ? Btn.Fire : 0) | Btn.Sprint, weapon: 0 });
const tickMs: number[] = []; const frame = 1 / 60;
const T = +(process.argv[3] ?? 60);
for (let f = 0; f < T * 60; f++) {
  clock = f * frame;
  for (let i = 2; i <= N; i++) room.onRaid({ t: 'in', id: i, k: 'g' + i, n: f, c: cmd(clock + i) });
  const a = performance.now();
  s.update(frame, () => cmd(clock), () => {});
  tickMs.push(performance.now() - a);
}
const w = s.world;
tickMs.sort((a, b) => a - b);
const q = (p: number) => tickMs[Math.floor(tickMs.length * p)].toFixed(3);
const snaps = sent.filter((m: any) => (m.t === 's' || m.t === 'r') && m.to === 'g2');
const bytes = snaps.reduce((a, m) => a + m.bytes, 0);
const parts: Record<string, number> = {};
for (const m of snaps) for (const [k, v] of Object.entries(m.parts)) parts[k] = (parts[k] ?? 0) + v;
console.log(`players ${N}, enemies ${w.ai.enemies.length}, loot ${w.loot.length}, containers ${w.containers.length}, breakables ${w.breakables.length}`);
console.log(`frame (1 sim step @60Hz) ms: p50 ${q(.5)} p95 ${q(.95)} p99 ${q(.99)} max ${tickMs[tickMs.length - 1].toFixed(2)}`);
console.log(`messages to ONE guest (s+r) ${snaps.length} in ${T}s = ${(snaps.length / T).toFixed(1)}/s, avg ${Math.round(bytes / snaps.length)} B, max ${Math.max(...snaps.map((m) => m.bytes))} B, ${Math.round(bytes / T / 1024)} KB/s per guest`);
console.log('bytes/s by field:', Object.fromEntries(Object.entries(parts).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, Math.round(v / T)])));
const pq=(a:number[],p:number)=>{const b=[...a].sort((x,y)=>x-y);return b[Math.floor(b.length*p)]?.toFixed(3)};
console.log('world.step ms p50/p95/max',pq(st,.5),pq(st,.95),pq(st,.999),' ai.step',pq(ai,.5),pq(ai,.95),pq(ai,.999),' broadcast',pq(bc,.5),pq(bc,.95),pq(bc,.999));
console.log('guest input msg ~', JSON.stringify({ t: 'in', id: 2, c: { ...cmd(1), own: { p: [1.23, 0, 4.56], v: [1, 0, 2], c: 0, g: 1 } } }).length, 'B x 15/s per guest');
})();
