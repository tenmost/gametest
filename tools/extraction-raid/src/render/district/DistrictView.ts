// Babylon side of the outdoor district: one static mesh per material (unlit, baked vertex light), built once per
// raid from render/district/layout.ts. ~7 draw calls for the whole outdoor area; nothing updates per frame.
import { type Quality, envTexture, type EnvTex } from '../gfx/envTextures';
import { RecordBoardView } from './RecordBoard';
import type { MapData } from '../../sim/mapData';
import { type DMat, buildDistrictGeo } from './layout';
import { vehicleAtlasTexture } from '../vehicles/atlas';
import { chainTexture, crashLabelTexture, crashTapeTexture } from '../crash/atlas';

declare const BABYLON: any;

const TEX: Partial<Record<DMat, EnvTex>> = { ground: 'ground_out', asphalt: 'asphalt', paint: 'asphalt', paving: 'paving', concrete: 'concrete_wall', vehicle: 'vehicle', metal: 'industrial_metal', wood: 'crate_wood',
  corr: 'corrugated', roof: 'roof_corr', gfloor: 'garage_floor', container: 'container_red' };

/** layout writes counter-clockwise triangles (right-handed); Babylon's front face is the other order. */
function flip(i: number[]) { const o = i.slice(); for (let k = 0; k < o.length; k += 3) { const t = o[k + 1]; o[k + 1] = o[k + 2]; o[k + 2] = t; } return o; }

export class DistrictView {
  meshes: any[] = [];
  stats = { triangles: 0, drawCalls: 0 };

  constructor(scene: any, map: MapData, q: Quality) {
    const BB = BABYLON, w = map.zones.warehouse;
    // ground hole = the warehouse's outer walls (its own floor covers the inside)
    const geo = buildDistrictGeo(map.district, map.size, [w.min.x - 0.2, w.min.z - 0.2, w.max.x + 0.2, w.max.z + 0.2], q, map.crash, map.garage, map.military, map.vegetation?.mounds ?? [], map.heli ?? null);
    for (const [m, b] of geo.bufs) {
      if (!b.i.length) continue;
      const mesh = new BB.Mesh('dst_' + m, scene), vd = new BB.VertexData();
      vd.positions = b.p; vd.normals = b.n; vd.uvs = b.uv; vd.colors = b.c; vd.indices = flip(b.i);
      vd.applyToMesh(mesh, false);
      const mt = new BB.StandardMaterial('dstm_' + m, scene);
      mt.disableLighting = true; mt.diffuseColor = BB.Color3.Black(); mt.specularColor = BB.Color3.Black(); mt.emissiveColor = BB.Color3.White();
      if (TEX[m]) mt.diffuseTexture = envTexture(scene, TEX[m]!, q);
      else if (m === 'vatlas') mt.diffuseTexture = vehicleAtlasTexture(scene, q);
      else if (m === 'label') mt.diffuseTexture = crashLabelTexture(scene);
      else if (m === 'tape') { mt.diffuseTexture = crashTapeTexture(scene); mt.backFaceCulling = false; }
      else if (m === 'fence') { mt.diffuseTexture = chainTexture(scene); mt.backFaceCulling = false; mt.transparencyMode = 1; mt.useAlphaFromDiffuseTexture = true; mt.alphaCutOff = 0.4; }
      if (m === 'roof' || m === 'corr') mt.backFaceCulling = true;
      if (m === 'glow') mt.fogEnabled = false; // lamp faces / saucer glass stay bright in the haze
      // flat layers a few cm apart: a small depth bias keeps them in order far away
      if (m === 'asphalt' || m === 'gfloor') mt.zOffset = -1;
      if (m === 'paint') mt.zOffset = -3;
      if (m === 'ground') mt.backFaceCulling = true;
      mt.freeze();
      mesh.material = mt;
      mesh.isPickable = false; mesh.freezeWorldMatrix(); mesh.doNotSyncBoundingInfo = true;
      this.meshes.push(mesh);
      this.stats.triangles += b.i.length / 3;
    }
    if (map.district?.board) this.meshes.push(...new RecordBoardView(scene, map.district.board, q).meshes); // v1.179.0
    this.stats.drawCalls = this.meshes.length;
  }

  dispose() { for (const m of this.meshes) { m.material?.dispose?.(false, false); m.dispose(); } this.meshes = []; }
}
