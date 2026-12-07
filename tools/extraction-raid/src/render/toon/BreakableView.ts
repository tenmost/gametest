// Breakable crates + barrels (v1.122.0): weapons and armour are only found inside these. The paint tells the
// player how tough it is: YELLOW = 2 hits, RED = 3 hits (better loot). Every other crate / barrel on the map is
// plain wood, green or blue, so the colours stay unique.
// Each one is its own small mesh (it must shake, tilt and disappear), built with the same cartoon kit as the
// depots, with shared materials. Hits = a shake + a little permanent lean + wood chips; the last hit = the mesh
// goes and painted planks / staves fly apart (pooled instances, no allocations while playing).
import type { Quality } from '../gfx/envTextures';
import type { BreakableState, World } from '../../sim/World';
import { toonTexture } from './toonTex';
import { type V, type Mat, type Buf, SUN, dot, makeKit } from './kit';

declare const BABYLON: any;

/** Paint per tone (vertex colour × the plank texture; > 1 = brighter than the texture). */
export const BREAK_PAINT: Record<'yellow' | 'red', V> = { yellow: [1.55, 1.32, 0.32], red: [1.38, 0.34, 0.26] };
const IRON: V = [0.3, 0.29, 0.32];

function flip(i: number[]) { const o = i.slice(); for (let k = 0; k < o.length; k += 3) { const t = o[k + 1]; o[k + 1] = o[k + 2]; o[k + 2] = t; } return o; }

/** Geometry of one breakable around its own base centre (0, 0, 0). Pure (tests read the faces). */
export function breakableGeo(b: Pick<BreakableState, 'kind' | 'tone'>, q: Quality) {
  const k = makeKit((n) => 0.8 + 0.34 * Math.max(0, dot(n, SUN)) + 0.08 * Math.max(0, n[1]), 4242);
  const P = BREAK_PAINT[b.tone];
  if (b.kind === 'crate') {
    const s = 0.9;
    k.crate({ x: 0, z: 0, s, y: 0 }, 0, [P]);
    // dark iron corner caps: these crates hold gear (plain crates have none)
    const c = 0.16, t = 0.025, h = s / 2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const top of [0, 1]) {
      const x0 = sx < 0 ? -h - t : h - c, x1 = sx < 0 ? -h + c : h + t, z0 = sz < 0 ? -h - t : h - c, z1 = sz < 0 ? -h + c : h + t;
      const y0 = top ? s - c : -0.0, y1 = top ? s + t : c;
      k.bbox('flat', x0, y0, z0, x1, y1, z1, IRON, 0.012, !top);
    }
  } else {
    const H = 1.05, R0 = 0.34, seg = q === 0 ? 8 : 12, rings = 4;
    const rAt = (f: number) => R0 * (0.84 + 0.16 * Math.sin(Math.PI * f));
    for (let r = 0; r < rings; r++) k.band('planks', 0, 0, (r / rings) * H, rAt(r / rings), ((r + 1) / rings) * H, rAt((r + 1) / rings), seg, P);
    for (const f of [0.1, 0.5, 0.9]) k.band('flat', 0, 0, f * H - 0.045, rAt(f) + 0.02, f * H + 0.045, rAt(f) + 0.02, seg, IRON);
    const lid: V[] = []; for (let s = 0; s < seg; s++) { const a = (s / seg) * Math.PI * 2; lid.push([Math.cos(a) * rAt(1), H, Math.sin(a) * rAt(1)]); }
    k.poly('planks', lid, [P[0] * 0.9, P[1] * 0.9, P[2] * 0.9], null, [0, 1, 0]);
  }
  return k;
}

interface Piece { m: any; vx: number; vy: number; vz: number; rx: number; rz: number; t: number; floor: number }
interface View { meshes: any[]; node: any; hits: number; shake: number; tx: number; tz: number; on: boolean }

export class BreakableView {
  private views = new Map<number, View>();
  private mats = new Map<string, any>();
  private pieces: Record<string, Piece[]> = {};
  private pi: Record<string, number> = {};

  constructor(private scene: any, world: World, private q: Quality) {
    const BB = BABYLON;
    for (const b of world.breakables) {
      const node = new BB.TransformNode('brk' + b.id, scene);
      node.position.set(b.pos.x, b.pos.y, b.pos.z);
      node.rotation.y = (b.id * 1.3) % 1.57; // a little turned, every one different
      const meshes: any[] = [];
      for (const [m, buf] of breakableGeo(b, q).bufs) {
        if (!buf.i.length) continue;
        const mesh = this.mesh(`brk${b.id}_${m}`, buf, m);
        mesh.parent = node; meshes.push(mesh);
      }
      this.views.set(b.id, { meshes, node, hits: b.hits, shake: 0, tx: 0, tz: 0, on: true });
      if (b.broken) this.remove(b.id);
    }
    // flying pieces: painted planks (per tone) + plain wood chips; one template each, pooled instances
    const tpl = (key: string, w: number, h: number, d: number, col: V, n: number) => {
      const m = BB.MeshBuilder.CreateBox('brkTpl_' + key, { width: w, height: h, depth: d }, scene);
      const mt = new BB.StandardMaterial('brkPieceM_' + key, scene);
      mt.disableLighting = true; mt.emissiveColor = new BB.Color3(Math.min(1, col[0] * 0.8), Math.min(1, col[1] * 0.8), Math.min(1, col[2] * 0.8));
      mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.freeze();
      m.material = mt; m.isVisible = false; m.isPickable = false;
      this.pieces[key] = []; this.pi[key] = 0;
      for (let i = 0; i < n; i++) {
        const inst = m.createInstance(`brk_${key}_${i}`); inst.isPickable = false; inst.setEnabled(false);
        this.pieces[key].push({ m: inst, vx: 0, vy: 0, vz: 0, rx: 0, rz: 0, t: 0, floor: 0 });
      }
    };
    tpl('yellow', 0.34, 0.05, 0.11, BREAK_PAINT.yellow, 28);
    tpl('red', 0.34, 0.05, 0.11, BREAK_PAINT.red, 28);
    tpl('chip', 0.07, 0.025, 0.035, [0.95, 0.72, 0.45], 30);
  }

  private mesh(name: string, b: Buf, m: Mat) {
    const BB = BABYLON;
    const mesh = new BB.Mesh(name, this.scene), vd = new BB.VertexData();
    vd.positions = b.p; vd.normals = b.n; vd.uvs = b.uv; vd.colors = b.c; vd.indices = flip(b.i);
    vd.applyToMesh(mesh, false);
    let mt = this.mats.get(m);
    if (!mt) {
      mt = new BB.StandardMaterial('brkM_' + m, this.scene);
      mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
      if (m !== 'flat' && m !== 'sign') mt.diffuseTexture = toonTexture(this.scene, m, this.q);
      mt.freeze();
      this.mats.set(m, mt);
    }
    mesh.material = mt; mesh.isPickable = false;
    return mesh;
  }

  private remove(id: number) {
    const v = this.views.get(id);
    if (!v) return;
    for (const m of v.meshes) m.dispose();
    v.node.dispose();
    this.views.delete(id);
  }

  private launch(key: string, x: number, y: number, z: number, speed: number, up: number, life: number) {
    const list = this.pieces[key], p = list[this.pi[key]++ % list.length];
    const a = Math.random() * Math.PI * 2, s = speed * (0.6 + Math.random() * 0.8);
    p.vx = Math.cos(a) * s; p.vz = Math.sin(a) * s; p.vy = up * (0.6 + Math.random() * 0.8);
    p.rx = (Math.random() - 0.5) * 16; p.rz = (Math.random() - 0.5) * 16; p.t = life + Math.random() * 0.4; p.floor = y;
    p.m.position.set(x, y + 0.2 + Math.random() * 0.6, z);
    p.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    p.m.scaling.setAll(0.75 + Math.random() * 0.6);
    p.m.setEnabled(true);
  }

  /** Call every frame. `visible(b)` = room culling (same rule as loot). */
  update(breakables: BreakableState[], dt: number, visible: (b: BreakableState) => boolean) {
    for (const b of breakables) {
      const v = this.views.get(b.id);
      if (!v) continue;
      if (b.hits > v.hits) {
        // a hit: shake, lean a little more each time, wood chips (+ a painted plank on the hit before last)
        v.shake = 0.32; v.hits = b.hits;
        v.tx += (Math.random() < 0.5 ? -1 : 1) * 0.05; v.tz += (Math.random() < 0.5 ? -1 : 1) * 0.05;
        for (let i = 0; i < 7; i++) this.launch('chip', b.pos.x, b.pos.y + 0.2, b.pos.z, 2.2, 3, 0.8);
        if (b.max - b.hits === 1) this.launch(b.tone, b.pos.x, b.pos.y + 0.3, b.pos.z, 1.8, 3, 1.4);
      }
      if (b.broken) {
        for (let i = 0; i < 11; i++) this.launch(b.tone, b.pos.x, b.pos.y, b.pos.z, 3, 4.2, 1.6);
        for (let i = 0; i < 10; i++) this.launch('chip', b.pos.x, b.pos.y + 0.2, b.pos.z, 3.2, 4, 1);
        this.remove(b.id);
        continue;
      }
      const on = visible(b);
      if (on !== v.on) { v.node.setEnabled(on); v.on = on; }
      if (!on) continue;
      v.shake = Math.max(0, v.shake - dt);
      const k = v.shake / 0.32, wob = Math.sin(v.shake * 70) * 0.09 * k;
      v.node.rotation.x = v.tx + wob; v.node.rotation.z = v.tz - wob * 0.7;
      const sq = 1 + 0.07 * k; v.node.scaling.set(sq, 1 / sq, sq);
    }
    for (const key in this.pieces) for (const p of this.pieces[key]) {
      if (p.t <= 0) continue;
      p.t -= dt;
      const m = p.m;
      p.vy -= 12 * dt;
      m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt;
      if (m.position.y < p.floor + 0.03) { m.position.y = p.floor + 0.03; p.vy = -p.vy * 0.3; p.vx *= 0.55; p.vz *= 0.55; p.rx *= 0.5; p.rz *= 0.5; }
      m.rotation.x += p.rx * dt; m.rotation.z += p.rz * dt;
      if (p.t < 0.3) m.scaling.setAll(Math.max(0.01, p.t / 0.3));
      if (p.t <= 0) m.setEnabled(false);
    }
  }
  /** Draw-call / triangle count of what is standing (tests, dev overlay). */
  stats() { let n = 0; for (const v of this.views.values()) n += v.meshes.length; return { meshes: n, standing: this.views.size }; }
}
