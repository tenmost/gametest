// LOBBY ART: the profile shield and the small menu / loadout icons (plain SVG strings). The background is the
// painted forest-camp picture extraction-raid/lobby-bg.jpg (v1.135.0).
import type { EquipSlot } from '../sim/items';

/** Gold shield emblem for the profile card. */
export const SHIELD = `<svg viewBox="0 0 64 72" aria-hidden="true">
  <path d="M32 3 L59 13 V35 C59 52 47 63 32 69 C17 63 5 52 5 35 V13 Z" fill="#ffc23a" stroke="#8a4b0c" stroke-width="3"/>
  <path d="M32 10 L52 17 V35 C52 48 43 56 32 61 C21 56 12 48 12 35 V17 Z" fill="#b8382b"/>
  <path d="M22 46 L42 22 M42 46 L22 22" stroke="#fff" stroke-width="5" stroke-linecap="round"/>
  <path d="M19 19 L25 25 M45 19 L39 25" stroke="#ffd56b" stroke-width="4" stroke-linecap="round"/>
  <path d="M8 16 L32 7 L56 16" stroke="rgba(255,255,255,.55)" stroke-width="2" fill="none"/>
</svg>`;

const I = (p: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${p}</svg>`;
/** Menu icons. */
export const NAV_ICON = {
  play: I('<path d="M12 3 L22 20 H2 Z" fill="currentColor"/><path d="M12 9 L16 20 H8 Z" fill="rgba(0,0,0,.45)"/><path d="M12 3 L12 1" stroke="currentColor" stroke-width="2"/>'), // camp tent (v1.170.2)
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
