// GAIT (v1.136.0): ONE place that decides how often feet touch the ground. The walk animation (render/gfx/anim.ts)
// and the footstep sounds (audio/AudioDirector.ts) both use it, so every foot contact makes exactly one sound.
// Speeds are in BODY units (world speed ÷ character scale). Timing after Dainis's footstep spec (slow walk ~650 ms,
// walk ~450 ms, run ~300 ms per step), tuned to our speeds: crouch 2.0 m/s, walk 4.2 m/s, sprint 6.8 m/s.
const PTS: [number, number][] = [[0.6, 0.78], [2.0, 0.62], [4.2, 0.38], [6.8, 0.29], [9, 0.26]];

/** Seconds between two foot contacts at this speed (m/s). */
export function stepInterval(speed: number) {
  if (speed <= PTS[0][0]) return PTS[0][1];
  for (let i = 1; i < PTS.length; i++) {
    const [s1, t1] = PTS[i], [s0, t0] = PTS[i - 1];
    if (speed <= s1) return t0 + ((speed - s0) / (s1 - s0)) * (t1 - t0);
  }
  return PTS[PTS.length - 1][1];
}
/** Metres travelled between two foot contacts (body units). */
export const stepLength = (speed: number) => Math.max(0.35, speed * stepInterval(speed));
/** World metres between two footstep sounds for a character of size `scale` moving at `speed` m/s. */
export const footfall = (speed: number, scale = 1) => stepLength(speed / scale) * scale;
