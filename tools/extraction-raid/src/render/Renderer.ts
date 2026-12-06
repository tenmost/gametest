// Babylon.js view of the simulation. Reads World state, never mutates it.
import { AIM, AXE, PLAYER } from '../sim/config';
import { ITEMS } from '../sim/items';
import { EnemyViews } from './EnemyViews';
import type { MapData, BoxKind } from '../sim/mapData';
import type { World, ArrowState } from '../sim/World';

declare const BABYLON: any;
const B = () => BABYLON;

const VIEWMODEL_LAYER = 1; // rendering group drawn over the world (no wall clipping)
const SLOT_COLORS = ['#d9534f', '#3b7dd8', '#e0a526', '#8e5bd1'];

export class Renderer {
  engine: any; scene: any; camera: any;
  private mats = new Map<string, any>();
  private arrowTemplate: any;
  private arrowMeshes = new Map<number, any>();
  private targets = new Map<number, { node: any; bar: any; fall: number; flash: number; mat: any }>();
  private bow!: { root: any; string: any; arrow: any; tipY: number; tipZ: number };
  private axe: any;
  private stoneTemplate: any;
  private shooter!: { root: any; bands: any; pouch: any; stone: any; forkY: number };
  private lootTemplates = new Map<string, any>();
  private lootMeshes = new Map<number, any>();
  private containerMeshes = new Map<number, any>();
  private spin = 0;
  private enemyViews!: EnemyViews;
  private aimBlend = 0;
  private eyeSmooth = PLAYER.eye;
  private bob = 0;

  /** One WebGL engine for the whole session; each raid gets a fresh scene. */
  static createEngine(canvas: HTMLCanvasElement, mobile: boolean) {
    return new (B().Engine)(canvas, !mobile, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance', antialias: !mobile }, false);
  }

  constructor(engine: any, private world: World, private localId: number) {
    const BB = B();
    this.engine = engine;
    const scene = (this.scene = new BB.Scene(this.engine));
    scene.clearColor = new BB.Color4(0.62, 0.7, 0.78, 1);
    // Cheap linear fog: softens the far edge and hides pop-in on the bigger outdoor map.
    scene.fogMode = BB.Scene.FOGMODE_LINEAR; scene.fogStart = 70; scene.fogEnd = 175;
    scene.fogColor = new BB.Color3(0.62, 0.7, 0.78);
    scene.skipPointerMovePicking = true;
    scene.autoClearDepthAndStencil = true;
    scene.blockMaterialDirtyMechanism = true;
    scene.collisionsEnabled = false;
    scene.skipFrustumClipping = false;

    const cam = (this.camera = new BB.UniversalCamera('cam', new BB.Vector3(0, 1.6, 0), scene));
    cam.inputs.clear();
    cam.minZ = 0.05; cam.maxZ = 180; cam.fov = 1.15;

    const hemi = new BB.HemisphericLight('h', new BB.Vector3(0.2, 1, 0.1), scene);
    hemi.intensity = 1.05;
    hemi.groundColor = new BB.Color3(0.35, 0.35, 0.4);

    this.buildMap(world.map);
    this.buildArrowTemplate();
    this.buildBow();
    this.buildAxe();
    this.buildStoneTemplate();
    this.buildShooter();
    for (const id of Object.keys(ITEMS)) this.lootTemplates.set(id, this.buildLootTemplate(id));
    for (const c of world.containers.filter((x) => x.kind === 'box')) {
      const m = BB.MeshBuilder.CreateBox(`cont${c.id}`, { width: 1.2, height: 0.8, depth: 0.8 }, this.scene);
      m.position.set(c.pos.x, c.pos.y - 0.4, c.pos.z);
      m.material = this.mat('containerClosed', '#c9a227');
      m.isPickable = false; m.freezeWorldMatrix();
      this.containerMeshes.set(c.id, m);
    }
    for (const t of world.targets) this.buildTarget(t.id);
    this.enemyViews = new EnemyViews(this.scene, world);
  }

  mat(key: string, hex: string, opts: { alpha?: number; emissive?: boolean } = {}) {
    let m = this.mats.get(key);
    if (m) return m;
    const BB = B();
    m = new BB.StandardMaterial(key, this.scene);
    const c = BB.Color3.FromHexString(hex);
    m.diffuseColor = c;
    m.specularColor = BB.Color3.Black();
    if (opts.emissive) { m.emissiveColor = c; m.disableLighting = true; }
    if (opts.alpha !== undefined) { m.alpha = opts.alpha; m.backFaceCulling = false; }
    this.mats.set(key, m);
    return m;
  }

  private buildMap(map: MapData) {
    const BB = B();
    const colors: Record<BoxKind, string> = {
      floor: '#8a8f94', wall: '#8d8a80', building: '#b9b3a8', house: '#c4a98a', roof: '#5d6166', shelf: '#4f7a8c', crate: '#9a7246',
      counter: '#6f6a63', pallet: '#b08d57', freezer: '#cfe3ea', container: '#5a6b3a', shipping: '#9c4a32', barrier: '#a7a7a1',
      berm: '#76705f', car: '#3d5a80', bed: '#d8d8d0', rack: '#5b6470', extractWall: '#7e8c6d', bunker: '#6e7368',
    };
    const groups = new Map<BoxKind, any[]>();
    map.boxes.forEach((b, i) => {
      if (b.kind === 'floor' || b.kind === 'container') return; // ground drawn below; containers drawn individually
      const m = BB.MeshBuilder.CreateBox(`b${i}`, { width: b.max.x - b.min.x, height: b.max.y - b.min.y, depth: b.max.z - b.min.z }, this.scene);
      m.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      (groups.get(b.kind) ?? groups.set(b.kind, []).get(b.kind)!).push(m);
    });
    for (const [kind, meshes] of groups) {
      const merged = BB.Mesh.MergeMeshes(meshes, true, true);
      merged.material = this.mat(kind, colors[kind]);
      this.freeze(merged);
    }

    // Ground: one quad with a tiny procedural 2x2 checker (2 m tiles) for motion readability.
    const { w, d } = map.size;
    const ground = BB.MeshBuilder.CreateGround('floor', { width: w + 4, height: d + 4 }, this.scene);
    const fm = new BB.StandardMaterial('floorMat', this.scene);
    const px = new Uint8Array([120, 128, 112, 108, 116, 101, 108, 116, 101, 120, 128, 112]);
    const tex = BB.RawTexture.CreateRGBTexture(px, 2, 2, this.scene, false, false, BB.Texture.NEAREST_SAMPLINGMODE);
    tex.wrapU = tex.wrapV = BB.Texture.WRAP_ADDRESSMODE;
    tex.uScale = (w + 4) / 4; tex.vScale = (d + 4) / 4;
    fm.diffuseTexture = tex; fm.specularColor = BB.Color3.Black();
    ground.material = fm;
    this.freeze(ground);

    // Roads: flat strips just above the ground (visual only).
    const roadParts: any[] = [];
    for (const r of map.roads) for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i], [bx, bz] = r.pts[i + 1];
      const len = Math.hypot(bx - ax, bz - az);
      const seg = BB.MeshBuilder.CreateGround('road', { width: r.width, height: len + r.width * 0.5 }, this.scene);
      seg.position.set((ax + bx) / 2, 0.015, (az + bz) / 2);
      seg.rotation.y = Math.atan2(bx - ax, bz - az);
      roadParts.push(seg);
    }
    if (roadParts.length) { const roads = BB.Mesh.MergeMeshes(roadParts, true, true); roads.material = this.mat('road', '#6b6d68'); this.freeze(roads); }

    // Spawn pads (neutral grey; the player's own spawn is shown in its side colour).
    const me = this.world.players.get(this.localId);
    for (const sp of map.spawns) {
      const pad = BB.MeshBuilder.CreateDisc(`pad${sp.slot}`, { radius: 1.2, tessellation: 24 }, this.scene);
      pad.rotation.x = Math.PI / 2;
      pad.position.set(sp.pos.x, 0.03, sp.pos.z);
      const mine = me && me.slot === sp.slot;
      pad.material = this.mat(mine ? `padMine${sp.side}` : 'pad', mine ? (sp.side === 'north' ? '#397fb8' : '#b77b43') : '#55585c', { emissive: mine });
      this.freeze(pad);
    }

    // Extraction zones: green for the player's own (allowed) exits, dim red for the other side's.
    const allowed = new Set(me ? this.world.allowedExtracts(me).map((e) => e.id) : []);
    for (const e of map.extracts) {
      const mine = allowed.has(e.id);
      const zw = e.max.x - e.min.x, zd = e.max.z - e.min.z, cx = (e.min.x + e.max.x) / 2, cz = (e.min.z + e.max.z) / 2;
      const fill = BB.MeshBuilder.CreateGround(`ex${e.id}`, { width: zw, height: zd }, this.scene);
      fill.position.set(cx, 0.03, cz);
      fill.material = this.mat(mine ? 'exFill' : 'exFillOther', mine ? '#2ecc71' : '#a33c3c', { alpha: mine ? 0.28 : 0.18 });
      this.freeze(fill);
      // Corner posts mark the zone edges.
      for (const [x, z] of [[e.min.x, e.min.z], [e.min.x, e.max.z], [e.max.x, e.min.z], [e.max.x, e.max.z]]) {
        const post = BB.MeshBuilder.CreateBox('exPost', { width: 0.25, height: 2.2, depth: 0.25 }, this.scene);
        post.position.set(x, 1.1, z);
        post.material = this.mat(mine ? 'exPost' : 'exPostOther', mine ? '#3dff8a' : '#c25050', { emissive: true });
        this.freeze(post);
      }
    }
  }

  private freeze(m: any) {
    m.isPickable = false;
    m.freezeWorldMatrix();
    m.doNotSyncBoundingInfo = true;
    m.material?.freeze?.();
  }

  /** Simple placeholder humanoid (shared by targets and, later, remote players). */
  buildHumanoid(name: string, color: string) {
    const BB = B();
    const root = new BB.TransformNode(name, this.scene);
    const mat = this.mat(`hum_${color}`, color).clone(`${name}_mat`);
    const skin = this.mat('skin', '#e0b48c');
    const part = (n: string, w: number, h: number, d: number, x: number, y: number, m = mat) => {
      const p = BB.MeshBuilder.CreateBox(`${name}_${n}`, { width: w, height: h, depth: d }, this.scene);
      p.position.set(x, y, 0); p.parent = root; p.material = m; p.isPickable = false;
      return p;
    };
    part('torso', 0.5, 0.6, 0.3, 0, 1.15);
    part('legL', 0.2, 0.85, 0.22, -0.13, 0.425);
    part('legR', 0.2, 0.85, 0.22, 0.13, 0.425);
    part('armL', 0.14, 0.62, 0.16, -0.34, 1.13);
    part('armR', 0.14, 0.62, 0.16, 0.34, 1.13);
    const head = BB.MeshBuilder.CreateSphere(`${name}_head`, { diameter: 0.3, segments: 8 }, this.scene);
    head.position.y = 1.62; head.parent = root; head.material = skin; head.isPickable = false;
    return { root, mat };
  }

  private buildTarget(id: number) {
    const BB = B();
    const { root, mat } = this.buildHumanoid(`target${id}`, '#c0392b');
    const barRoot = new BB.TransformNode(`bar${id}`, this.scene);
    barRoot.parent = root; barRoot.position.y = 2.1;
    const bg = BB.MeshBuilder.CreatePlane(`barBg${id}`, { width: 0.8, height: 0.09 }, this.scene);
    bg.parent = barRoot; bg.billboardMode = BB.Mesh.BILLBOARDMODE_ALL;
    bg.material = this.mat('barBg', '#222222', { emissive: true });
    const fg = BB.MeshBuilder.CreatePlane(`barFg${id}`, { width: 0.78, height: 0.07 }, this.scene);
    fg.parent = bg; fg.position.z = -0.005;
    fg.material = this.mat('barFg', '#e74c3c', { emissive: true });
    this.targets.set(id, { node: root, bar: fg, fall: 0, flash: 0, mat });
  }

  private buildArrowTemplate() {
    const BB = B();
    // Built along +Z with the tip at the origin, so arrow position == tip position.
    const shaft = BB.MeshBuilder.CreateCylinder('shaft', { height: 0.75, diameter: 0.022, tessellation: 5 }, this.scene);
    shaft.rotation.x = Math.PI / 2; shaft.position.z = -0.43;
    const head = BB.MeshBuilder.CreateCylinder('head', { height: 0.08, diameterTop: 0, diameterBottom: 0.05, tessellation: 5 }, this.scene);
    head.rotation.x = Math.PI / 2; head.position.z = -0.04;
    const fl = BB.MeshBuilder.CreateBox('fletch', { width: 0.005, height: 0.07, depth: 0.12 }, this.scene);
    fl.position.z = -0.74;
    const fl2 = fl.clone('fletch2'); fl2.rotation.z = Math.PI / 2;
    shaft.material = this.mat('arrowShaft', '#d6b37a');
    head.material = this.mat('arrowHead', '#555b61');
    fl.material = fl2.material = this.mat('fletch', '#f1f1f1');
    this.arrowTemplate = BB.Mesh.MergeMeshes([shaft, head, fl, fl2], true, true, undefined, false, true);
    this.arrowTemplate.isVisible = false;
    this.arrowTemplate.isPickable = false;
  }

  private buildBow() {
    const BB = B();
    const root = new BB.TransformNode('bowRoot', this.scene);
    root.parent = this.camera;
    const R = 0.5, pts: any[] = [];
    for (let i = 0; i <= 16; i++) {
      const a = -1 + (2 * i) / 16;
      pts.push(new BB.Vector3(0, R * Math.sin(a), R * (Math.cos(a) - 1) * 0.6));
    }
    const limb = BB.MeshBuilder.CreateTube('bowLimb', { path: pts, radius: 0.016, tessellation: 6 }, this.scene);
    limb.parent = root; limb.material = this.mat('bow', '#6b4426');
    const grip = BB.MeshBuilder.CreateBox('grip', { width: 0.04, height: 0.12, depth: 0.04 }, this.scene);
    grip.parent = root; grip.material = this.mat('grip', '#2c2c2c');
    const tipY = R * Math.sin(1), tipZ = R * (Math.cos(1) - 1) * 0.6;
    const string = BB.MeshBuilder.CreateLines('string', { points: this.stringPts(0, tipY, tipZ), updatable: true }, this.scene);
    string.parent = root; string.color = new BB.Color3(0.9, 0.9, 0.85);
    const arrow = this.arrowTemplate.clone('vmArrow');
    arrow.isVisible = true; arrow.parent = root; arrow.position.x = 0.012;
    for (const m of [limb, grip, string, arrow]) { m.renderingGroupId = VIEWMODEL_LAYER; m.isPickable = false; }
    this.bow = { root, string, arrow, tipY, tipZ };
  }

  private buildStoneTemplate() {
    const BB = B();
    const st = BB.MeshBuilder.CreatePolyhedron('stone', { type: 1, size: 0.035 }, this.scene); // 20-face low-poly pebble
    st.material = this.mat('stone', '#8d8d86');
    st.scaling.set(1, 0.85, 1.1); st.bakeCurrentTransformIntoVertices();
    st.isVisible = false; st.isPickable = false;
    this.stoneTemplate = st;
  }

  /** Stone Shooter: wooden Y-fork stock with a leather pouch on two bands (primitive, original design). */
  private buildShooter() {
    const BB = B(), sc = this.scene;
    const root = new BB.TransformNode('shooterRoot', sc);
    root.parent = this.camera;
    const wood = this.mat('shooterWood', '#8a5a32'), wrap = this.mat('shooterWrap', '#4a3322');
    const bx = (n: string, w: number, h: number, d: number, x: number, y: number, z: number, rz = 0, m = wood) => {
      const b = BB.MeshBuilder.CreateBox(n, { width: w, height: h, depth: d }, sc);
      b.position.set(x, y, z); b.rotation.z = rz; b.parent = root; b.material = m; return b;
    };
    const parts = [
      bx('shStock', 0.045, 0.2, 0.05, 0, -0.06, 0),
      bx('shGrip', 0.052, 0.08, 0.056, 0, -0.1, 0, 0, wrap),
      bx('shForkL', 0.03, 0.16, 0.035, -0.05, 0.1, 0, 0.45),
      bx('shForkR', 0.03, 0.16, 0.035, 0.05, 0.1, 0, -0.45),
      bx('shTipL', 0.036, 0.03, 0.04, -0.085, 0.17, 0, 0, wrap),
      bx('shTipR', 0.036, 0.03, 0.04, 0.085, 0.17, 0, 0, wrap),
    ];
    const forkY = 0.17;
    const pouch = BB.MeshBuilder.CreateBox('shPouch', { width: 0.06, height: 0.035, depth: 0.02 }, sc);
    pouch.parent = root; pouch.material = this.mat('shPouch', '#5c3b25'); pouch.position.set(0, forkY, -0.02);
    const stone = this.stoneTemplate.clone('vmStone'); stone.isVisible = true; stone.parent = pouch; stone.position.z = 0.02;
    const bands = BB.MeshBuilder.CreateLines('shBands', { points: this.bandPts(0, forkY), updatable: true }, sc);
    bands.parent = root; bands.color = new BB.Color3(0.25, 0.2, 0.15);
    for (const m of [...parts, pouch, stone, bands]) { m.renderingGroupId = VIEWMODEL_LAYER; m.isPickable = false; }
    this.shooter = { root, bands, pouch, stone, forkY };
  }

  private bandPts(pull: number, y: number) {
    const BB = B(), z = -0.02 - pull;
    return [new BB.Vector3(-0.085, y, 0), new BB.Vector3(-0.03, y, z), new BB.Vector3(0.03, y, z), new BB.Vector3(0.085, y, 0)];
  }

  private buildAxe() {
    const BB = B();
    const root = new BB.TransformNode('axeRoot', this.scene);
    root.parent = this.camera;
    const handle = BB.MeshBuilder.CreateBox('axeHandle', { width: 0.035, height: 0.6, depth: 0.035 }, this.scene);
    handle.position.y = 0.18; handle.parent = root; handle.material = this.mat('axeHandle', '#7a5230');
    const head = BB.MeshBuilder.CreateBox('axeHead', { width: 0.03, height: 0.12, depth: 0.2 }, this.scene);
    head.position.set(0, 0.42, 0.08); head.parent = root; head.material = this.mat('axeHead', '#9aa3ab');
    for (const m of [handle, head]) { m.renderingGroupId = VIEWMODEL_LAYER; m.isPickable = false; }
    this.axe = root;
  }

  /** One small placeholder model per item type; world loot uses instances of it. */
  private buildLootTemplate(id: string) {
    const BB = B(), d = ITEMS[id], sc = this.scene;
    const m = this.mat(`loot_${id}`, d.color);
    m.emissiveColor = BB.Color3.FromHexString(d.color).scale(0.35);
    const parts: any[] = [];
    const bx = (w: number, h: number, dd: number, x = 0, y = 0, z = 0) => {
      const p = BB.MeshBuilder.CreateBox('lp', { width: w, height: h, depth: dd }, sc); p.position.set(x, y, z); parts.push(p); return p;
    };
    const cy = (dia: number, h: number, x = 0, y = 0, z = 0, rx = 0) => {
      const p = BB.MeshBuilder.CreateCylinder('lp', { diameter: dia, height: h, tessellation: 8 }, sc); p.position.set(x, y, z); p.rotation.x = rx; parts.push(p); return p;
    };
    switch (d.shape) {
      case 'bow': {
        const pts: any[] = [];
        for (let i = 0; i <= 10; i++) { const a = -1 + i / 5; pts.push(new BB.Vector3(0.35 * Math.sin(a), 0.03, 0.2 * (Math.cos(a) - 1))); }
        parts.push(BB.MeshBuilder.CreateTube('lp', { path: pts, radius: 0.02, tessellation: 5 }, sc));
        bx(0.6, 0.01, 0.01, 0, 0.03, 0.2 * (Math.cos(1) - 1));
        break;
      }
      case 'shooter': {
        bx(0.045, 0.05, 0.22, 0, 0.025, -0.08);
        const l = bx(0.03, 0.035, 0.16, -0.045, 0.025, 0.08); l.rotation.y = 0.45;
        const r = bx(0.03, 0.035, 0.16, 0.045, 0.025, 0.08); r.rotation.y = -0.45;
        bx(0.2, 0.012, 0.012, 0, 0.03, 0.15);
        break;
      }
      case 'stones': for (const [x, z] of [[-0.05, 0], [0.04, 0.03], [0, -0.05], [0.05, -0.04]]) {
        const g = BB.MeshBuilder.CreatePolyhedron('lp', { type: 1, size: 0.04 }, sc); g.position.set(x, 0.035, z); parts.push(g);
      } break;
      case 'helm': {
        // Bucket helmet: cylinder shell with a darker eye-slit band and a rim.
        cy(0.28, 0.26, 0, 0.13); cy(0.31, 0.03, 0, 0.015);
        bx(0.2, 0.025, 0.02, 0, 0.17, 0.14);
        break;
      }
      case 'plate': {
        // Chest plate: front plate + two shoulder straps + a belly plate, laid flat.
        bx(0.42, 0.04, 0.34, 0, 0.02, 0.05); bx(0.36, 0.04, 0.14, 0, 0.02, -0.2);
        bx(0.06, 0.05, 0.2, -0.14, 0.03, 0.27); bx(0.06, 0.05, 0.2, 0.14, 0.03, 0.27);
        break;
      }
      case 'arrows': for (const o of [-0.03, 0, 0.03]) cy(0.02, 0.7, o, 0.02, 0, Math.PI / 2); break;
      case 'axe': cy(0.035, 0.6, 0, 0.02, 0, Math.PI / 2); bx(0.2, 0.03, 0.12, 0.08, 0.02, 0.27); break;
      case 'cyl': id === 'water' ? cy(0.09, 0.28, 0, 0.14) : cy(0.1, 0.12, 0, 0.06); break;
      case 'gem': { const g = BB.MeshBuilder.CreatePolyhedron('lp', { type: 1, size: 0.07 }, sc); g.position.y = 0.1; parts.push(g); break; }
      default: id === 'circuit' ? bx(0.3, 0.03, 0.2, 0, 0.015) : bx(0.16, 0.1, 0.16, 0, 0.05);
    }
    const mesh = parts.length > 1 ? BB.Mesh.MergeMeshes(parts, true) : parts[0];
    mesh.material = m; mesh.isVisible = false; mesh.isPickable = false;
    return mesh;
  }

  private stringPts(draw: number, tipY: number, tipZ: number) {
    const BB = B();
    return [new BB.Vector3(0, tipY, tipZ), new BB.Vector3(0, 0, tipZ - draw * 0.45), new BB.Vector3(0, -tipY, tipZ)];
  }

  /** Called once per rendered frame. alpha = interpolation between the last two sim ticks. */
  /** Returns the zoom ratio (current FOV / hip FOV) so look sensitivity can follow it. */
  sync(alpha: number, yaw: number, pitch: number, dt: number, aiming = false): number {
    const BB = B();
    const w = this.world;
    const me = w.players.get(this.localId);
    if (me) {
      const x = me.prevPos.x + (me.pos.x - me.prevPos.x) * alpha;
      const y = me.prevPos.y + (me.pos.y - me.prevPos.y) * alpha;
      const z = me.prevPos.z + (me.pos.z - me.prevPos.z) * alpha;
      const eye = me.crouch ? PLAYER.crouchEye : PLAYER.eye;
      this.eyeSmooth += (eye - this.eyeSmooth) * Math.min(1, dt * 14);
      const hs = Math.hypot(me.vel.x, me.vel.z);
      if (me.grounded && hs > 0.5) this.bob += dt * hs * 2.2;
      const bobY = me.grounded ? Math.sin(this.bob) * 0.025 * Math.min(1, hs / 4) : 0;
      this.camera.position.set(x, y + this.eyeSmooth + bobY, z);
      this.camera.rotation.set(pitch, yaw, 0);

      const weapon = w.activeWeapon(me);
      // Aim (right mouse / AIM button): zoom in, strongest with the bow.
      const fovTarget = aiming && weapon ? (weapon === 'axe' ? AIM.meleeFov : AIM.bowFov) : AIM.hipFov;
      this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 12);
      this.aimBlend += ((aiming && (weapon === 'bow' || weapon === 'shooter') ? 1 : 0) - this.aimBlend) * Math.min(1, dt * 12);
      this.bow.root.setEnabled(weapon === 'bow');
      this.shooter.root.setEnabled(weapon === 'shooter');
      if (weapon === 'shooter') {
        const sh = this.shooter, d2 = me.draw;
        const k2 = Math.max(Math.min(1, d2 * 2), this.aimBlend);
        sh.root.position.set(0.28 - 0.26 * k2, -0.26 + 0.14 * k2 + bobY * 0.5, 0.5);
        sh.root.rotation.set(-0.15 + 0.15 * k2, 0, -0.25 + 0.25 * k2);
        const pull = d2 * 0.22;
        sh.pouch.position.z = -0.02 - pull;
        BB.MeshBuilder.CreateLines('shBands', { points: this.bandPts(pull, sh.forkY), instance: sh.bands });
        sh.stone.isVisible = w.count(me, 'stones') > 0 && me.cooldown === 0;
      }
      this.axe.setEnabled(weapon === 'axe');
      if (weapon === 'axe') {
        const s = me.swingT < 0 ? 1 : me.swingT / AXE.swingTime;
        const lerp = (a: number, b2: number, t: number) => a + (b2 - a) * Math.min(1, Math.max(0, t));
        const rx = s < 0.25 ? lerp(-0.3, -0.9, s / 0.25) : s < 0.45 ? lerp(-0.9, 1.3, (s - 0.25) / 0.2) : lerp(1.3, -0.3, (s - 0.45) / 0.55);
        const strike = s > 0.25 && s < 0.7 ? 1 : 0;
        this.axe.position.set(0.32 - 0.12 * strike, -0.38 + bobY * 0.5, 0.55);
        this.axe.rotation.set(rx, 0, 0.25 - 0.35 * strike);
      }
      // Bow viewmodel: moves toward centre and tilts while drawing.
      const d = me.draw, b = this.bow;
      const k = Math.max(Math.min(1, d * 2), this.aimBlend);
      b.root.position.set(0.3 - 0.2 * k, -0.24 + 0.12 * k + bobY * 0.5, 0.62 - 0.05 * k);
      b.root.rotation.set(0, 0, -0.35 + 0.3 * k);
      BB.MeshBuilder.CreateLines('string', { points: this.stringPts(d, b.tipY, b.tipZ), instance: b.string });
      b.arrow.isVisible = w.count(me, 'arrows') > 0 && me.cooldown === 0;
      b.arrow.position.z = b.tipZ - d * 0.45 + 0.8;
    }

    // Arrows (instances of one mesh = one draw call).
    const seen = new Set<number>();
    for (const a of w.arrows) {
      seen.add(a.id);
      let m = this.arrowMeshes.get(a.id);
      if (!m) { m = (a.ammo === 'stones' ? this.stoneTemplate : this.arrowTemplate).createInstance(`a${a.id}`); m.isPickable = false; this.arrowMeshes.set(a.id, m); }
      this.orientArrow(m, a);
    }
    for (const [id, m] of this.arrowMeshes) if (!seen.has(id)) { m.dispose(); this.arrowMeshes.delete(id); }

    // Loot (instances per item type) and containers.
    this.spin += dt;
    const lseen = new Set<number>();
    for (const l of w.loot) {
      lseen.add(l.id);
      let m = this.lootMeshes.get(l.id);
      if (!m) {
        m = this.lootTemplates.get(l.def).createInstance(`l${l.id}`);
        m.isPickable = false; m.position.set(l.pos.x, l.pos.y + 0.02, l.pos.z);
        m.rotation.y = (l.id * 1.7) % 6.28;
        this.lootMeshes.set(l.id, m);
      }
    }
    for (const [id, m] of this.lootMeshes) if (!lseen.has(id)) { m.dispose(); this.lootMeshes.delete(id); }
    for (const c of w.containers) {
      const m = this.containerMeshes.get(c.id);
      if (!m) continue; // enemy bodies have no box mesh
      if (c.opened && m.material.name !== 'containerOpen') m.material = this.mat('containerOpen', '#4b4b4b');
    }

    // Targets.
    for (const t of w.targets) {
      const v = this.targets.get(t.id)!;
      v.node.position.set(t.pos.x, t.pos.y, t.pos.z);
      v.node.rotation.y = t.yaw;
      v.fall += ((t.dead ? 1 : 0) - v.fall) * Math.min(1, dt * (t.dead ? 8 : 20));
      v.node.rotation.x = -v.fall * Math.PI / 2;
      const f = t.hp / 100;
      v.bar.scaling.x = Math.max(0.001, f);
      v.bar.position.x = -(1 - f) * 0.39;
      v.bar.parent.parent.setEnabled(!t.dead);
      if (v.flash > 0) {
        v.flash -= dt;
        v.mat.emissiveColor = new BB.Color3(1, 1, 1).scale(Math.max(0, v.flash) * 3);
      }
    }
    this.enemyViews.sync(alpha, dt, this.camera.position);
    return this.camera.fov / AIM.hipFov;
  }

  dispose() { this.scene.dispose(); }

  flashTarget(id: number) { const v = this.targets.get(id); if (v) v.flash = 0.15; else this.enemyViews.flash(id); }

  private orientArrow(m: any, a: ArrowState) {
    m.position.set(a.pos.x, a.pos.y, a.pos.z);
    if (!a.stuck || !m.__oriented) {
      const h = Math.hypot(a.vel.x, a.vel.z);
      m.rotation.set(-Math.atan2(a.vel.y, h), Math.atan2(a.vel.x, a.vel.z), 0);
      m.__oriented = a.stuck;
    }
  }
}
