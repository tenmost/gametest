// Zoomed top-down plan of one part of the raid map (for placing props): npx tsx tests/drawArea.ts x0 z0 x1 z1 out.svg [scale]
import { writeFileSync } from 'fs';
import { buildRaidMap } from '../src/sim/mapData';
const [x0, z0, x1, z1] = process.argv.slice(2, 6).map(Number), out = process.argv[6] ?? 'area.svg', k = +(process.argv[7] ?? 14);
const m = buildRaidMap(), W = (x1 - x0) * k, H = (z1 - z0) * k;
const X = (x: number) => (x - x0) * k, Y = (z: number) => (z1 - z) * k;
const col: Record<string, string> = { wall: '#444', building: '#7a7468', prop: '#8a6d4e', hidden: '#a33', scaffold: '#b8a24a', container: '#e0b44a', barrier: '#bbb', foliage: '#3d7a3d', tape: '#ff0' };
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif"><rect width="${W}" height="${H}" fill="#2f3a2c"/>`;
for (const r of m.roads) s += `<polyline points="${r.pts.map(([x, z]) => `${X(x)},${Y(z)}`).join(' ')}" fill="none" stroke="#5b5d58" stroke-width="${r.width * k}"/>`;
const d: any = m.district;
for (const w of d.walks ?? []) s += `<rect x="${X(w.x0)}" y="${Y(w.z1)}" width="${(w.x1 - w.x0) * k}" height="${(w.z1 - w.z0) * k}" fill="#777" opacity=".5"/>`;
for (const e of d.road?.entries ?? []) s += `<rect x="${X(e.x0)}" y="${Y(e.z1)}" width="${(e.x1 - e.x0) * k}" height="${(e.z1 - e.z0) * k}" fill="#555" opacity=".7"/>`;
for (const e of m.extracts) s += `<rect x="${X(e.min.x)}" y="${Y(e.max.z)}" width="${(e.max.x - e.min.x) * k}" height="${(e.max.z - e.min.z) * k}" fill="#2e8b57" opacity=".5"/>`;
for (const b of m.boxes) { if (b.kind === 'floor' || b.max.x < x0 || b.min.x > x1 || b.max.z < z0 || b.min.z > z1) continue; const c = col[b.kind] ?? '#999';
  s += `<rect x="${X(b.min.x)}" y="${Y(b.max.z)}" width="${Math.max(1, (b.max.x - b.min.x) * k)}" height="${Math.max(1, (b.max.z - b.min.z) * k)}" fill="${c}" opacity="${b.min.y > 2 ? .35 : .9}" stroke="#000" stroke-width=".5"/>`; }
for (const c of m.containers) s += `<rect x="${X(c.box.min.x)}" y="${Y(c.box.max.z)}" width="${(c.box.max.x - c.box.min.x) * k}" height="${(c.box.max.z - c.box.min.z) * k}" fill="${c.tier === 'high' ? '#e33' : '#ee3'}"/>`;
for (const l of m.lootPoints) s += `<circle cx="${X(l.pos.x)}" cy="${Y(l.pos.z)}" r="3" fill="#0ff"/>`;
for (const a of m.aiAnchors as any[]) s += `<circle cx="${X(a.pos?.x ?? a.x)}" cy="${Y(a.pos?.z ?? a.z)}" r="5" fill="none" stroke="#f0f" stroke-width="2"/>`;
for (const sp of m.spawns) s += `<circle cx="${X(sp.pos.x)}" cy="${Y(sp.pos.z)}" r="7" fill="#39f"/>`;
for (let x = Math.ceil(x0); x <= x1; x++) if (x % 2 === 0) s += `<line x1="${X(x)}" y1="0" x2="${X(x)}" y2="${H}" stroke="#fff" stroke-opacity="${x % 10 === 0 ? .45 : .1}"/>` + (x % 10 === 0 ? `<text x="${X(x) + 2}" y="12" fill="#fff" font-size="11">${x}</text>` : '');
for (let z = Math.ceil(z0); z <= z1; z++) if (z % 2 === 0) s += `<line x1="0" y1="${Y(z)}" x2="${W}" y2="${Y(z)}" stroke="#fff" stroke-opacity="${z % 10 === 0 ? .45 : .1}"/>` + (z % 10 === 0 ? `<text x="2" y="${Y(z) - 2}" fill="#fff" font-size="11">${z}</text>` : '');
writeFileSync(out, s + '</svg>');
