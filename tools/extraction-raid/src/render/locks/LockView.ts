// v1.219.0 LOCKED PLACES: the barriers in front of the three places you break into (sim/locks.ts).
//   planks = petrol station shop door: boards + a scrap patch nailed over the doorway (Scrap Kings).
//   gate   = Warehouse 1: two plank gate leaves in a steel frame, chained + padlocked where they meet.
//   metal  = garage yard: welded steel gates (frame, corrugated panels, weld beads, a cut-here plate).
// Toon kit, one small mesh set per barrier; hidden for good once that place is open (World.isOpen).
// Colours: no red / yellow (those mean breakable crates).
import { makeKit, SUN, dot, type V } from '../toon/kit';
import { toonMeshes } from '../toon/DepotView';
import type { Quality } from '../gfx/envTextures';
import type { Lock } from '../../sim/locks';

const WOOD: V = [1.12, 0.92, 0.72], WOOD_D: V = [0.78, 0.56, 0.36], STEEL: V = [0.66, 0.72, 0.8], STEEL_D: V = [0.44, 0.48, 0.55];
const SCRAP: V = [0.55, 0.85, 0.95], BRASS: V = [1.3, 1.05, 0.45], CHAIN: V = [0.55, 0.58, 0.64], PANEL: V = [0.48, 0.78, 0.82], WELD: V = [1.15, 1.12, 1.05];

export function buildLockGeo(l: Lock, q: Quality) {
  void q;
  const K = makeKit((n) => 0.72 + 0.42 * Math.max(0, dot(n, SUN)) + 0.1 * Math.max(0, n[1]), 4411 + l.id * 17);
  const { bbox, beam } = K;
  // local: u along the barrier (a..b), v across it (-t/2..t/2, NEGATIVE v = outside), y up → world
  const sv0 = -l.out;
  const W = (u: number, y: number, v: number): V => (l.axis === 'x' ? [u, y, l.at + v * sv0] : [l.at + v * sv0, y, u]);
  const B = (m: any, u0: number, y0: number, v0: number, u1: number, y1: number, v1: number, col: V, bev = 0.015) => {
    const a = W(u0, y0, v0), b = W(u1, y1, v1);
    bbox(m, Math.min(a[0], b[0]), y0, Math.min(a[2], b[2]), Math.max(a[0], b[0]), y1, Math.max(a[2], b[2]), col, bev, false);
  };
  const side: V = l.axis === 'x' ? [0, 0, sv0] : [sv0, 0, 0];
  const a = l.a, b = l.b, L = b - a, h = l.h, t = l.t, m = (a + b) / 2;

  if (l.look === 'planks') {
    // two rough posts at the door jambs, boards across at odd heights, two crossed planks, a scrap patch, nails
    for (const u of [a + 0.02, b - 0.16]) B('wood', u, 0, -0.02, u + 0.14, h, 0.12, WOOD_D);
    const ys = [0.25, 0.62, 1.0, 1.42, 1.78, 2.12];
    ys.forEach((y, i) => B('planks', a - 0.12 + (i % 2) * 0.08, y, -0.07 - (i % 3) * 0.012, b + 0.1 - (i % 2) * 0.1, y + 0.24 - (i % 2) * 0.03, -0.03 - (i % 3) * 0.012, WOOD, 0.012));
    const sv: V = side;
    beam('planks', W(a + 0.1, 0.35, -0.13), W(b - 0.1, 1.95, -0.13), 0.04, 0.22, WOOD, sv);
    beam('planks', W(a + 0.1, 1.95, -0.18), W(b - 0.1, 0.35, -0.18), 0.04, 0.22, WOOD_D, sv);
    B('flat', m - 0.45, 0.85, -0.235, m + 0.35, 1.55, -0.215, SCRAP, 0.01);             // scrap sheet patch
    for (const [u, y] of [[m - 0.4, 0.9], [m + 0.3, 0.9], [m - 0.4, 1.5], [m + 0.3, 1.5]]) B('flat', u - 0.02, y - 0.02, -0.25, u + 0.02, y + 0.02, -0.235, STEEL_D, 0.004);
    ys.forEach((y, i) => { const f = -0.07 - (i % 3) * 0.012; for (const u of [a + 0.05, b - 0.12]) B('flat', u, y + 0.1, f - 0.01, u + 0.035, y + 0.135, f + 0.006, STEEL_D, 0.004); }); // nail heads
  } else if (l.look === 'gate') {
    // steel frame, two plank leaves with Z braces, a chain wrapped through both, padlock
    B('flat', a - 0.02, 0, -t / 2, a + 0.12, h, t / 2, STEEL_D, 0.02); B('flat', b - 0.12, 0, -t / 2, b + 0.02, h, t / 2, STEEL_D, 0.02);
    for (const [u0, u1] of [[a + 0.12, m - 0.02], [m + 0.02, b - 0.12]]) {
      B('flat', u0, 0.1, -0.08, u1, 0.2, 0.08, STEEL, 0.012); B('flat', u0, h - 0.2, -0.08, u1, h - 0.1, 0.08, STEEL, 0.012);
      B('flat', u0, 0.2, -0.08, u0 + 0.08, h - 0.2, 0.08, STEEL, 0.012); B('flat', u1 - 0.08, 0.2, -0.08, u1, h - 0.2, 0.08, STEEL, 0.012);
      const n = Math.max(3, Math.round((u1 - u0) / 0.28));
      for (let k = 0; k < n; k++) { const s0 = u0 + 0.08 + k * ((u1 - u0 - 0.16) / n); B('planks', s0 + 0.01, 0.2, -0.05, s0 + (u1 - u0 - 0.16) / n - 0.01, h - 0.2, 0.05, k % 2 ? WOOD : [1.05, 0.86, 0.66], 0.01); }
      for (const [y0, y1] of [[0.55, 0.75], [h - 0.75, h - 0.55]]) B('wood', u0 + 0.08, y0, -0.1, u1 - 0.08, y1, -0.05, WOOD_D, 0.012);
      beam('wood', W(u0 + 0.12, 0.75, -0.115), W(u1 - 0.12, h - 0.75, -0.115), 0.04, 0.16, WOOD_D, side);
    }
    // chain loops round both inner stiles (alternate links flat / upright) + a padlock
    for (let k = 0; k < 9; k++) {
      const u = m - 0.36 + k * 0.09, y = 1.18 + Math.sin(k * 0.8) * 0.05;
      if (k % 2) B('flat', u - 0.05, y - 0.015, -0.12, u + 0.05, y + 0.015, -0.095, CHAIN, 0.006);
      else B('flat', u - 0.05, y - 0.03, -0.125, u + 0.05, y + 0.03, -0.11, CHAIN, 0.006);
    }
    for (let k = 0; k < 9; k++) { const u = m - 0.36 + k * 0.09; B('flat', u - 0.04, 1.2, 0.095, u + 0.04, 1.23, 0.12, CHAIN, 0.006); }
    B('flat', m - 0.09, 0.92, -0.17, m + 0.09, 1.12, -0.13, [0.78, 0.82, 0.9], 0.02);                    // padlock body
    B('flat', m - 0.06, 1.12, -0.155, m - 0.035, 1.22, -0.145, STEEL, 0.005); B('flat', m + 0.035, 1.12, -0.155, m + 0.06, 1.22, -0.145, STEEL, 0.005);
    B('flat', m - 0.06, 1.22, -0.155, m + 0.06, 1.245, -0.145, STEEL, 0.005);                // shackle
  } else {
    // welded steel gate: heavy frame, corrugated panels, diagonal brace, weld beads down the joint, cut-here plate
    B('flat', a - 0.02, 0, -t / 2, a + 0.16, h + 0.08, t / 2, STEEL_D, 0.025); B('flat', b - 0.16, 0, -t / 2, b + 0.02, h + 0.08, t / 2, STEEL_D, 0.025);
    B('flat', a + 0.16, h - 0.16, -0.1, b - 0.16, h, 0.1, STEEL, 0.02); B('flat', a + 0.16, 0.05, -0.1, b - 0.16, 0.2, 0.1, STEEL, 0.02);
    B('flat', m - 0.06, 0.2, -0.1, m + 0.06, h - 0.16, 0.1, STEEL, 0.015);
    const ribs = Math.max(6, Math.round((L - 0.44) / 0.16));
    for (const [u0, u1] of [[a + 0.16, m - 0.06], [m + 0.06, b - 0.16]]) {
      B('flat', u0, 0.2, -0.04, u1, h - 0.16, 0.04, PANEL, 0.008);
      const n = Math.max(3, Math.round(ribs / 2));
      for (let k = 0; k < n; k++) { const u = u0 + 0.06 + k * ((u1 - u0 - 0.12) / Math.max(1, n - 1)); B('flat', u - 0.025, 0.24, -0.065, u + 0.025, h - 0.2, -0.04, [PANEL[0] * 0.85, PANEL[1] * 0.85, PANEL[2] * 0.85], 0.006); B('flat', u - 0.025, 0.24, 0.04, u + 0.025, h - 0.2, 0.065, [PANEL[0] * 0.85, PANEL[1] * 0.85, PANEL[2] * 0.85], 0.006); }
    }
    beam('flat', W(a + 0.24, 0.28, -0.085), W(m - 0.12, h - 0.26, -0.085), 0.03, 0.12, STEEL_D, side);
    beam('flat', W(m + 0.12, h - 0.26, -0.085), W(b - 0.24, 0.28, -0.085), 0.03, 0.12, STEEL_D, side);
    for (let k = 0; k < 12; k++) { const y = 0.35 + k * ((h - 0.7) / 11); for (const v of [-0.115, 0.1]) B('flat', m - 0.045 + (k % 2) * 0.012, y, v, m + 0.035 + (k % 2) * 0.012, y + 0.07, v + 0.015, WELD, 0.008); }
    B('flat', m - 0.3, h * 0.55, -0.135, m + 0.3, h * 0.55 + 0.3, -0.115, [0.95, 0.98, 1.05], 0.01);   // white plate
    for (let k = 0; k < 5; k++) B('flat', m - 0.24 + k * 0.1, h * 0.55 + 0.13, -0.142, m - 0.19 + k * 0.1, h * 0.55 + 0.17, -0.135, STEEL_D, 0.004); // dashed cut line
  }
  return { bufs: K.bufs, faces: K.faces };
}

export class LockView {
  private sets: { l: Lock; meshes: any[]; on: boolean }[] = [];
  constructor(scene: any, locks: Lock[], q: Quality) {
    for (const l of locks) {
      const g = buildLockGeo(l, q);
      this.sets.push({ l, meshes: toonMeshes(scene, g.bufs, q, undefined, `lock${l.id}_`), on: true });
    }
  }
  get meshes() { return this.sets.flatMap((s) => s.meshes); }
  /** Hide a barrier for good once its place is open. */
  update(isOpen: (l: Lock) => boolean) {
    for (const s of this.sets) {
      if (!s.on || !isOpen(s.l)) continue;
      s.on = false;
      for (const m of s.meshes) m.setEnabled(false);
    }
  }
  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.sets = []; }
}
