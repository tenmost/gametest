// ATMOSPHERIC DISTANCE FOG (v1.124.0): one place for the fog settings. Pure (no Babylon at import time), so the
// surroundings builder can bake the SAME fade into the far scenery (mountains, skyline — those materials are not
// fogged, they are pre-mixed with the haze).
// Babylon's built-in fog (per pixel, in the material shader) — no volumetrics, no post effects, no extra passes.
// EXP2 = smooth from the camera outwards: close things stay crisp and colourful, mid-distance loses a little
// contrast, far buildings + mountains melt into the soft blue of the sky's horizon.

/** Haze colour = fog colour = the sky's horizon band = what far scenery fades into (before EXPOSURE). */
export const HAZE: [number, number, number] = [0.86, 0.99, 1.14];

export type FogMode = 'exp2' | 'linear' | 'off';
export interface FogConfig {
  mode: FogMode;
  /** exp2 density (per metre): fog = 1 − e^(−(d·density)²). 0.0036 → 60 m 5 %, 150 m 25 %, 300 m 69 %. */
  density: number;
  /** linear mode only: no fog before `start`, full fog at `end` (metres). */
  start: number; end: number;
  /** Strength 0–1 (scales the fog amount; 0 = no fog). */
  strength: number;
  color: [number, number, number];
  /** Most haze baked into the far scenery, so distant mountains keep a hint of colour. */
  farMax: number;
}
export const FOG: FogConfig = { mode: 'exp2', density: 0.0036, start: 45, end: 520, strength: 1, color: HAZE, farMax: 0.82 };

/** Fog amount 0..1 at distance d (metres) — the same curve the shader uses. */
export function fogAmount(d: number, c: FogConfig = FOG): number {
  if (c.mode === 'off' || c.strength <= 0) return 0;
  const k = Math.min(1, c.strength);
  if (c.mode === 'linear') return Math.min(1, Math.max(0, (d - c.start) / Math.max(1, (c.end - c.start) / Math.max(0.05, k))));
  const x = d * c.density * Math.sqrt(k);
  return 1 - Math.exp(-x * x);
}

/** Read `?fog=off|linear|exp2`, `?fogd=<density>`, `?fogs=<strength>` (tests / tuning). */
export function fogFromUrl(base: FogConfig = FOG): FogConfig {
  const c = { ...base };
  try {
    const q = new URLSearchParams(location.search);
    const m = q.get('fog'); if (m === 'off' || m === 'linear' || m === 'exp2') c.mode = m;
    const d = Number(q.get('fogd')); if (d > 0 && d < 0.1) c.density = d;
    const s = q.get('fogs'); if (s !== null && Number(s) >= 0 && Number(s) <= 1) c.strength = Number(s);
  } catch { /* no location (tests) */ }
  return c;
}

/** Apply to a Babylon scene. Strength < 1 in exp2 = a thinner density (Babylon has no separate strength). */
export function applyFog(scene: any, BB: any, c: FogConfig = FOG) {
  if (c.mode === 'off' || c.strength <= 0) { scene.fogMode = BB.Scene.FOGMODE_NONE; return; }
  scene.fogColor = new BB.Color3(c.color[0], c.color[1], c.color[2]);
  if (c.mode === 'linear') {
    scene.fogMode = BB.Scene.FOGMODE_LINEAR; scene.fogStart = c.start; scene.fogEnd = c.start + (c.end - c.start) / Math.max(0.05, c.strength);
  } else {
    scene.fogMode = BB.Scene.FOGMODE_EXP2; scene.fogDensity = c.density * Math.sqrt(Math.min(1, c.strength));
  }
}
