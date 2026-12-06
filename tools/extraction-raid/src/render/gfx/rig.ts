// SKINNED CHARACTER RIG: a bone skeleton (19 bones) driven by TransformNodes, and ONE skinned mesh per character
// (body + clothes + armour merged = 1 draw call). Weapons hang on the hand nodes as their own small mesh.
// Sizes in metres for a 1.8 m character (scale 1); the simulation's hitboxes match: head 1.45–1.8, body .85–1.45.
import { Geo, type V3 } from './geo';
import { ownMaterial } from './atlas';
declare const BABYLON: any;

export const BONE = {
  hips: 0, spine: 1, chest: 2, neck: 3, head: 4,
  shL: 5, uaL: 6, faL: 7, handL: 8,
  shR: 9, uaR: 10, faR: 11, handR: 12,
  thL: 13, shinL: 14, footL: 15,
  thR: 16, shinR: 17, footR: 18,
} as const;
export type BoneName = keyof typeof BONE;
const NAMES = Object.keys(BONE) as BoneName[];

export interface Build { width: number; bulk: number; height: number } // body shape multipliers

/** Parent + local rest offset of every bone. The character faces +Z; in Babylon's left-handed space its RIGHT side is +X. */
export function restLayout(b: Build = { width: 1, bulk: 1, height: 1 }) {
  const w = b.width, h = b.height;
  const L: Record<BoneName, { parent: BoneName | null; off: V3 }> = {
    hips: { parent: null, off: [0, 0.95 * h, 0] },
    spine: { parent: 'hips', off: [0, 0.12 * h, 0] },
    chest: { parent: 'spine', off: [0, 0.2 * h, 0] },
    neck: { parent: 'chest', off: [0, 0.22 * h, 0] },
    head: { parent: 'neck', off: [0, 0.08 * h, 0] },
    shL: { parent: 'chest', off: [-0.2 * w, 0.16 * h, 0] },
    uaL: { parent: 'shL', off: [-0.04 * w, 0, 0] },
    faL: { parent: 'uaL', off: [0, -0.28 * h, 0] },
    handL: { parent: 'faL', off: [0, -0.26 * h, 0] },
    shR: { parent: 'chest', off: [0.2 * w, 0.16 * h, 0] },
    uaR: { parent: 'shR', off: [0.04 * w, 0, 0] },
    faR: { parent: 'uaR', off: [0, -0.28 * h, 0] },
    handR: { parent: 'faR', off: [0, -0.26 * h, 0] },
    thL: { parent: 'hips', off: [-0.11 * w, -0.05 * h, 0] },
    shinL: { parent: 'thL', off: [0, -0.43 * h, 0] },
    footL: { parent: 'shinL', off: [0, -0.42 * h, 0] },
    thR: { parent: 'hips', off: [0.11 * w, -0.05 * h, 0] },
    shinR: { parent: 'thR', off: [0, -0.43 * h, 0] },
    footR: { parent: 'shinR', off: [0, -0.42 * h, 0] },
  };
  const world: Record<string, V3> = {};
  for (const n of NAMES) {
    const d = L[n], p = d.parent ? world[d.parent] : [0, 0, 0];
    world[n] = [p[0] + d.off[0], p[1] + d.off[1], p[2] + d.off[2]];
  }
  return { L, world: world as Record<BoneName, V3> };
}

export interface Rig {
  root: any; // TransformNode at the character's feet (position / yaw / scale)
  nodes: Record<BoneName, any>;
  mesh: any; mat: any; skeleton: any;
  /** Things held: separate meshes parented to hand nodes. */
  held: any[];
  rest: ReturnType<typeof restLayout>;
  dispose(): void;
}

/**
 * Build the skeleton + skinned mesh. `paint(g, at)` adds all body / clothing / armour parts into the skinned
 * builder; `at(bone, offset)` gives the model-space rest position for a part attached to that bone.
 */
export function buildRig(scene: any, name: string, build: Build, paint: (g: Geo, at: (b: BoneName, o?: V3) => V3) => void): Rig {
  const BB = BABYLON;
  const rest = restLayout(build);
  const root = new BB.TransformNode(name, scene);
  const nodes = {} as Record<BoneName, any>;
  for (const n of NAMES) {
    const d = rest.L[n];
    const t = new BB.TransformNode(`${name}_${n}`, scene);
    t.parent = d.parent ? nodes[d.parent] : root;
    t.position.set(d.off[0], d.off[1], d.off[2]);
    t.rotation.set(0, 0, 0);
    nodes[n] = t;
  }
  const skeleton = new BB.Skeleton(name + '_sk', name + '_sk', scene);
  const bones: any[] = [];
  for (const n of NAMES) {
    const d = rest.L[n];
    const m = BB.Matrix.Translation(d.off[0], d.off[1], d.off[2]);
    const bone = new BB.Bone(`${name}_${n}_b`, skeleton, d.parent ? bones[BONE[d.parent]] : null, m, m, m);
    bone.linkTransformNode(nodes[n]);
    bones.push(bone);
  }
  const g = new Geo(true);
  const at = (b: BoneName, o: V3 = [0, 0, 0]): V3 => { const w = rest.world[b]; return [w[0] + o[0], w[1] + o[1], w[2] + o[2]]; };
  paint(g, at);
  const mat = ownMaterial(scene, name + '_mat');
  const mesh = g.toMesh(name + '_mesh', scene, mat);
  mesh.parent = root;
  mesh.skeleton = skeleton;
  mesh.numBoneInfluencers = 1;
  // Skinned bounds: grow the box so the mesh isn't culled while limbs swing.
  mesh.getBoundingInfo().reConstruct(new BB.Vector3(-1, -0.2, -1), new BB.Vector3(1, 2.2, 1));
  mesh.alwaysSelectAsActiveMesh = false;
  const held: any[] = [];
  return {
    root, nodes, mesh, mat, skeleton, held, rest,
    dispose() { for (const h of held) h.dispose(); mesh.dispose(); skeleton.dispose(); mat.dispose(); root.dispose(); },
  };
}
