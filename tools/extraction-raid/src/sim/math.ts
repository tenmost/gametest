export interface V3 { x: number; y: number; z: number }
export const v3 = (x = 0, y = 0, z = 0): V3 => ({ x, y, z });
export const copy = (a: V3): V3 => ({ x: a.x, y: a.y, z: a.z });
export const len = (a: V3) => Math.hypot(a.x, a.y, a.z);
export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Forward vector for yaw/pitch. Yaw 0 looks +Z, positive yaw turns toward +X, positive pitch looks down. */
export function forward(yaw: number, pitch: number): V3 {
  const cp = Math.cos(pitch);
  return { x: Math.sin(yaw) * cp, y: -Math.sin(pitch), z: Math.cos(yaw) * cp };
}

/** Segment p + d*t (t in 0..1) vs AABB. Returns entry t or -1. */
export function segBox(p: V3, d: V3, min: V3, max: V3): number {
  let tmin = 0, tmax = 1;
  for (const k of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[k]) < 1e-9) {
      if (p[k] < min[k] || p[k] > max[k]) return -1;
    } else {
      const inv = 1 / d[k];
      let t1 = (min[k] - p[k]) * inv, t2 = (max[k] - p[k]) * inv;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}
