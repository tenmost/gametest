// Top-down plan of the main warehouse → SVG (npx tsx tests/drawWarehouse.ts > warehouse.svg).
import { buildRaidMap } from '../src/sim/mapData';
const m = buildRaidMap(), S = 16, X0 = -27, Z1 = 26, W = 54 * S, H = 60 * S;
const X = (x: number) => (x - X0) * S, Y = (z: number) => (Z1 - z) * S;
const col: Record<string, string> = { building: '#cfc8bb', shipping: '#b4532f', shelf: '#4f7a8c', crate: '#9a7246', pallet: '#b08d57', counter: '#77716a', container: '#6d8a3a',
  stairs: '#e0b52a', platform: '#8a9096', scaffold: '#a8432c', hidden: '#a8432c', berm: '#8c8572', barrier: '#a7a7a1', roof: 'none' };
let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="system-ui,sans-serif"><rect width="100%" height="100%" fill="#2e3a2e"/>`;
const zr = (k: string, fill: string) => { const r = m.zones[k]; s += `<rect x="${X(r.min.x)}" y="${Y(r.max.z)}" width="${(r.max.x - r.min.x) * S}" height="${(r.max.z - r.min.z) * S}" fill="${fill}"/>`; };
zr('shop', '#5b6467'); zr('restricted', '#4a4f55'); zr('chamber', '#6b3434');
for (const b of m.boxes) {
  if (b.kind === 'floor' || b.kind === 'roof' || !(b.max.x > X0 && b.min.x < 27 && b.max.z > -34 && b.min.z < Z1)) continue;
  const c = col[b.kind] ?? '#999'; if (c === 'none') continue;
  s += `<rect x="${X(b.min.x)}" y="${Y(b.max.z)}" width="${(b.max.x - b.min.x) * S}" height="${(b.max.z - b.min.z) * S}" fill="${c}" opacity="${b.kind === 'hidden' ? 0.35 : 1}"/>`;
}
const lab = (x: number, z: number, t: string, c = '#fff', fs = 15) => (s += `<text x="${X(x)}" y="${Y(z)}" fill="${c}" font-size="${fs}" font-weight="700" text-anchor="middle" paint-order="stroke" stroke="#000" stroke-width="3">${t}</text>`);
lab(0, -19, 'SHOP / RETAIL'); lab(0, -29.2, '▲ MAIN ENTRANCE', '#7dff8a'); lab(-25.6, -16.6, 'SIDE ▶', '#7dff8a', 12); lab(25.4, -16.6, '◀ SIDE', '#7dff8a', 12);
lab(-14.5, -10.2, '① BROKEN STAIRS → platform 3.2 m', '#ffd24a', 13); lab(-21.6, -5.2, '↓ DROP', '#ffd24a', 13);
lab(-9.5, 1.8, '② RESTRICTED STORAGE', '#ddd'); lab(18.8, -4.6, '③ L-TUNNEL', '#ff9b6b', 13);
lab(14.5, 16.5, '④ BOSS CHAMBER', '#ff8080'); lab(12.8, 11.9, '☠ boss', '#ff5050', 13);
lab(6.4, 23.5, '⑤ RAMP UP → DROP OUTSIDE ▲', '#8fd3ff', 13);
for (const a of m.aiAnchors.filter((a) => a.kind === 'elite')) s += `<circle cx="${X(a.pos.x)}" cy="${Y(a.pos.z)}" r="6" fill="#ff5050" stroke="#000"/>`;
for (const a of m.aiAnchors.filter((a) => a.area === 'storage')) s += `<circle cx="${X(a.pos.x)}" cy="${Y(a.pos.z)}" r="6" fill="#ffa64d" stroke="#000"/>`;
s += `<text x="10" y="${H - 12}" fill="#ccc" font-size="13">Main warehouse, top-down (north up, 1 m = ${S} px). Red dots = elite guards, orange = storage bandits. Yellow = stairs (gaps = broken steps), red bar = exit container (inclined).</text></svg>`;
console.log(s);
