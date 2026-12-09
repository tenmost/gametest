// Lightweight inline SVG item icons (no image files). viewBox 0 0 48 48.
const svg = (body: string) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;

export const ITEM_ICONS: Record<string, string> = {
  // Arrow Thrower (id 'bow'): stock pointing up-right, short prod across the front, revolving arrow drum on top.
  bow: svg(`<path d="M9 41 L35 15" stroke="#8a5a34" stroke-width="6" stroke-linecap="round"/>
    <path d="M24 6 Q36 14 44 26" fill="none" stroke="#b0825a" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M24 6 L29 21 L44 26" fill="none" stroke="#e8e2d0" stroke-width="1.3"/>
    <circle cx="24" cy="24" r="6.5" fill="#6a4226" stroke="#9aa0a6" stroke-width="2"/>
    <circle cx="24" cy="24" r="1.8" fill="#d6b37a"/>
    <path d="M33 17 L41 9" stroke="#d6b37a" stroke-width="1.8"/><path d="M39 7 L43 7 L43 11 Z" fill="#c9ced3"/>
    <path d="M12 37 l-3 7" stroke="#3f2a1a" stroke-width="4" stroke-linecap="round"/>`),
  axe: svg(`<line x1="13" y1="41" x2="31" y2="15" stroke="#a8703a" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M26 8 L40 14 L35 25 L23 19 Z" fill="#b9c2ca" stroke="#6f7880" stroke-width="1.5"/>`),
  arrows: svg([14, 24, 34].map((x) => `<line x1="${x}" y1="12" x2="${x}" y2="42" stroke="#d6b37a" stroke-width="2.6"/>
    <path d="M${x - 3.5} 13 L${x} 5 L${x + 3.5} 13 Z" fill="#c9ced3"/>
    <path d="M${x - 3} 42 L${x} 36 L${x + 3} 42 Z" fill="#f1f1f1"/>`).join('')),
  bandage: svg(`<rect x="7" y="13" width="34" height="22" rx="4" fill="#efe9dc" stroke="#b9b1a0" stroke-width="1.5"/>
    <rect x="21" y="17" width="6" height="14" fill="#d23b3b"/><rect x="17" y="21" width="14" height="6" fill="#d23b3b"/>`),
  water: svg(`<rect x="20" y="4" width="8" height="5" rx="1" fill="#2a6fb0"/>
    <path d="M18 9 h12 l3 7 v24 a3 3 0 0 1 -3 3 h-12 a3 3 0 0 1 -3 -3 v-24 z" fill="#8fc9ee" stroke="#5aa0d0" stroke-width="1.5"/>
    <rect x="15" y="22" width="18" height="9" fill="#e9f5fc" opacity=".8"/>`),
  food: svg(`<rect x="12" y="11" width="24" height="29" rx="3" fill="#b8733a"/>
    <ellipse cx="24" cy="11" rx="12" ry="4" fill="#d9d4cb" stroke="#9c958a"/>
    <rect x="12" y="20" width="24" height="10" fill="#e8a25e"/>`),
  watch: svg(`<rect x="19" y="3" width="10" height="9" rx="2" fill="#8a6d2a"/><rect x="19" y="36" width="10" height="9" rx="2" fill="#8a6d2a"/>
    <circle cx="24" cy="24" r="13" fill="#f2c64b" stroke="#b08a1f" stroke-width="2"/><circle cx="24" cy="24" r="9.5" fill="#fff6dc"/>
    <path d="M24 24 V17 M24 24 L29 27" stroke="#333" stroke-width="2" stroke-linecap="round"/>`),
  ring: svg(`<circle cx="24" cy="28" r="12" fill="none" stroke="#d9e2ec" stroke-width="4.5"/>
    <path d="M19 13 L24 6 L29 13 L24 18 Z" fill="#7fd0ff" stroke="#3a8fc0" stroke-width="1.2"/>`),
  circuit: svg(`<rect x="5" y="11" width="38" height="26" rx="3" fill="#1f8a4c" stroke="#145e33" stroke-width="1.5"/>
    <rect x="18" y="18" width="12" height="12" fill="#222"/><path d="M5 20 H18 M30 24 H43 M24 11 V18 M24 30 V37" stroke="#d8b64b" stroke-width="1.6"/>
    <circle cx="11" cy="31" r="2" fill="#d8b64b"/><circle cx="37" cy="16" r="2" fill="#d8b64b"/>`),
  hardhat: svg(`<path d="M8 32 a16 16 0 0 1 32 0 Z" fill="#f2b705" stroke="#a07800" stroke-width="1.5"/>
    <rect x="5" y="31" width="38" height="5" rx="2" fill="#d99f00"/><rect x="22" y="15" width="4" height="16" fill="#d99f00"/>`),
  vest: svg(`<path d="M15 7 L21 7 L24 12 L27 7 L33 7 L39 14 L37 42 L11 42 L9 14 Z" fill="#5b6b4a" stroke="#3b4730" stroke-width="1.5"/>
    <rect x="15" y="22" width="18" height="3" fill="#8a9a74"/><rect x="15" y="30" width="18" height="3" fill="#8a9a74"/>`),
  // AKR-47 (Dec 2026): diagonal rifle, wooden stock + handguard, dark steel receiver, curved magazine, barrel to the top right.
  akr47: svg(`<path d="M5 41 L14 33 L17 37 L9 44 Z" fill="#a85f2e" stroke="#6a3a1e" stroke-width="1.2"/>
    <path d="M13 34 L27 21" stroke="#4c5056" stroke-width="7" stroke-linecap="round"/>
    <path d="M26 22 L35 13" stroke="#a85f2e" stroke-width="5.5" stroke-linecap="round"/>
    <path d="M34 14 L44 4" stroke="#3a3d42" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M28 19 L38 9" stroke="#6a6e74" stroke-width="1.6"/>
    <path d="M21 29 Q26 36 31 38 L34 34 Q29 32 25 26 Z" fill="#4a4038" stroke="#2a241f" stroke-width="1"/>
    <path d="M16 33 l-2 7" stroke="#6a3a1e" stroke-width="4" stroke-linecap="round"/>`),
  arx4: svg(`<path d="M4 40 L13 31 L17 35 L8 44 Z" fill="#6f7a52" stroke="#3f4630" stroke-width="1.2"/>
    <path d="M12 33 L28 18" stroke="#2f3236" stroke-width="7" stroke-linecap="round"/>
    <path d="M27 19 L36 10" stroke="#6f7a52" stroke-width="6" stroke-linecap="round"/>
    <path d="M35 11 L45 2" stroke="#3a3d42" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M17 24 L26 15 L29 18" stroke="#55595f" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M21 29 L27 36 L30 33 L25 26 Z" fill="#3a3a3e" stroke="#1f1f22" stroke-width="1"/>
    <path d="M15 32 l-2 7" stroke="#3f4630" stroke-width="4" stroke-linecap="round"/>`),
  sr98: svg(`<path d="M3 42 L16 30 L20 33 L7 45 Z" fill="#5a6448" stroke="#363c2a" stroke-width="1.2"/>
    <path d="M15 31 L29 18" stroke="#5a6448" stroke-width="6" stroke-linecap="round"/>
    <path d="M27 20 L46 2" stroke="#3a3d42" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M16 23 L30 10" stroke="#2a2b30" stroke-width="5.5" stroke-linecap="round"/>
    <circle cx="30.5" cy="9.5" r="3.4" fill="#2a2b30"/><circle cx="30.5" cy="9.5" r="1.6" fill="#4a8ad0"/>
    <path d="M22 28 l3 3" stroke="#d0d4d8" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M24 26 L28 30 L30 28 L26 24 Z" fill="#3a3a3e"/>`),
  rounds_hp: svg(`<rect x="8" y="24" width="32" height="18" rx="3" fill="#5b6b4a" stroke="#3b4730" stroke-width="1.5"/>
    <rect x="12" y="29" width="24" height="5" fill="#c9a24a"/>
    <g fill="#c9a24a" stroke="#8a6a20" stroke-width="1"><rect x="13" y="10" width="5" height="15" rx="1.5"/><rect x="21.5" y="7" width="5" height="18" rx="1.5"/><rect x="30" y="11" width="5" height="14" rx="1.5"/></g>
    <g fill="#b8743a"><path d="M13 10 Q15.5 5 18 10 Z"/><path d="M21.5 7 Q24 2 26.5 7 Z"/><path d="M30 11 Q32.5 6 35 11 Z"/></g>`),
  rounds_ap: svg(`<rect x="8" y="24" width="32" height="18" rx="3" fill="#6b3a33" stroke="#3f1f1b" stroke-width="1.5"/>
    <rect x="12" y="29" width="24" height="5" fill="#c9a24a"/>
    <g fill="#c9a24a" stroke="#8a6a20" stroke-width="1"><rect x="13" y="10" width="5" height="15" rx="1.5"/><rect x="21.5" y="7" width="5" height="18" rx="1.5"/><rect x="30" y="11" width="5" height="14" rx="1.5"/></g>
    <g fill="#b8743a"><path d="M13 10 Q15.5 5 18 10 Z"/><path d="M21.5 7 Q24 2 26.5 7 Z"/><path d="M30 11 Q32.5 6 35 11 Z"/></g>`),
  stone_shooter: svg(`<path d="M10 40 L22 24" stroke="#7a5230" stroke-width="5" stroke-linecap="round"/>
    <path d="M22 24 L14 10 M22 24 L36 14" stroke="#9a6a3c" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M14 10 Q26 22 36 14" fill="none" stroke="#d8c7a0" stroke-width="2"/><circle cx="25" cy="18" r="3.5" fill="#8d8d86"/>
    <path d="M9 38 l6 4" stroke="#5a3a20" stroke-width="3"/>`),
  // v1.181.0 Bolas: three banded leather weights on cords from a centre knot
  bolas: svg(`<path d="M24 22 Q19 15 14 10 M24 22 Q33 18 38 13 M24 22 Q25 31 23 39" fill="none" stroke="#d9b77c" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="24" cy="22" r="2.6" fill="#c9a46a"/>
    ${[[13, 9], [39, 12], [23, 40]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5.5" fill="#7b5536" stroke="#4a3020" stroke-width="1.2"/><rect x="${x - 5.5}" y="${y - 1.2}" width="11" height="2.4" fill="#c4462f"/>`).join('')}`),
  // v1.213.0 building materials
  planks: svg(`${[0, 1, 2].map((k) => `<rect x="6" y="${12 + k * 9}" width="36" height="7" rx="1.5" fill="${['#e0a25a', '#d49550', '#c98a4c'][k]}" stroke="#5a3a20" stroke-width="1.3"/><path d="M12 ${15.5 + k * 9} H20 M27 ${15.5 + k * 9} H36" stroke="#9a5f2a" stroke-width="1"/>`).join('')}`),
  metal_sheet: svg(`${[0, 1].map((k) => `<path d="M${6 + k * 4} ${30 - k * 10} L${30 + k * 4} ${24 - k * 10} L${42 - k * 2} ${30 - k * 10} L${18 - k * 2} ${36 - k * 10} Z" fill="${k ? '#9fc7de' : '#7fa9c2'}" stroke="#2f4a5c" stroke-width="1.3"/>`).join('')}<path d="M16 21 L38 15 M14 25 L36 19" stroke="#e8f4fb" stroke-width="1"/>`),
  bricks: svg(`${[[8, 26], [25, 26], [16, 15]].map(([x, y]) => `<rect x="${x}" y="${y}" width="16" height="9" rx="1.5" fill="#d0654a" stroke="#6a2a1a" stroke-width="1.3"/><path d="M${x + 2} ${y + 2} H${x + 13}" stroke="#ec9a7f" stroke-width="1.2"/>`).join('')}`),
  stones: svg(`<ellipse cx="17" cy="30" rx="8" ry="6" fill="#9a9a92"/><ellipse cx="31" cy="27" rx="7" ry="5.5" fill="#7f7f78"/>
    <ellipse cx="24" cy="19" rx="6.5" ry="5" fill="#a9a9a1"/>`),
  wood_helmet: svg(`<path d="M12 9 h24 l3 30 h-30 z" fill="#c08a4e" stroke="#7a5428" stroke-width="1.5"/>
    <path d="M20 9 v30 M28 9 v30" stroke="#8f6232" stroke-width="1.2"/><rect x="15" y="19" width="18" height="4" fill="#2a1d10"/>`),
  leather_helmet: svg(`<path d="M12 10 h24 l3 29 h-30 z" fill="#7a4a2a" stroke="#4a2c18" stroke-width="1.5"/>
    <path d="M12 10 l-1 29 M36 10 l1 29" stroke="#a0683e" stroke-width="1.5" stroke-dasharray="2 2"/><rect x="15" y="19" width="18" height="4" fill="#1d120a"/>`),
  steel_helmet: svg(`<path d="M12 8 h24 l3 31 h-30 z" fill="#a5acb3" stroke="#5f666d" stroke-width="1.5"/>
    <rect x="15" y="19" width="18" height="4" fill="#1b1e21"/><path d="M24 8 v11 M24 23 v16" stroke="#7b838b" stroke-width="1.5"/>
    ${[[15, 12], [33, 12], [14, 34], [34, 34]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.3" fill="#5f666d"/>`).join('')}`),
  wood_armor: svg(`<path d="M12 10 h24 v28 h-24 z" fill="#c08a4e" stroke="#7a5428" stroke-width="1.5"/>
    <path d="M18 10 v28 M24 10 v28 M30 10 v28" stroke="#8f6232" stroke-width="1.3"/><path d="M10 18 h28 M10 30 h28" stroke="#6b4a2a" stroke-width="2"/>`),
  leather_armor: svg(`<path d="M11 9 h26 l2 30 h-30 z" fill="#7a4a2a" stroke="#4a2c18" stroke-width="1.5"/>
    <rect x="16" y="14" width="16" height="9" rx="2" fill="#8d5a34"/><path d="M11 14 l-2 4 M11 22 l-2 4 M37 14 l2 4 M37 22 l2 4" stroke="#c49a6c" stroke-width="1.5"/>`),
  steel_armor: svg(`<path d="M11 9 h26 l1 30 h-28 z" fill="#8e959c" stroke="#5f666d" stroke-width="1.5"/>
    <path d="M11 24 h27" stroke="#6f777e" stroke-width="1.5"/>
    ${[[14, 12], [34, 12], [14, 36], [34, 36], [14, 24], [34, 24]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.4" fill="#555c63"/>`).join('')}`),
  // The Foreman's exclusive set (v1.164.0): dark steel + yellow hazard markings
  factory_hammer: svg(`<line x1="9" y1="42" x2="27" y2="20" stroke="#9a5a32" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M9 42 l4 -5" stroke="#5a3a22" stroke-width="6" stroke-linecap="round"/><circle cx="8" cy="43" r="3" fill="#5f6f80"/>
    <g transform="rotate(40 29 17)"><rect x="15" y="9" width="28" height="16" rx="3" fill="#575c63" stroke="#2c2f33" stroke-width="1.6"/>
    <rect x="13" y="8" width="6" height="18" rx="2" fill="#7d8188" stroke="#2c2f33" stroke-width="1.3"/><rect x="39" y="8" width="6" height="18" rx="2" fill="#7d8188" stroke="#2c2f33" stroke-width="1.3"/>
    <rect x="22" y="10" width="14" height="14" fill="#f2b21c"/><path d="M23 24 l6 -14 M28 24 l6 -14 M33 24 l3 -7" stroke="#26282b" stroke-width="2.2"/>
    <circle cx="16" cy="12" r="1" fill="#2c2f33"/><circle cx="16" cy="22" r="1" fill="#2c2f33"/><circle cx="42" cy="12" r="1" fill="#2c2f33"/><circle cx="42" cy="22" r="1" fill="#2c2f33"/></g>`),
  foreman_helmet: svg(`<path d="M9 32 C9 9, 39 9, 39 32 Z" fill="#575c63" stroke="#2c2f33" stroke-width="1.6"/>
    <path d="M20.5 15.2 C22.5 14.2, 25.5 14.2, 27.5 15.2 L28 32 H20 Z" fill="#f2b21c"/>
    <rect x="4" y="31" width="40" height="6" rx="3" fill="#6d727a" stroke="#2c2f33" stroke-width="1.5"/>
    <path d="M14 34 h5 M29 34 h5" stroke="#4a4e54" stroke-width="1.2"/>
    <circle cx="13.5" cy="26" r="1.8" fill="#2f3237"/><circle cx="34.5" cy="26" r="1.8" fill="#2f3237"/><circle cx="16" cy="18.5" r="1.6" fill="#2f3237"/><circle cx="32" cy="18.5" r="1.6" fill="#2f3237"/>`),
  foreman_armor: svg(`<path d="M13 10 h22 l3 5 v24 a4 4 0 0 1 -4 4 h-20 a4 4 0 0 1 -4 -4 v-24 z" fill="#575c63" stroke="#2c2f33" stroke-width="1.6"/>
    <ellipse cx="9" cy="15" rx="6" ry="5" fill="#62676f" stroke="#2c2f33" stroke-width="1.4"/><ellipse cx="39" cy="15" rx="6" ry="5" fill="#62676f" stroke="#2c2f33" stroke-width="1.4"/>
    <path d="M4 17 a6 5 0 0 1 4 -6.5 M44 17 a6 5 0 0 0 -4 -6.5" stroke="#f2b21c" stroke-width="2.2" fill="none"/>
    <rect x="16" y="23" width="16" height="7" fill="#f2b21c"/><path d="M17 30 l4 -7 M22 30 l4 -7 M27 30 l4 -7" stroke="#26282b" stroke-width="1.8"/>
    <rect x="16" y="13" width="16" height="5" rx="1.5" fill="#6d727a"/>
    <rect x="11" y="16" width="2.4" height="20" fill="#f2b21c"/><rect x="34.6" y="16" width="2.4" height="20" fill="#f2b21c"/>
    <circle cx="16" cy="35" r="1.5" fill="#2f3237"/><circle cx="32" cy="35" r="1.5" fill="#2f3237"/><circle cx="18" cy="20.5" r="1.3" fill="#2f3237"/><circle cx="30" cy="20.5" r="1.3" fill="#2f3237"/>`),
  // The Drainkeeper's set (v1.165.0): weathered dark steel, rust, green markings, olive hood + scarf
  drain_helmet: svg(`<path d="M7 30 C6 18, 12 14, 13 14 L35 14 C36 14, 42 18, 41 30 L41 38 L7 38 Z" fill="#5f6a3a" stroke="#3a4224" stroke-width="1.5"/>
    <path d="M10 30 C10 9, 38 9, 38 30 Z" fill="#4a524c" stroke="#262b27" stroke-width="1.6"/>
    <path d="M27.5 11.8 C29 12.3, 30.5 13.2, 31.5 14.4 L31.5 30 H27.5 Z" fill="#7fae4a"/>
    <rect x="11" y="24" width="26" height="11" rx="3" fill="#5f6862" stroke="#262b27" stroke-width="1.5"/>
    <rect x="14" y="27" width="20" height="2.6" rx="1" fill="#0c0e0c"/><rect x="22.7" y="29.5" width="2.6" height="4.5" fill="#0c0e0c"/>
    <ellipse cx="16" cy="17" rx="3" ry="2" fill="#9a5a32" opacity=".85"/><ellipse cx="33" cy="33" rx="2" ry="1.4" fill="#9a5a32" opacity=".85"/>
    <circle cx="13.5" cy="29.5" r="1.4" fill="#262b27"/><circle cx="34.5" cy="29.5" r="1.4" fill="#262b27"/>`),
  drain_armor: svg(`<path d="M13 10 h22 l3 5 v24 a4 4 0 0 1 -4 4 h-20 a4 4 0 0 1 -4 -4 v-24 z" fill="#4a524c" stroke="#262b27" stroke-width="1.6"/>
    <ellipse cx="9" cy="15" rx="6" ry="5" fill="#57605a" stroke="#262b27" stroke-width="1.4"/><ellipse cx="39" cy="15" rx="6" ry="5" fill="#57605a" stroke="#262b27" stroke-width="1.4"/>
    <path d="M4 17 a6 5 0 0 1 4 -6.5 M44 17 a6 5 0 0 0 -4 -6.5" stroke="#7fae4a" stroke-width="2.2" fill="none"/>
    <path d="M15 9 C20 13, 28 13, 33 9 L33 12 C28 16, 20 16, 15 12 Z" fill="#5f6a3a" stroke="#3a4224" stroke-width="1"/>
    <path d="M29 16 l3 9 l-2 1 z" fill="#5f6a3a"/>
    <rect x="16" y="17" width="16" height="12" rx="3" fill="#5f6862"/>
    <path d="M18 28 L30 18 M18 18 L30 28" stroke="#d6d8d0" stroke-width="2.4" stroke-linecap="round"/><circle cx="18" cy="18" r="2.2" fill="none" stroke="#d6d8d0" stroke-width="1.6"/>
    <rect x="11" y="18" width="2.4" height="18" fill="#7fae4a"/><rect x="34.6" y="18" width="2.4" height="18" fill="#7fae4a"/>
    <ellipse cx="21" cy="35" rx="3" ry="2" fill="#9a5a32" opacity=".85"/><ellipse cx="31" cy="32" rx="2" ry="1.4" fill="#9a5a32" opacity=".8"/>
    <circle cx="16" cy="38" r="1.5" fill="#262b27"/><circle cx="32" cy="38" r="1.5" fill="#262b27"/>`),
  bunker_key: svg(`<circle cx="15" cy="24" r="9" fill="none" stroke="#e0b44a" stroke-width="5"/>
    <path d="M24 24 H43 M35 24 V31 M41 24 V30" stroke="#e0b44a" stroke-width="5" stroke-linecap="square"/>
    <circle cx="15" cy="24" r="3" fill="#7a5a14"/>`),
  factory_note: svg(`<path d="M11 7 h21 l6 6 v28 h-27 z" fill="#f4ead0" stroke="#8a7a52" stroke-width="1.5" transform="rotate(-6 24 24)"/>
    <g transform="rotate(-6 24 24)"><path d="M15 30 v-6 l4 -3 v3 l4 -3 v3 l4 -3 v9 z" fill="#3a3a3a"/><rect x="28" y="17" width="3" height="13" fill="#3a3a3a"/>
    <path d="M15 34 h18 M15 37 h12" stroke="#9a8a66" stroke-width="1.4"/><path d="M32 7 v6 h6" fill="#e2d4b0" stroke="#8a7a52" stroke-width="1.2"/></g>`),
  // v1.175.0 — Abandoned Freezer: the note (old page, freezer-door stamp + snowflake, frozen edges), The Butcher's set, the Ice Pick
  freezer_note: svg(`<path d="M10 9 h22 l6 6 v27 h-28 z" fill="#efe6cf" stroke="#7a8aa0" stroke-width="1.5" transform="rotate(-5 24 24)"/>
    <g transform="rotate(-5 24 24)"><rect x="15" y="17" width="16" height="17" rx="1.5" fill="none" stroke="#2a3a5a" stroke-width="2"/>
    <rect x="18" y="20" width="10" height="11" fill="none" stroke="#2a3a5a" stroke-width="1.2"/>
    <path d="M23 21.5 v8 M19.6 23.5 l6.8 4 M19.6 27.5 l6.8 -4" stroke="#2a6ab0" stroke-width="1.4" stroke-linecap="round"/>
    <path d="M13 38 h12 M13 13 h10" stroke="#a8977a" stroke-width="1.3"/>
    <path d="M10 9 h22 l6 6 v4 l-2 3 -2 -3 -3 4 -2 -4 -3 3 -2 -3 -3 4 -2 -4 -3 3 -2 -3 v-10 z" fill="#d8f2ff" opacity=".85"/>
    <path d="M14 18 l1 5 1 -5 M30 18 l1 4 1 -4" fill="#d8f2ff"/>
    <path d="M32 9 v6 h6" fill="#cfe6f2" stroke="#7a8aa0" stroke-width="1.2"/></g>`),
  frost_helmet: svg(`<path d="M10 30 C10 12, 38 12, 38 30 L38 37 L10 37 Z" fill="#6f7d92" stroke="#3a4250" stroke-width="1.5"/>
    <path d="M10 18 C4 16, 3 8, 6 4 C7 10, 9 12, 13 14 Z M38 18 C44 16, 45 8, 42 4 C41 10, 39 12, 35 14 Z" fill="#efe3c4" stroke="#8a7a5a" stroke-width="1.2"/>
    <rect x="22" y="14" width="4" height="22" fill="#4a5566"/><path d="M14 26 h7 M27 26 h7" stroke="#0b0d12" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M9 37 C12 44, 36 44, 39 37 C35 40, 13 40, 9 37 Z" fill="#b9b2c6" stroke="#7a7290" stroke-width="1"/>
    <path d="M17 39 l1 6 1 -6 M29 39 l1 6 1 -6" fill="#efe3c4"/><path d="M11 31 l1 3 1 -3 M35 31 l1 3 1 -3" fill="#cdeeff"/>
    <path d="M12 22 C16 15, 32 15, 36 22" fill="none" stroke="#cdeeff" stroke-width="1.4"/>`),
  frost_armor: svg(`<path d="M13 12 h22 l3 5 v22 a4 4 0 0 1 -4 4 h-20 a4 4 0 0 1 -4 -4 v-22 z" fill="#6f7d92" stroke="#3a4250" stroke-width="1.6"/>
    <path d="M6 14 C9 6, 39 6, 42 14 C40 19, 34 18, 30 17 C26 20, 22 20, 18 17 C14 18, 8 19, 6 14 Z" fill="#b9b2c6" stroke="#7a7290" stroke-width="1.2"/>
    <path d="M17 18 l1.5 6 1.5 -6 M22.5 19 l1.5 7 1.5 -7 M28 18 l1.5 6 1.5 -6" fill="#efe3c4" stroke="#8a7a5a" stroke-width=".6"/>
    <path d="M15 24 L33 38 M33 24 L15 38" stroke="#4a3020" stroke-width="3"/><circle cx="24" cy="31" r="3" fill="none" stroke="#9aa0a6" stroke-width="1.6"/>
    <rect x="12" y="36" width="24" height="3.5" fill="#4a3020"/><path d="M14 40 l1 3 1 -3 M32 40 l1 3 1 -3" fill="#cdeeff"/>`),
  butcher_cleaver: svg(`<path d="M10 40 L19 31" stroke="#6a4226" stroke-width="5" stroke-linecap="round"/>
    <path d="M17 29 L30 8 L42 15 L30 36 Z" fill="#b0bac4" stroke="#4f5864" stroke-width="1.5"/><path d="M42 15 L30 36" stroke="#eef4fa" stroke-width="2"/>
    <circle cx="25" cy="16" r="2" fill="#1a1d22"/><path d="M18 28 L29 9" stroke="#d8f2ff" stroke-width="1.6"/>`),
  ice_pick: svg(`<path d="M15 44 L31 9" stroke="#3f8fcf" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M15 44 l-2 3" stroke="#b8c2cc" stroke-width="3" stroke-linecap="round"/>
    <path d="M17 39 l4 1 M18.6 35.5 l4 1 M20.2 32 l4 1 M21.8 28.5 l4 1" stroke="#7a4a2a" stroke-width="3"/>
    <path d="M24 8 C30 4, 40 6, 45 14 C39 11, 33 10, 29 12 Z" fill="#b8c2cc" stroke="#4f5864" stroke-width="1.3"/>
    <path d="M30 8 L22 5 L20 9 L28 12 Z" fill="#b8c2cc" stroke="#4f5864" stroke-width="1.3"/>
    <rect x="27.5" y="7" width="6" height="7" rx="1" fill="#4f5864" transform="rotate(24 30 10)"/>
    <path d="M23 6 h8" stroke="#d8f2ff" stroke-width="1.5"/><circle cx="13" cy="43" r="2.5" fill="none" stroke="#4f5864" stroke-width="1.3"/>`),
  sewer_note: svg(`<path d="M10 8 h22 l6 6 v28 h-28 z" fill="#c9d2a8" stroke="#5e6a3a" stroke-width="1.5" transform="rotate(5 24 24)"/>
    <g transform="rotate(5 24 24)"><ellipse cx="17" cy="35" rx="5" ry="3" fill="#7d7a4a" opacity=".55"/><ellipse cx="31" cy="13" rx="3" ry="2" fill="#6b6440" opacity=".5"/>
    <path d="M14 22 H34 M24 14 V32" stroke="#4a5a8a" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="24" cy="22" r="5" fill="#c9d2a8" stroke="#2f3a2a" stroke-width="1.8"/><path d="M21 20 v4 M24 19.5 v5 M27 20 v4" stroke="#2f3a2a" stroke-width="1.3"/>
    <path d="M14 22 l-2 -2 M14 22 l-2 2 M34 22 l2 -2 M34 22 l2 2" stroke="#4a5a8a" stroke-width="1.5"/>
    <path d="M32 8 v6 h6" fill="#b4bc92" stroke="#5e6a3a" stroke-width="1.2"/></g>`),
  backpack_basic: svg(`<rect x="11" y="12" width="26" height="31" rx="7" fill="#6b7a4a" stroke="#4a5533" stroke-width="1.5"/>
    <path d="M18 12 V8 a6 6 0 0 1 12 0 V12" fill="none" stroke="#4a5533" stroke-width="2.5"/>
    <rect x="15" y="27" width="18" height="11" rx="3" fill="#57653b"/>`),
  // v1.220.0 bigger backpacks you find
  backpack_hiking: svg(`<rect x="9" y="9" width="30" height="35" rx="8" fill="#3f8fb5" stroke="#21516a" stroke-width="1.5"/>
    <path d="M17 9 V6 a7 5 0 0 1 14 0 V9" fill="none" stroke="#21516a" stroke-width="2.5"/>
    <rect x="13" y="25" width="22" height="13" rx="3" fill="#2f6f8f"/><path d="M9 20 H39" stroke="#e9dcc2" stroke-width="2"/>`),
  backpack_military: svg(`<rect x="6" y="8" width="36" height="37" rx="7" fill="#5d6b3a" stroke="#38421f" stroke-width="1.5"/>
    <path d="M16 8 V5 a8 5 0 0 1 16 0 V8" fill="none" stroke="#38421f" stroke-width="2.5"/>
    <rect x="9" y="26" width="13" height="14" rx="3" fill="#4b582d"/><rect x="26" y="26" width="13" height="14" rx="3" fill="#4b582d"/><rect x="12" y="13" width="24" height="9" rx="2" fill="#4b582d"/>`),
  // v1.219.0 permanent tools (not items, shown in the camp's tool slots)
  crowbar: svg(`<path d="M12 40 L34 10 Q38 6 40 10 L38 12" fill="none" stroke="#2a1c10" stroke-width="7" stroke-linecap="round"/><path d="M12 40 L34 10 Q38 6 40 10 L38 12" fill="none" stroke="#5aa7c8" stroke-width="4" stroke-linecap="round"/><path d="M10 38 L7 44" stroke="#2a1c10" stroke-width="5" stroke-linecap="round"/>`),
  metal_cutter: svg(`<path d="M10 42 L22 22 M38 42 L26 22" stroke="#2a1c10" stroke-width="7" stroke-linecap="round"/><path d="M10 42 L22 22 M38 42 L26 22" stroke="#d9783a" stroke-width="4" stroke-linecap="round"/><path d="M22 22 L19 6 L25 18 M26 22 L29 6 L23 18" fill="#b9c6d2" stroke="#2a1c10" stroke-width="1.5"/><circle cx="24" cy="21" r="3" fill="#8fa3b5" stroke="#2a1c10" stroke-width="1.5"/>`),
};

/** Reward crate icon: painted wooden crate with a coloured band + star. */
const crateIcon = (band: string, glow = '') => svg(`${glow ? `<circle cx="24" cy="26" r="21" fill="${glow}" opacity=".35"/>` : ''}
  <rect x="7" y="12" width="34" height="29" rx="3" fill="#b07a44" stroke="#5b3a1c" stroke-width="2"/>
  <path d="M7 21 H41 M7 32 H41" stroke="#7d5229" stroke-width="1.6"/>
  <rect x="5" y="8" width="38" height="8" rx="2.5" fill="${band}" stroke="#3a2a14" stroke-width="1.6"/>
  <rect x="20" y="8" width="8" height="33" fill="${band}" stroke="#3a2a14" stroke-width="1.3"/>
  <path d="M24 19 l2.2 4.4 4.8.7-3.5 3.4.8 4.8-4.3-2.3-4.3 2.3.8-4.8-3.5-3.4 4.8-.7z" fill="#fff7d0" stroke="#3a2a14" stroke-width=".9"/>`);
ITEM_ICONS.scrap = svg(`<circle cx="20" cy="22" r="11" fill="#9aa3ab" stroke="#4a5058" stroke-width="2"/><circle cx="20" cy="22" r="4" fill="#4a5058"/>
  ${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => { const a = (i / 8) * Math.PI * 2; return `<rect x="${(20 + Math.cos(a) * 12 - 2.5).toFixed(1)}" y="${(22 + Math.sin(a) * 12 - 2.5).toFixed(1)}" width="5" height="5" fill="#9aa3ab" stroke="#4a5058" stroke-width="1.2"/>`; }).join('')}
  <rect x="27" y="28" width="15" height="8" rx="2" fill="#c98a4b" stroke="#6b4a28" stroke-width="1.5" transform="rotate(-25 34 32)"/><circle cx="36" cy="14" r="4" fill="#d6d0c4" stroke="#6b6458" stroke-width="1.5"/>`);
ITEM_ICONS.crate_common = crateIcon('#8fb3cc');
ITEM_ICONS.crate_rare = crateIcon('#4a90e2', '#4a90e2');
ITEM_ICONS.crate_legendary = crateIcon('#f0a030', '#ffd36b');
ITEM_ICONS.crate_weapon = crateIcon('#d2693a');
ITEM_ICONS.crate_armor = crateIcon('#7aa64e');

/** Storage box icon (v1.193.0): sturdy painted chest with a coloured lid band and the kind of thing it holds. */
const boxIcon = (band: string, sym: string) => svg(`<rect x="6" y="16" width="36" height="26" rx="3" fill="#7d5a36" stroke="#3a2614" stroke-width="2"/>
  <path d="M6 26 H42" stroke="#5b3e22" stroke-width="1.5"/>
  <rect x="4" y="9" width="40" height="10" rx="3" fill="${band}" stroke="#2c2014" stroke-width="1.8"/>
  <rect x="20" y="14" width="8" height="8" rx="1.5" fill="#e8c46a" stroke="#4a3410" stroke-width="1.3"/>
  <circle cx="24" cy="33" r="7.5" fill="#f6ecd4" stroke="#3a2614" stroke-width="1.4"/>${sym}`);
ITEM_ICONS.box_armor = boxIcon('#6d8a4a', '<path d="M19.5 29.5 h9 l1 4 -2.5 4.5 h-6 l-2.5-4.5 z" fill="#6d8a4a" stroke="#2c3a1c" stroke-width="1.1"/>');
ITEM_ICONS.box_weapon = boxIcon('#c06a38', '<path d="M20 38 L28 28.5 M26 27.5 l3.5 1 -1 3.5" stroke="#5b3a1c" stroke-width="2.2" fill="none" stroke-linecap="round"/>');
ITEM_ICONS.box_ammo = boxIcon('#c9a24a', '<path d="M19.5 37.5 L28.5 28.5 M25 28 h3.5 v3.5" stroke="#6b4a1c" stroke-width="2" fill="none" stroke-linecap="round"/><circle cx="21" cy="30" r="1.6" fill="#8d8d86"/>');
ITEM_ICONS.box_med = boxIcon('#d9534f', '<path d="M22 28.5 h4 v3 h3 v4 h-3 v3 h-4 v-3 h-3 v-4 h3 z" fill="#d9534f"/>');
ITEM_ICONS.box_scrap = boxIcon('#8a8f96', '<circle cx="24" cy="33" r="4.2" fill="none" stroke="#5a6068" stroke-width="2.4" stroke-dasharray="2 1.6"/><circle cx="24" cy="33" r="1.5" fill="#5a6068"/>');

export const itemIcon = (def: string) => ITEM_ICONS[def] ?? svg('<rect x="10" y="10" width="28" height="28" rx="4" fill="#777"/>');

/** Full-body placeholder silhouette for the equipment screen. */
export const SILHOUETTE = `<svg viewBox="0 0 100 220" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
  <g fill="#5a6169">
    <ellipse cx="50" cy="22" rx="15" ry="18"/>
    <path d="M42 39 h16 l2 6 h14 l8 8 l10 58 l-9 2 l-12 -48 l-1 52 l4 92 h-15 l-8 -78 l-8 78 h-15 l4 -92 l-1 -52 l-12 48 l-9 -2 l10 -58 l8 -8 h14 z"/>
  </g></svg>`;

// ---- Shared item rendering for inventory, stash, shop, loot (rarity colour, stats, durability, comparison) ----
import { ITEMS, RARITY_COLOR, RARITY_LABEL, type ItemStack, rarityOf, CATEGORY_LABEL, type Inventory } from '../sim/items';
import { durabilityOf } from '../sim/armor';
import { compareStats } from '../sim/itemGen';
import type { EquipSlot } from '../sim/items';

export const rarityColor = (st: ItemStack | string) => RARITY_COLOR[typeof st === 'string' ? ITEMS[st].rarity : rarityOf(st)];
const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/** Inner HTML for a slot holding this stack (icon, qty, durability bar). */
export function stackHtml(st: ItemStack) {
  const d = durabilityOf(st);
  let dur = '';
  if (d) {
    const r = d.cur / d.max, col = r === 0 ? '#ff4d4d' : r < 0.35 ? '#ff9f1a' : r < 0.7 ? '#ffd166' : '#5fd98a';
    dur = r === 0 ? '<span class="dur broken">BROKEN</span>' : `<span class="dur"><i style="width:${Math.round(r * 100)}%;background:${col}"></i></span>`;
  }
  return `<span class="ic">${itemIcon(st.def)}</span>${st.qty > 1 ? `<span class="qty">${st.qty}</span>` : ''}${dur}`;
}

export function typeLabel(st: ItemStack) {
  const d = ITEMS[st.def];
  if (d.weapon) return d.weapon === 'axe' ? 'Melee weapon' : 'Ranged weapon';
  if (d.material) return `${d.material === 'wood' ? 'Wooden' : d.material === 'leather' ? 'Leather' : 'Steel'} ${d.category === 'helmet' ? 'helmet' : 'body armour'}`;
  return CATEGORY_LABEL[d.category];
}

/** The equipped item this one would be compared with. */
export function counterpart(equip: Inventory['equip'], st: ItemStack): ItemStack | null {
  const d = ITEMS[st.def];
  const other = (x: ItemStack | null) => (x && !(st.uid && x.uid === st.uid) && x !== st ? x : null); // never compare an item with itself
  if (d.category === 'helmet') return other(equip.helmet);
  if (d.category === 'armor') return other(equip.armor);
  if (!d.weapon) return null;
  const weapons = (['primary', 'secondary', 'melee'] as EquipSlot[]).map((s) => other(equip[s])).filter(Boolean) as ItemStack[];
  return weapons.find((w) => w.def === st.def) ?? weapons.find((w) => (ITEMS[w.def].weapon === 'axe') === (d.weapon === 'axe')) ?? null;
}

/** Stat block for a selected item: equipped items compare with another equipped item of the same kind (if any). */
export function statBlockFor(st: ItemStack, equip: Inventory['equip'], isEquipped: boolean) {
  const c = counterpart(equip, st);
  return statBlock(st, c ?? (isEquipped ? st : null));
}

/** Full stat block: rarity, type, every rolled stat with green/red difference vs the equipped item, durability. */
export function statBlock(st: ItemStack, compareWith: ItemStack | null) {
  const d = ITEMS[st.def], rc = rarityColor(st);
  const head = `<div class="sb-type"><b style="color:${rc}">${RARITY_LABEL[rarityOf(st)]}</b> · ${typeLabel(st)}</div>`;
  if (!st.stats) return head;
  const cmp = compareWith && compareWith !== st && compareWith.stats ? compareWith : null;
  const rows = compareStats(st, cmp).map((l) => `<div class="sb-row"><span>${l.label}</span><b>${l.value}</b><em class="${l.delta > 0 ? 'up' : l.delta < 0 ? 'down' : ''}">${l.deltaText}</em></div>`).join('');
  const du = durabilityOf(st)!;
  const durRow = `<div class="sb-row"><span>Durability</span><b style="color:${du.cur === 0 ? '#ff4d4d' : 'inherit'}">${du.cur} / ${du.max}${du.cur === 0 ? ' (broken)' : ''}</b><em></em></div>`;
  const vs = cmp ? `<div class="sb-vs">Compared with equipped <span style="color:${rarityColor(cmp)}">${esc(ITEMS[cmp.def].name)}</span></div>` : (d.weapon || d.material) && compareWith === null ? '<div class="sb-vs">Nothing equipped to compare</div>' : '';
  return `${head}${vs}<div class="sb">${rows}${durRow}</div>`;
}

/** Back-compat short detail line (rarity + type). */
export function itemDetail(st: ItemStack) { return statBlock(st, null); }

/** Compact card for an item lying on the ground: name in rarity colour + stats vs equipped. */
export function lootCardHtml(st: ItemStack, equip: Inventory['equip']) {
  return `<div class="lc-name" style="color:${rarityColor(st)}">${esc(ITEMS[st.def].name)}</div>${statBlock(st, counterpart(equip, st))}`;
}
