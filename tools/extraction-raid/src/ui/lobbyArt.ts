// LOBBY ART: the sunny forest camp painted behind the lobby, the profile shield and the small menu / loadout
// icons. Plain SVG strings, built once and cached (the lobby re-renders its HTML often).
import type { EquipSlot } from '../sim/items';

/** Seeded random so the camp looks the same every time. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function pine(x: number, y: number, h: number, c1: string, c2: string) {
  const w = h * 0.42;
  let s = `<rect x="${x - h * 0.03}" y="${y - h * 0.18}" width="${h * 0.06}" height="${h * 0.2}" fill="#6b4426"/>`;
  for (let i = 0; i < 3; i++) {
    const t = y - h * 0.15 - i * h * 0.27, ww = w * (1 - i * 0.24);
    s += `<path d="M${x - ww} ${t} L${x} ${t - h * 0.42} L${x + ww} ${t} Q${x} ${t + h * 0.07} ${x - ww} ${t}Z" fill="${i % 2 ? c2 : c1}"/>`;
  }
  return s;
}

function crate(x: number, y: number, s: number, tone = '#d4934c') {
  return `<g transform="translate(${x} ${y})">
    <rect x="0" y="${-s}" width="${s}" height="${s}" rx="${s * 0.06}" fill="${tone}" stroke="#7a4a22" stroke-width="3"/>
    <path d="M${s * 0.08} ${-s * 0.33} H${s * 0.92} M${s * 0.08} ${-s * 0.66} H${s * 0.92}" stroke="#a86a35" stroke-width="2.5"/>
    <path d="M${s * 0.1} ${-s * 0.1} L${s * 0.9} ${-s * 0.9}" stroke="#8a5428" stroke-width="5"/>
    <rect x="${s * 0.04}" y="${-s * 0.96}" width="${s * 0.92}" height="${s * 0.12}" fill="rgba(255,255,255,.18)"/>
  </g>`;
}

let campCache = '';
/** Sunny forest camp: sky, hills, pine forest, tent, watchtower, crates, campfire and string lights. */
export function campScene() {
  if (campCache) return campCache;
  const r = rng(7);
  let far = '', mid = '';
  for (let x = -40; x < 1660; x += 34 + r() * 22) far += pine(x, 560 + r() * 10, 120 + r() * 70, '#4f9a6c', '#5aa978');
  for (let x = -60; x < 1680; x += 60 + r() * 50) {
    mid += pine(x, 620 + r() * 16, 190 + r() * 110, '#2f7a4a', '#3a8c55');
  }
  const clouds = [[220, 140, 1.1], [620, 90, 0.8], [1020, 160, 1.2], [1420, 110, 0.9]].map(([x, y, k]) =>
    `<g transform="translate(${x} ${y}) scale(${k})" fill="#fff" opacity=".92"><ellipse cx="0" cy="0" rx="70" ry="26"/><ellipse cx="-38" cy="6" rx="42" ry="20"/><ellipse cx="40" cy="4" rx="48" ry="22"/><ellipse cx="6" cy="-16" rx="40" ry="26"/></g>`).join('');
  // string lights from the tent to the watchtower
  let bulbs = '';
  for (let i = 1; i < 16; i++) {
    const t = i / 16, x = 360 + (1250 - 360) * t, y = 470 + (430 - 470) * t + Math.sin(t * Math.PI) * 60;
    bulbs += `<circle cx="${x}" cy="${y + 7}" r="9" fill="#ffd56b" opacity=".35"/><circle cx="${x}" cy="${y + 7}" r="4.5" fill="${['#ffe07a', '#ff9e5e', '#9ee6ff'][i % 3]}"/>`;
  }
  const tower = `<g transform="translate(1290 0)" stroke="#5e3a1d" stroke-width="3">
    <path d="M-62 690 L-40 400 M62 690 L40 400 M-52 560 L52 470 M52 560 L-52 470 M-56 640 L56 580 M56 640 L-56 580" stroke="#8a5a2e" stroke-width="10" fill="none"/>
    <rect x="-72" y="380" width="144" height="26" rx="4" fill="#b37a40"/>
    <path d="M-66 380 V330 H66 V380" fill="none" stroke="#9a6434" stroke-width="7"/>
    <path d="M-66 352 H66" stroke="#9a6434" stroke-width="5"/>
    <path d="M-94 336 L0 262 L94 336 Z" fill="#e0603a"/><path d="M-94 336 L0 262 L0 336Z" fill="#f07a4c" stroke="none"/>
    <rect x="-6" y="250" width="12" height="18" fill="#7b4a26"/>
  </g>`;
  const tent = `<g transform="translate(300 0)">
    <path d="M-170 660 L0 470 L170 660 Z" fill="#ff8a3c" stroke="#a8461a" stroke-width="4"/>
    <path d="M0 470 L170 660 L60 660 Z" fill="#e8692a"/>
    <path d="M-48 660 L0 560 L48 660 Z" fill="#2c4a6e"/><path d="M0 560 L-20 660 H-48Z" fill="#ffd58a"/>
    <path d="M0 470 V440" stroke="#7b4a26" stroke-width="7"/><path d="M0 442 L30 452 L0 462Z" fill="#3fb8ff"/>
    <path d="M-170 660 L-210 680 M170 660 L210 680" stroke="#7b4a26" stroke-width="3"/>
  </g>`;
  const fire = `<g transform="translate(560 720)">
    <ellipse cx="0" cy="4" rx="120" ry="34" fill="#ffcc66" opacity=".35"/>
    ${Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return `<ellipse cx="${Math.cos(a) * 46}" cy="${Math.sin(a) * 14 + 4}" rx="15" ry="10" fill="#9aa3ad" stroke="#5e6670" stroke-width="2"/>`; }).join('')}
    <path d="M-40 6 L36 -12 M-34 -12 L40 8" stroke="#6b3e1f" stroke-width="13" stroke-linecap="round"/>
    <path d="M-26 -4 C-34 -40 -8 -50 -6 -92 C10 -60 30 -52 24 -4 Z" fill="#ff6a2a"/>
    <path d="M-16 -4 C-20 -30 0 -38 2 -66 C12 -44 22 -32 14 -4 Z" fill="#ffb52e"/>
    <path d="M-7 -4 C-8 -20 2 -24 4 -40 C10 -28 12 -18 8 -4 Z" fill="#fff2a6"/>
    <circle cx="14" cy="-112" r="3" fill="#ffb52e"/><circle cx="-18" cy="-128" r="2.4" fill="#ff8a3c"/><circle cx="6" cy="-146" r="2" fill="#ffd56b"/>
  </g>`;
  const lantern = (x: number, y: number) => `<g transform="translate(${x} ${y})">
    <path d="M0 0 V-120 H26" stroke="#6b4426" stroke-width="7" fill="none"/>
    <circle cx="26" cy="-92" r="30" fill="#ffd56b" opacity=".3"/>
    <rect x="15" y="-110" width="22" height="30" rx="5" fill="#ffd56b" stroke="#6b4426" stroke-width="3"/>
  </g>`;
  const bigTree = (x: number, flip: number) => `<g transform="translate(${x} 0) scale(${flip} 1)">
    <path d="M-30 900 C-26 700 -20 560 -36 420 L30 420 C18 560 26 700 34 900 Z" fill="#7a4a26"/>
    <path d="M-12 860 C-8 700 -4 560 -16 440" stroke="#5e3519" stroke-width="5" fill="none"/>
    <path d="M0 520 C60 470 110 460 150 470" stroke="#7a4a26" stroke-width="18" fill="none" stroke-linecap="round"/>
    <circle cx="-40" cy="330" r="130" fill="#2f7a3e"/><circle cx="90" cy="260" r="120" fill="#3c8d48"/><circle cx="170" cy="420" r="90" fill="#2f7a3e"/>
    <circle cx="20" cy="200" r="100" fill="#4ea155"/><circle cx="-80" cy="180" r="80" fill="#3c8d48"/>
    <circle cx="60" cy="230" r="40" fill="#6cbf5f" opacity=".7"/><circle cx="-30" cy="300" r="30" fill="#6cbf5f" opacity=".6"/>
  </g>`;
  const grass = Array.from({ length: 70 }, () => { const x = r() * 1600, y = 690 + r() * 210; const h = 10 + r() * 16; return `<path d="M${x} ${y} l-5 -${h} M${x} ${y} l1 -${h * 1.2} M${x} ${y} l6 -${h * 0.9}" stroke="${r() < 0.5 ? '#4f9e3c' : '#5fb348'}" stroke-width="3" stroke-linecap="round"/>`; }).join('');
  const flowers = Array.from({ length: 26 }, () => { const x = r() * 1600, y = 720 + r() * 170; if (x > 420 && x < 1180 && y < 800) return ''; return `<circle cx="${x}" cy="${y}" r="5" fill="${['#ffd23f', '#ff7aa8', '#ffffff'][Math.floor(r() * 3)]}"/>`; }).join('');
  campCache = `<svg class="lb-camp" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs>
      <linearGradient id="lbSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb4ff"/><stop offset=".55" stop-color="#a9dcff"/><stop offset=".8" stop-color="#ffe9b8"/></linearGradient>
      <radialGradient id="lbSun" cx=".72" cy=".2" r=".35"><stop offset="0" stop-color="#fff6c8" stop-opacity=".95"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient>
      <linearGradient id="lbGround" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fd16a"/><stop offset="1" stop-color="#5fae46"/></linearGradient>
      <radialGradient id="lbClear" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#f0d39a"/><stop offset=".75" stop-color="#e2be7c"/><stop offset="1" stop-color="#e2be7c" stop-opacity="0"/></radialGradient>
      <radialGradient id="lbVig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#0b2a4a" stop-opacity="0"/><stop offset="1" stop-color="#0b2a4a" stop-opacity=".45"/></radialGradient>
    </defs>
    <rect width="1600" height="900" fill="url(#lbSky)"/>
    <rect width="1600" height="900" fill="url(#lbSun)"/>
    <circle cx="1150" cy="170" r="54" fill="#fff3b0"/>
    ${clouds}
    <path d="M0 520 L180 400 L330 470 L520 360 L700 450 L880 340 L1080 440 L1260 360 L1440 450 L1600 390 V600 H0Z" fill="#9cc9e0"/>
    <path d="M0 560 L240 470 L420 530 L640 450 L860 520 L1100 460 L1320 520 L1600 470 V620 H0Z" fill="#7fb9b0"/>
    ${far}
    <rect y="600" width="1600" height="300" fill="url(#lbGround)"/>
    ${mid}
    <rect y="640" width="1600" height="260" fill="url(#lbGround)"/>
    <ellipse cx="800" cy="790" rx="640" ry="150" fill="url(#lbClear)"/>
    <path d="M360 470 Q805 560 1250 430" stroke="#4a3220" stroke-width="2" fill="none"/>
    ${tower}${tent}${bulbs}
    ${lantern(470, 690)}${lantern(1130, 700)}
    ${crate(90, 790, 110)}${crate(200, 790, 84, '#e0a35a')}${crate(120, 690, 78, '#c9853f')}
    ${crate(1380, 780, 96, '#e0a35a')}${crate(1470, 780, 70)}
    <g transform="translate(1180 760)"><ellipse cx="0" cy="10" rx="40" ry="10" fill="rgba(0,0,0,.18)"/><rect x="-28" y="-60" width="56" height="70" rx="10" fill="#3f8fd6" stroke="#1d4f8a" stroke-width="4"/><path d="M-28 -36 H28 M-28 -12 H28" stroke="#1d4f8a" stroke-width="4"/></g>
    ${fire}
    ${grass}${flowers}
    ${bigTree(-30, 1)}${bigTree(1630, -1)}
    <rect width="1600" height="900" fill="url(#lbVig)"/>
  </svg>`;
  return campCache;
}

/** Gold shield emblem for the profile card. */
export const SHIELD = `<svg viewBox="0 0 64 72" aria-hidden="true">
  <path d="M32 3 L59 13 V35 C59 52 47 63 32 69 C17 63 5 52 5 35 V13 Z" fill="#ffc23a" stroke="#8a4b0c" stroke-width="3"/>
  <path d="M32 10 L52 17 V35 C52 48 43 56 32 61 C21 56 12 48 12 35 V17 Z" fill="#2e6fd0"/>
  <path d="M22 46 L42 22 M42 46 L22 22" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
  <path d="M19 19 L25 25 M45 19 L39 25" stroke="#ffd56b" stroke-width="4" stroke-linecap="round"/>
  <path d="M8 16 L32 7 L56 16" stroke="rgba(255,255,255,.55)" stroke-width="2" fill="none"/>
</svg>`;

const I = (p: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
/** Menu icons. */
export const NAV_ICON = {
  play: I('<path d="M7 4 L20 12 L7 20 Z" fill="currentColor"/>'),
  stash: I('<rect x="3" y="6" width="18" height="14" rx="2" fill="currentColor"/><path d="M3 11 H21 M10 11 V14 H14 V11" stroke="#1a3d6e" stroke-width="1.8" fill="none"/><rect x="5" y="3" width="14" height="4" rx="1" fill="currentColor" opacity=".7"/>'),
  stats: I('<rect x="4" y="12" width="4" height="8" rx="1" fill="currentColor"/><rect x="10" y="7" width="4" height="13" rx="1" fill="currentColor"/><rect x="16" y="3" width="4" height="17" rx="1" fill="currentColor"/>'),
  settings: I('<path d="M12 2 l2 3 3.4-.6.6 3.4 3 2-1.6 3 1.6 3-3 2-.6 3.4-3.4-.6-2 3-2-3-3.4.6-.6-3.4-3-2 1.6-3-1.6-3 3-2 .6-3.4 3.4.6z" fill="currentColor"/><circle cx="12" cy="12" r="3.6" fill="#1a3d6e"/>'),
  account: I('<circle cx="12" cy="8" r="4.5" fill="currentColor"/><path d="M3.5 21 C4.5 15 19.5 15 20.5 21 Z" fill="currentColor"/>'),
};

/** Grey outline icons for empty loadout slots. */
export const SLOT_ICON: Record<EquipSlot, string> = {
  helmet: I('<path d="M4 16 V11 A8 7 0 0 1 20 11 V16 Z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M7 13 H17" stroke="currentColor" stroke-width="2"/>'),
  armor: I('<path d="M7 4 L10 6 H14 L17 4 L21 8 L18 11 V20 H6 V11 L3 8 Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'),
  backpack: I('<rect x="5" y="7" width="14" height="14" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 7 V5 A3 3 0 0 1 15 5 V7 M8 14 H16" stroke="currentColor" stroke-width="2" fill="none"/>'),
  primary: I('<path d="M4 18 L18 4 M14 4 H18 V8 M6 12 C10 12 12 14 12 18" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  secondary: I('<path d="M4 15 H17 L20 12 V10 H6 Z M8 15 V19 H11 V15" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/>'),
  melee: I('<path d="M6 20 L16 6 M13 4 C17 3 20 5 20 9 L16 9 Z" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round" stroke-linecap="round"/>'),
};
