// Bolas (v1.181.0): three leather-wrapped stone weights on cords from a centre knot.
// One model for the throw (spins flat while flying) and one "wrap" that sits round a character's shins
// while they are tangled. Both are built once per scene and drawn as instances (cheap).
declare const BABYLON: any;

const cache = new WeakMap<any, { fly: any; wrap: any }>();

function mats(scene: any) {
  const BB = BABYLON;
  const m = (name: string, hex: string, emis = 0.28) => {
    const x = new BB.StandardMaterial(name, scene);
    const c = BB.Color3.FromHexString(hex);
    x.diffuseColor = c; x.emissiveColor = c.scale(emis); x.specularColor = BB.Color3.Black();
    return x;
  };
  return { cord: m('bolasCord', '#d9b77c', 0.35), ball: m('bolasBall', '#7b5536', 0.3), band: m('bolasBand', '#c4462f', 0.35) };
}

/** Rope segment between two points (thin cylinder). */
function cord(scene: any, a: any, b: any, r: number) {
  const BB = BABYLON;
  const d = b.subtract(a), L = d.length();
  const c = BB.MeshBuilder.CreateCylinder('bc', { height: L, diameter: r * 2, tessellation: 5 }, scene);
  c.position = a.add(b).scale(0.5);
  const up = new BB.Vector3(0, 1, 0), dir = d.normalize(), axis = BB.Vector3.Cross(up, dir), ang = Math.acos(Math.max(-1, Math.min(1, BB.Vector3.Dot(up, dir))));
  c.rotationQuaternion = axis.length() < 1e-5 ? BB.Quaternion.Identity() : BB.Quaternion.RotationAxis(axis.normalize(), ang);
  return c;
}

/** Weight = leather ball with a red band (reads as "made", not a pebble). */
function weight(scene: any, p: any, r: number, m: ReturnType<typeof mats>, parts: any[], tint: any[]) {
  const BB = BABYLON;
  const s = BB.MeshBuilder.CreateSphere('bw', { diameter: r * 2, segments: 6 }, scene); s.position = p; parts.push(s); tint.push(m.ball);
  const t = BB.MeshBuilder.CreateTorus('bt', { diameter: r * 2.02, thickness: r * 0.35, tessellation: 10 }, scene); t.position = p; t.rotation.x = Math.PI / 2; parts.push(t); tint.push(m.band);
}

function merge(parts: any[], tint: any[], scene: any, name: string) {
  const BB = BABYLON;
  parts.forEach((p, i) => { p.material = tint[i]; });
  const mesh = BB.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
  mesh.name = name; mesh.isVisible = false; mesh.isPickable = false;
  void scene;
  return mesh;
}

function build(scene: any) {
  const BB = BABYLON, m = mats(scene), V = (x: number, y: number, z: number) => new BB.Vector3(x, y, z);
  // Flying / lying bolas: knot at the origin, three cords in the flat plane, weights 0.3 m out.
  const fp: any[] = [], ft: any[] = [];
  {
    const knot = BB.MeshBuilder.CreateSphere('bk', { diameter: 0.05, segments: 4 }, scene); fp.push(knot); ft.push(m.cord);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2, L = 0.3;
      const mid = V(Math.sin(a + 0.25) * L * 0.5, -0.02, Math.cos(a + 0.25) * L * 0.5), end = V(Math.sin(a) * L, 0, Math.cos(a) * L);
      fp.push(cord(scene, V(0, 0, 0), mid, 0.008)); ft.push(m.cord);
      fp.push(cord(scene, mid, end, 0.008)); ft.push(m.cord);
      weight(scene, end, 0.045, m, fp, ft);
    }
  }
  const fly = merge(fp, ft, scene, 'bolasFly');
  // Wrap round the shins: two loops of cord, a crossing cord, two weights hanging at the sides, one in front.
  const wp: any[] = [], wt: any[] = [];
  for (const [y, r] of [[0.28, 0.17], [0.44, 0.16], [0.6, 0.18]] as const) {
    const t = BB.MeshBuilder.CreateTorus('bl', { diameter: r * 2, thickness: 0.022, tessellation: 16 }, scene);
    t.position.y = y; t.rotation.z = (y - 0.44) * 0.6; wp.push(t); wt.push(m.cord);
  }
  wp.push(cord(scene, V(-0.15, 0.28, 0.06), V(0.15, 0.6, 0.06), 0.011)); wt.push(m.cord);
  wp.push(cord(scene, V(0.15, 0.28, 0.06), V(-0.15, 0.6, 0.06), 0.011)); wt.push(m.cord);
  for (const [x, y, z] of [[-0.19, 0.2, 0.02], [0.2, 0.33, -0.03], [0.05, 0.12, 0.18]] as const) {
    wp.push(cord(scene, V(x * 0.85, y + 0.14, z * 0.7), V(x, y, z), 0.008)); wt.push(m.cord);
    weight(scene, V(x, y, z), 0.05, m, wp, wt);
  }
  const wrap = merge(wp, wt, scene, 'bolasWrap');
  return { fly, wrap };
}

export function bolasTemplates(scene: any) {
  let t = cache.get(scene);
  if (!t) { t = build(scene); cache.set(scene, t); }
  return t;
}

/** A wrap instance for one character (parent it to the character root, scale follows). */
export function bolasWrap(scene: any, name: string) {
  const w = bolasTemplates(scene).wrap.createInstance(name);
  w.isPickable = false;
  return w;
}
