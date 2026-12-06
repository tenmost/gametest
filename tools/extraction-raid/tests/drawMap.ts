// Renders the raid map's collision data to a top-down SVG (for checking layout against the sketch).
import { writeFileSync } from 'fs';
import { buildRaidMap } from '../src/sim/mapData';
const m = buildRaidMap(), k = 4, W = m.size.w * k, H = m.size.d * k;
const X = (x: number) => (x + m.size.w / 2) * k, Y = (z: number) => (m.size.d / 2 - z) * k;
const col: Record<string, string> = { wall: '#555', building: '#7a7468', house: '#9c8668', roof: 'none', shelf: '#4f7a8c', crate: '#9a7246', counter: '#6f6a63',
  pallet: '#b08d57', container: '#e0b44a', shipping: '#9c4a32', barrier: '#bbb', berm: '#5d5848', car: '#3d5a80', bed: '#ddd', rack: '#5b6470', extractWall: '#7e8c6d', bunker: 'none', freezer: '#cfe3ea' };
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="sans-serif"><rect width="${W}" height="${H}" fill="#3e4a3a"/>`;
for (const r of m.roads) s += `<polyline points="${r.pts.map(([x, z]) => `${X(x)},${Y(z)}`).join(' ')}" fill="none" stroke="#6b6d68" stroke-width="${r.width * k}" stroke-linejoin="round"/>`;
for (const a of m.areas) s += `<rect x="${X(a.min.x)}" y="${Y(a.max.z)}" width="${(a.max.x - a.min.x) * k}" height="${(a.max.z - a.min.z) * k}" fill="${a.tier === 'high' ? '#7a6440' : a.tier === 'mid' ? '#4d5458' : '#4a4a40'}"/>`;
for (const e of m.extracts) s += `<rect x="${X(e.min.x)}" y="${Y(e.max.z)}" width="${(e.max.x - e.min.x) * k}" height="${(e.max.z - e.min.z) * k}" fill="${e.type === 'bunker' ? '#2f6f86' : '#2e8b57'}" opacity=".6"/>`;
for (const b of m.boxes) { const c = col[b.kind]; if (!c || c === 'none' || b.kind === 'floor') continue;
  s += `<rect x="${X(b.min.x)}" y="${Y(b.max.z)}" width="${Math.max(1, (b.max.x - b.min.x) * k)}" height="${Math.max(1, (b.max.z - b.min.z) * k)}" fill="${c}"/>`; }
for (const l of m.lootPoints) s += `<circle cx="${X(l.pos.x)}" cy="${Y(l.pos.z)}" r="2" fill="${l.tier === 'high' ? '#ffd166' : l.tier === 'mid' ? '#9fd3ff' : '#c8c8c8'}"/>`;
for (const a of m.areas) s += `<text x="${X((a.min.x + a.max.x) / 2)}" y="${Y(a.max.z) + 18}" fill="#fff" font-size="15" text-anchor="middle" font-weight="700">${a.name}</text>`;
for (const e of m.extracts) s += `<text x="${X((e.min.x + e.max.x) / 2)}" y="${Y((e.min.z + e.max.z) / 2) + 10}" fill="#fff" font-size="30" font-weight="800" text-anchor="middle">${e.id}</text>`;
for (const sp of m.spawns) s += `<circle cx="${X(sp.pos.x)}" cy="${Y(sp.pos.z)}" r="12" fill="${sp.side === 'north' ? '#397fb8' : '#b77b43'}" stroke="#fff" stroke-width="2"/><text x="${X(sp.pos.x)}" y="${Y(sp.pos.z) + 5}" fill="#fff" font-size="13" text-anchor="middle" font-weight="700">${sp.name}</text>`;
const t = m.targetSpawn.pos; s += `<circle cx="${X(t.x)}" cy="${Y(t.z)}" r="6" fill="#c0392b"/>`;
s += `<text x="10" y="${H - 10}" fill="#ddd" font-size="13">${m.size.w.toFixed(0)} × ${m.size.d.toFixed(0)} m · gold dots = high-value loot, blue = mid, grey = low · yellow boxes = storage boxes · red = training target</text></svg>`;
writeFileSync(process.argv[2] ?? 'map.svg', s);
