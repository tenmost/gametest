// Surroundings: everything decorative lies OUTSIDE the playable area, the boundary is solid collision,
// and the geometry stays small (draw calls = materials, triangle budget for phones).
import { buildSurroundings, SMATS } from '../src/render/surroundings/layout';
import { buildRaidMap } from '../src/sim/mapData';
const ok = (c: boolean, m: string) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) process.exitCode = 1; };
const map = buildRaidMap(), HW = map.size.w / 2, HD = map.size.d / 2;
for (const q of [0, 1, 2] as const) {
  const s = buildSurroundings({ hw: HW, hd: HD, quality: q });
  const inside = (x: number, z: number) => Math.abs(x) < HW - 0.02 && Math.abs(z) < HD - 0.02;
  let bad = 0, where = '';
  for (const [m, b] of s.bufs) {
    for (let t = 0; t < b.i.length; t += 3) {
      const P = [0, 1, 2].map((k) => [b.p[b.i[t + k] * 3], b.p[b.i[t + k] * 3 + 1], b.p[b.i[t + k] * 3 + 2]]);
      // vertices + edge midpoints + centroid
      const pts = [...P, ...[[0, 1], [1, 2], [2, 0]].map(([a, c]) => P[a].map((v, i) => (v + P[c][i]) / 2)), P[0].map((v, i) => (v + P[1][i] + P[2][i]) / 3)];
      for (const p of pts) if (inside(p[0], p[2]) && p[1] > -0.5) { bad++; if (!where) where = `${m} ${p.map((v) => v.toFixed(1)).join(',')}`; }
    }
  }
  ok(bad === 0, `Q${q}: no scenery inside the playable area (${bad} points${where ? ', first ' + where : ''})`);
  const used = SMATS.filter((m) => s.bufs.get(m)!.i.length).length;
  ok(used <= 14 && s.stats.triangles < 110000, `Q${q}: ${used} materials (= draw calls, + sky), ${s.stats.triangles} triangles, ${s.stats.vertices} vertices`);
  let nan = 0; for (const b of s.bufs.values()) for (const v of [...b.p, ...b.uv, ...b.c]) if (!Number.isFinite(v)) nan++;
  ok(nan === 0, `Q${q}: all vertex data finite`);
}
// The boundary: invisible collision on the line, tall enough that nothing can be jumped over.
const walls = map.boxes.filter((b) => b.kind === 'hidden' && b.max.y >= 25 && (Math.abs(b.min.x) >= HW - 0.01 || Math.abs(b.max.x) >= HW + 0.5 || Math.abs(b.min.z) >= HD - 0.01 || Math.abs(b.max.z) >= HD + 0.5));
ok(walls.length >= 4, `perimeter = ${walls.length} invisible collision walls ≥ 25 m tall`);
ok(!map.boxes.some((b) => b.kind === 'wall'), 'no visible concrete perimeter wall any more');
ok(Math.max(...map.boxes.filter((b) => b.kind !== 'hidden').map((b) => b.max.y)) < 25, 'nothing inside the map reaches over the boundary walls');
