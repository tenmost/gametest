// Custom touch HUD layout: position, size and opacity per control. Stored in profile.settings.hudLayout
// (so it follows the player's account). Anything not in the layout keeps the default CSS position.
// Positions are the element's CENTRE as a fraction of the screen (0–1), so they survive resolution changes.

export interface HudItem { x: number; y: number; s: number; a: number }
export type HudLayout = Partial<Record<HudId, HudItem>>;
export type HudId = 'joystick' | 'fire' | 'aim' | 'jump' | 'crouch' | 'reload' | 'use' | 'bag' | 'minimap' | 'hotbar';

export const HUD_ITEMS: { id: HudId; label: string; sel: string }[] = [
  { id: 'joystick', label: 'Joystick', sel: '#touch .joy-base' },
  { id: 'fire', label: 'Attack', sel: '#touch [data-b=fire]' },
  { id: 'aim', label: 'Aim', sel: '#touch [data-b=aim]' },
  { id: 'jump', label: 'Jump', sel: '#touch [data-b=jump]' },
  { id: 'crouch', label: 'Crouch', sel: '#touch [data-b=crouch]' },
  { id: 'reload', label: 'Reload', sel: '#touch [data-b=reload]' },
  { id: 'use', label: 'Use / pick up', sel: '#touch [data-b=use]' },
  { id: 'bag', label: 'Inventory', sel: '#bagBtn' },
  { id: 'minimap', label: 'Minimap', sel: '#minimap' },
  { id: 'hotbar', label: 'Hotbar', sel: '.hud-bar' },
];

export const SIZE_MIN = 0.5, SIZE_MAX = 2, ALPHA_MIN = 0.15;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Keep only known controls with sane numbers (layouts also arrive from the cloud). */
export function sanitizeLayout(l: unknown): HudLayout {
  const out: HudLayout = {};
  if (!l || typeof l !== 'object') return out;
  for (const { id } of HUD_ITEMS) {
    const o = (l as any)[id];
    if (!o || typeof o !== 'object') continue;
    const n = (v: unknown, d: number) => (typeof v === 'number' && isFinite(v) ? v : d);
    out[id] = { x: clamp(n(o.x, 0.5), 0, 1), y: clamp(n(o.y, 0.5), 0, 1), s: clamp(n(o.s, 1), SIZE_MIN, SIZE_MAX), a: clamp(n(o.a, 1), ALPHA_MIN, 1) };
  }
  return out;
}

export const elOf = (id: HudId) => document.querySelector(HUD_ITEMS.find((h) => h.id === id)!.sel) as HTMLElement | null;

/** Hooks for controls whose behaviour depends on their position (the joystick's resting place / touch area). */
export interface HudHooks { setJoyHome(x: number | null, y: number | null, s: number): void }

/** Apply a layout to the live HUD (cheap: only inline styles, no re-layout of anything else). */
export function applyHudLayout(layout: HudLayout, hooks: HudHooks) {
  for (const { id } of HUD_ITEMS) {
    const el = elOf(id);
    if (!el) continue;
    const o = layout[id];
    const st = el.style;
    st.removeProperty('--ha');
    if (id === 'joystick') {
      st.width = st.height = '';
      if (o) { st.setProperty('--ha', String(o.a)); st.width = st.height = `calc(var(--jd) * ${o.s})`; }
      hooks.setJoyHome(o ? o.x : null, o ? o.y : null, o ? o.s : 1);
      continue;
    }
    st.position = st.left = st.top = st.right = st.bottom = st.transform = st.width = st.margin = '';
    el.classList.toggle('hl-moved', !!o);
    if (!o) continue;
    st.setProperty('--ha', String(o.a));
    st.position = 'fixed';
    st.left = `${o.x * 100}%`; st.top = `${o.y * 100}%`;
    st.right = st.bottom = 'auto'; st.margin = '0';
    if (id === 'minimap') { st.width = `calc(var(--mmw) * ${o.s})`; st.transform = 'translate(-50%, -50%)'; } // resized for a sharp canvas
    else st.transform = `translate(-50%, -50%) scale(${o.s})`;
  }
}
