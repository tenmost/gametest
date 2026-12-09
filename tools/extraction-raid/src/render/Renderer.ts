// Babylon.js view of the simulation. Reads World state, never mutates it.
import { setKitLow } from './toon/kit';
import { BreakableView } from './toon/BreakableView';
import { AIM, PLAYER, meleeSpec } from '../sim/config';
import { ITEMS } from '../sim/items';
import { EnemyViews } from './EnemyViews';
import { bolasTemplates } from './gfx/bolas';
import { PlayerViews } from './PlayerViews';
import { CrashView } from './crash/CrashView';
import { FirstPerson } from './gfx/viewmodel';
import { ImpactFX, stoneGeo } from './gfx/fx';
import { atlasMaterial } from './gfx/atlas';
import { weaponSolid, icePick } from './gfx/weapons';
import { gearSolid, tierOf } from './gfx/outfits';
import type { MapData, BoxKind } from '../sim/mapData';
import { WarehouseView } from './warehouse/WarehouseView';
import { DistrictView } from './district/DistrictView';
import { DepotView } from './toon/DepotView';
import { ConstructionView } from './construction/ConstructionView';
import { TreeView } from './vegetation/TreeView';
import { ClutterView } from './clutter/ClutterView';
import { OccupiedView } from './occupied/OccupiedView';
import { BuildView } from './build/BuildView';
import { LockView } from './locks/LockView';
import type { BuildTarget } from '../sim/buildSystem';
import { FactoryView } from './factory/FactoryView';
import { SewerView } from './sewers/SewerView';
import { ManholeView } from './sewers/Manhole';
import { FreezerView, FreezerDoorView } from './freezer/FreezerView';
import { MountainView } from './freezer/Mountain';
import { Surroundings } from './surroundings/Surroundings';
import { HAZE } from './surroundings/layout';
import { applyFog, fogFromUrl, type FogConfig } from './fog';
import type { Cell } from './warehouse/cells';
import type { Quality } from './gfx/envTextures';
import type { World, ArrowState } from '../sim/World';

declare const BABYLON: any;
const B = () => BABYLON;

/** Overall brightness of the raid (1 = as baked). */
export const EXPOSURE = 0.8;
const VIEWMODEL_LAYER = 1; // rendering group drawn over the world (no wall clipping)
const SLOT_COLORS = ['#d9534f', '#3b7dd8', '#e0a526', '#8e5bd1'];

/** Stand-in for WarehouseView on maps without the main warehouse: one room, nothing culled. */
const NO_WAREHOUSE = {
  owned: new Set(), meshes: [],
  cells: { cellOf: () => 'out', dynamicVisible: () => true, staticVisible: () => true },
  update: () => 'out',
};

export class Renderer {
  engine: any; scene: any; camera: any;
  private mats = new Map<string, any>();
  private arrowTemplate: any;
  private arrowMeshes = new Map<number, any>();
  private targets = new Map<number, { node: any; bar: any; fall: number; flash: number; mat: any }>();
  private stoneTemplate: any;
  private tracerTemplate: any;
  private lootTemplates = new Map<string, any>();
  private lootMeshes = new Map<number, any>();
  private containerMeshes = new Map<number, any>();
  private spin = 0;
  private enemyViews!: EnemyViews;
  private playerViews!: PlayerViews;
  keyLight: any;
  private fp!: FirstPerson;
  fx!: ImpactFX;
  private arrowLast = new Map<number, { x: number; y: number; z: number; vx: number; vy: number; vz: number; stuck: boolean; stone: boolean }>();
  private aimBlend = 0;
  /** v1.237.0: looking through a sniper scope (viewmodel hidden, scope overlay shown) */
  scoped = false;
  get aimAmount() { return this.aimBlend; } // v1.232.1 crosshair hides while aiming down a gun's sights
  private eyeSmooth = PLAYER.eye;
  private bob = 0;
  /** Main warehouse (textured, baked light, room culling). */
  warehouse!: WarehouseView;
  private hemi: any; private camCell: Cell = 'out'; private sealed = false;
  private lootCell = new Map<number, Cell>(); private contCell = new Map<number, Cell>();
  private lootOn = new Map<number, boolean>(); private contOn = new Map<number, boolean>();
  private light = { k: 1, r: 1, g: 1, b: 1 };
  /** Fog settings in use (render/fog.ts). */
  fog!: FogConfig;
  /** Change the fog live (tuning / tests): `renderer.setFog({ density: 0.005 })`. */
  setFog(c: Partial<FogConfig>) { this.fog = { ...this.fog, ...c }; applyFog(this.scene, B(), this.fog); }

  /** One WebGL engine for the whole session; each raid gets a fresh scene. */
  static createEngine(canvas: HTMLCanvasElement, mobile: boolean) {
    return new (B().Engine)(canvas, !mobile, { stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance', antialias: !mobile }, false);
  }

  constructor(engine: any, private world: World, private localId: number, readonly quality: Quality = 1, nameOf: (id: number) => string = () => 'Player') {
    const BB = B();
    this.engine = engine;
    const scene = (this.scene = new BB.Scene(this.engine));
    // Haze: the sky's horizon, the fog and the far scenery all fade into the same colour (see surroundings).
    // Dec 2026 (Dainis): the whole map a bit darker — one exposure for every material + the clear colour.
    scene.imageProcessingConfiguration.isEnabled = true; scene.imageProcessingConfiguration.exposure = EXPOSURE;
    scene.clearColor = new BB.Color4(HAZE[0] * EXPOSURE, HAZE[1] * EXPOSURE, HAZE[2] * EXPOSURE, 1);
    // Atmospheric distance fog (render/fog.ts: mode, density, strength, colour — ?fog=off|linear|exp2, ?fogd, ?fogs):
    // built-in per-pixel EXP2 fog, near = crisp, far = soft blue; far mountains/skyline have the same fade baked in.
    applyFog(scene, BB, (this.fog = fogFromUrl()));
    const dungeon = !!world.map.dungeon;
    if (dungeon) { // indoor dungeon (v1.162.0): no sky haze, no distance fog
      this.setFog({ mode: 'off' } as Partial<FogConfig>);
      scene.clearColor = world.map.sewers ? new BB.Color4(0.04, 0.05, 0.045, 1) : world.map.freezer ? new BB.Color4(0.03, 0.045, 0.07, 1) : new BB.Color4(0.12, 0.12, 0.14, 1);
    }
    scene.skipPointerMovePicking = true;
    scene.autoClearDepthAndStencil = true;
    scene.blockMaterialDirtyMechanism = true;
    scene.collisionsEnabled = false;
    scene.skipFrustumClipping = false;

    const cam = (this.camera = new BB.UniversalCamera('cam', new BB.Vector3(0, 1.6, 0), scene));
    cam.inputs.clear();
    cam.minZ = 0.05; cam.maxZ = 1200; cam.fov = 1.15; // far plane reaches the distant mountains

    const hemi = (this.hemi = new BB.HemisphericLight('h', new BB.Vector3(0.2, 1, 0.1), scene));
    hemi.intensity = 1.05; void hemi;
    hemi.groundColor = new BB.Color3(0.35, 0.35, 0.4);
    // Key light for characters only (gives the low-poly models shape); the map keeps the flat hemi look.
    const key = (this.keyLight = new BB.DirectionalLight('charKey', new BB.Vector3(-0.4, -0.7, 0.6), scene));
    key.intensity = 0.7; key.specular = new BB.Color3(0.25, 0.25, 0.25);
    const keyDummy = new BB.Mesh('keyDummy', scene); keyDummy.isPickable = false;
    key.includedOnlyMeshes = [keyDummy]; // never empty (empty = lights everything)

    setKitLow(quality === 0); // v1.154.0: LOW = no small bevels on cartoon kit boxes
    // Dungeon maps have no main warehouse: a stand-in with no rooms (everything visible, nothing culled).
    this.warehouse = dungeon ? NO_WAREHOUSE as any : new WarehouseView(scene, world.map, quality);
    this.buildMap(world.map);
    this.buildArrowTemplate();
    this.buildStoneTemplate();
    this.buildTracerTemplate();
    this.fp = new FirstPerson(scene, cam, VIEWMODEL_LAYER, this.arrowTemplate, this.keyLight);
    for (const id of Object.keys(ITEMS)) this.lootTemplates.set(id, this.buildLootTemplate(id));
    this.keyLight.includedOnlyMeshes.push(...[...this.lootTemplates.values()]);
    for (const c of world.containers.filter((x) => x.kind === 'box')) {
      const m = BB.MeshBuilder.CreateBox(`cont${c.id}`, { width: 1.2, height: 0.8, depth: 0.8 }, this.scene);
      m.position.set(c.pos.x, c.pos.y - 0.4, c.pos.z);
      m.material = this.mat('containerClosed', '#c9a227');
      m.isPickable = false; m.freezeWorldMatrix();
      this.containerMeshes.set(c.id, m);
      this.contCell.set(c.id, this.warehouse.cells.cellOf(c.pos));
    }
    this.breaks = new BreakableView(this.scene, world, this.quality);
    for (const t of world.targets) this.buildTarget(t.id);
    this.enemyViews = new EnemyViews(this.scene, world, this.keyLight);
    this.enemyViews.far = this.quality === 0 ? 85 : this.quality === 1 ? 115 : 150;
    this.playerViews = new PlayerViews(this.scene, world, localId, nameOf, this.keyLight);
    // Surrounding city + sky (built last: the sky's material sorts last, so it only fills uncovered pixels).
    if (!dungeon) this.surroundings = new Surroundings(scene, world.map.size, quality);
  }
  /** Outdoor district inside the play area: ground, road, car park, vehicles, props. */
  district!: DistrictView;
  crash!: CrashView;
  depot!: DepotView;
  site!: ConstructionView;
  trees!: TreeView;
  clutter!: ClutterView;
  occupied!: OccupiedView;
  /** what players built (Dec 2026) + the hammer's ghost */
  build: BuildView | null = null;
  locks: LockView | null = null;
  /** Crates / barrels you smash open for weapons + armour (v1.122.0). */
  breaks!: BreakableView;
  /** Cliff, apartment blocks, ruins, industry, skyline, mountains and sky around the playable district. */
  surroundings!: Surroundings;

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

  /** The Abandoned Factory (v1.162.0) — the whole map is this one view. */
  factory: FactoryView | null = null;
  /** The Abandoned Sewers (v1.165.0). */
  sewers: SewerView | null = null;
  /** The Abandoned Freezer (v1.175.0). */
  freezer: FreezerView | null = null;
  private buildMap(map: MapData) {
    const BB = B();
    if (map.factory) { this.factory = new FactoryView(this.scene, map.factory, this.quality); return; }
    if (map.sewers) { this.sewers = new SewerView(this.scene, map.sewers, this.quality); return; }
    if (map.freezer) { this.freezer = new FreezerView(this.scene, map.freezer, this.quality); return; }
    if (map.entrances?.some((e) => e.look === 'manhole')) new ManholeView(this.scene); // the sewer manhole (v1.165.0)
    if (map.entrances?.some((e) => e.look === 'freezer')) new FreezerDoorView(this.scene, this.quality); // the frozen door in the shop (v1.175.0)
    if (map.extracts.some((e) => e.type === 'mountain')) new MountainView(this.scene, map.size.d / 2, this.quality); // the climbing route (v1.175.0)
    const colors: Record<BoxKind, string> = {
      floor: '#8a8f94', wall: '#8d8a80', building: '#b9b3a8', house: '#c4a98a', roof: '#5d6166', shelf: '#4f7a8c', crate: '#9a7246',
      counter: '#6f6a63', pallet: '#b08d57', freezer: '#cfe3ea', container: '#5a6b3a', shipping: '#9c4a32', barrier: '#a7a7a1',
      berm: '#76705f', foliage: '#4a7a3a', tape: '#e8c020', car: '#3d5a80', bed: '#d8d8d0', rack: '#5b6470', extractWall: '#7e8c6d', bunker: '#6e7368',
      stairs: '#c9a227', platform: '#6c7176', scaffold: '#4d5256', hidden: '#000000', prop: '#000000', build: '#000000',
    };
    const groups = new Map<BoxKind, any[]>();
    map.boxes.forEach((b, i) => {
      if (b.kind === 'floor' || b.kind === 'container' || b.kind === 'hidden' || b.kind === 'tape' || b.kind === 'prop' || b.kind === 'foliage') return; // ground + props = DistrictView; containers drawn individually; hidden = collision only
      if (this.warehouse.owned.has(b)) return; // the main warehouse has its own textured view
      const m = BB.MeshBuilder.CreateBox(`b${i}`, { width: b.max.x - b.min.x, height: b.max.y - b.min.y, depth: b.max.z - b.min.z }, this.scene);
      m.position.set((b.min.x + b.max.x) / 2, (b.min.y + b.max.y) / 2, (b.min.z + b.max.z) / 2);
      (groups.get(b.kind) ?? groups.set(b.kind, []).get(b.kind)!).push(m);
    });
    for (const [kind, meshes] of groups) {
      const merged = BB.Mesh.MergeMeshes(meshes, true, true);
      merged.material = this.mat(kind, colors[kind]);
      this.freeze(merged);
    }

    // Inclined shipping containers (exit ramps): floor, roof and two sides, tilted; both ends open.
    for (const [i, r] of (this.warehouse ? [] : map.ramps ?? []).entries()) { // drawn by WarehouseView
      const L = Math.hypot(r.z1 - r.z0, r.y1 - r.y0), W = r.x1 - r.x0, T = 0.1, ang = Math.atan2(r.y1 - r.y0, r.z1 - r.z0);
      const parts = [
        BB.MeshBuilder.CreateBox(`rf${i}`, { width: W, height: T, depth: L }, this.scene), // floor
        BB.MeshBuilder.CreateBox(`rr${i}`, { width: W, height: T, depth: L }, this.scene), // roof
        BB.MeshBuilder.CreateBox(`rl${i}`, { width: T, height: r.h, depth: L }, this.scene),
        BB.MeshBuilder.CreateBox(`rs${i}`, { width: T, height: r.h, depth: L }, this.scene),
      ];
      parts[0].position.set(0, T / 2 + 0.05, 0); parts[1].position.set(0, r.h - T / 2, 0);
      parts[2].position.set(-W / 2 + T / 2, r.h / 2, 0); parts[3].position.set(W / 2 - T / 2, r.h / 2, 0);
      const ramp = BB.Mesh.MergeMeshes(parts, true, true);
      // Local origin = middle of the floor's centre line; tilt so +z goes up.
      ramp.position.set((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, (r.z0 + r.z1) / 2);
      ramp.rotation.x = -ang;
      ramp.material = this.mat('ramp', '#a8432c');
      if (ramp.material) ramp.material.backFaceCulling = false;
      this.freeze(ramp);
    }

    // Ground, road, car park, pavements, vehicles and props: DistrictView (textured, baked light).
    this.district = new DistrictView(this.scene, map, this.quality);
    this.crash = new CrashView(this.scene, map, this.quality);
    this.depot = new DepotView(this.scene, map, this.quality); // cartoon-style depot (new look test)
    this.site = new ConstructionView(this.scene, map, this.quality); // construction site (south-west corner)
    this.trees = new TreeView(this.scene, map, this.quality); // city trees (v1.125.0)
    this.clutter = new ClutterView(this.scene, map, this.quality); // abandoned-city clutter + overgrowth (v1.139.0)
    this.occupied = new OccupiedView(this.scene, map, this.quality); // occupied territory: barricades, camps, crew paint (v1.204.0)
    this.build = new BuildView(this.scene, this.quality); // pieces players build (Dec 2026)
    if (map.locks?.length) this.locks = new LockView(this.scene, map.locks, this.quality); // v1.219.0 barriers of the locked places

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
    const same = (a: typeof map.extracts[0], b: typeof map.extracts[0]) => a.min.x === b.min.x && a.min.z === b.min.z && a.max.x === b.max.x && a.max.z === b.max.z;
    for (const e of map.extracts) {
      if (e.hidden) continue; // v1.148.0: D shares B's spot in front of the tunnel and is not drawn
      if (e.needs && !allowed.has(e.id)) continue; // v1.175.0: the Mountain climb only exists for Ice Pick owners
      const mine = allowed.has(e.id) || map.extracts.some((o) => o.hidden && allowed.has(o.id) && same(o, e));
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

  /** Firearms (Dec 2026): a bullet is drawn as a thin glowing tracer streak (tip at the origin, trailing back along −Z). */
  private buildTracerTemplate() {
    const BB = B();
    const t = BB.MeshBuilder.CreateBox('tracer', { width: 0.018, height: 0.018, depth: 1.1 }, this.scene);
    t.position.z = -0.55; t.bakeCurrentTransformIntoVertices();
    const m = new BB.StandardMaterial('tracerMat', this.scene);
    m.emissiveColor = new BB.Color3(1, 0.86, 0.45); m.diffuseColor = BB.Color3.Black(); m.specularColor = BB.Color3.Black();
    m.disableLighting = true; m.fogEnabled = false;
    t.material = m; t.isVisible = false; t.isPickable = false;
    this.tracerTemplate = t;
  }

  private buildStoneTemplate() {
    const BB = B();
    void BB;
    const st = stoneGeo(0.045, 2).toMesh('stone', this.scene, atlasMaterial(this.scene)); // chunky low-poly stone (atlas STONE)
    st.isVisible = false; st.isPickable = false;
    this.keyLight?.includedOnlyMeshes.push(st);
    this.fx = new ImpactFX(this.scene);
    this.stoneTemplate = st;
  }

  /** One small placeholder model per item type; world loot uses instances of it. */
  /** Equipment on the ground uses the real model for its rarity (built once per item + rarity). */
  private lootTemplate(def: string, rarity?: string) {
    const d = ITEMS[def];
    if (def === 'ice_pick' && !this.lootTemplates.has('ice_pick:m')) { // v1.175.0: its own model, lying flat
      const t = icePick().toMesh('lt_icepick', this.scene, atlasMaterial(this.scene, 'w4', '#ffcf5a'));
      t.rotation.set(0, 0, Math.PI / 2); t.position.y = 0.03; t.bakeCurrentTransformIntoVertices(); t.isVisible = false; t.isPickable = false;
      this.keyLight.includedOnlyMeshes.push(t); this.lootTemplates.set('ice_pick:m', t);
    }
    if (def === 'ice_pick') return this.lootTemplates.get('ice_pick:m');
    if (def === 'bolas') { // v1.181.0: the real bolas model, lying flat on the floor
      let t = this.lootTemplates.get('bolas:m');
      if (!t) { t = bolasTemplates(this.scene).fly.clone('lt_bolas'); t.position.y = 0.04; t.bakeCurrentTransformIntoVertices(); t.isVisible = false; t.isPickable = false; this.lootTemplates.set('bolas:m', t); }
      return t;
    }
    if (!d?.equipment) return this.lootTemplates.get(def);
    const key = def + ':' + (rarity ?? 'common');
    let t = this.lootTemplates.get(key);
    if (t) return t;
    const tier = tierOf(rarity), sc = this.scene;
    const mat = atlasMaterial(sc, 'w' + tier, ['#ffffff', '#7dff8a', '#6cb4ff', '#c78cff', '#ffcf5a'][tier]);
    if (d.weapon) {
      const id = def === 'factory_hammer' ? 'hammer' : def === 'butcher_cleaver' ? 'cleaver' : def === 'akr47' || def === 'arx4' || def === 'sr98' ? def : d.weapon === 'shooter' ? 'stone_shooter' : d.weapon;
      t = weaponSolid(id as any, tier).toMesh('lt_' + key, sc, mat);
      const ranged = d.weapon === 'shooter' || d.weapon === 'bow';
      t.rotation.set(ranged || id === 'hammer' ? 0 : Math.PI / 2, 0, ranged ? 0 : Math.PI / 2); // lie flat
      t.position.y = ranged ? 0.1 : id === 'hammer' ? 0.143 : 0.04; // the hammer rests on its head
    } else {
      const kind = d.category === 'helmet' ? 'helmet' : 'armor';
      t = gearSolid(kind, { material: d.material as any, tier, ...(d.look ? { variant: d.look } : {}) }).toMesh('lt_' + key, sc, mat);
      t.position.y = kind === 'helmet' ? 0.02 : 0.2;
      if (kind === 'armor') t.rotation.x = -Math.PI / 2 + 0.25; // laid on its back
    }
    t.bakeCurrentTransformIntoVertices(); // instances keep the lying pose
    t.isVisible = false; t.isPickable = false;
    this.keyLight.includedOnlyMeshes.push(t);
    this.lootTemplates.set(key, t);
    return t;
  }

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
      case 'rounds': { // a little ammo box with a few brass rounds standing on top
        bx(0.2, 0.09, 0.13, 0, 0.045, 0);
        for (const [x, z] of [[-0.05, -0.02], [0, 0.02], [0.05, -0.01]]) cy(0.014, 0.06, x, 0.12, z);
        break;
      }
      case 'bolas': for (let i = 0; i < 3; i++) { // three weights on cords, lying flat
        const a = (i / 3) * Math.PI * 2;
        const c = cy(0.014, 0.27, Math.sin(a) * 0.14, 0.012, Math.cos(a) * 0.14, Math.PI / 2); c.rotation.y = a;
        const b = BB.MeshBuilder.CreateSphere('lp', { diameter: 0.09, segments: 6 }, sc); b.position.set(Math.sin(a) * 0.29, 0.045, Math.cos(a) * 0.29); parts.push(b);
      } break;
      case 'axe': cy(0.035, 0.6, 0, 0.02, 0, Math.PI / 2); bx(0.2, 0.03, 0.12, 0.08, 0.02, 0.27); break;
      case 'cyl': id === 'water' ? cy(0.09, 0.28, 0, 0.14) : cy(0.1, 0.12, 0, 0.06); break;
      case 'note': { bx(0.22, 0.008, 0.29, 0, 0.004); const b2 = bx(0.2, 0.008, 0.27, 0.03, 0.012, 0.02); b2.rotation.y = 0.35; break; }
      case 'gem': { const g = BB.MeshBuilder.CreatePolyhedron('lp', { type: 1, size: 0.07 }, sc); g.position.y = 0.1; parts.push(g); break; }
      default:
        if (id === 'planks') { // v1.208.1: a big, easy-to-see stack of boards (building material)
          for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
            const b = bx(0.2, 0.07, 1.5, (c - 1.5) * 0.22, 0.04 + r * 0.075, 0); b.rotation.y = r % 2 ? 0.03 : -0.03;
          }
          bx(0.1, 0.1, 0.1, 0, 0.36, 0.6); bx(0.95, 0.06, 0.12, 0, 0.34, -0.5); bx(0.95, 0.06, 0.12, 0, 0.34, 0.5);
        } else if (id === 'metal_sheet') { // v1.208.1: stack of corrugated sheets on two beams
          bx(1.3, 0.08, 0.12, 0, 0.04, -0.45); bx(1.3, 0.08, 0.12, 0, 0.04, 0.45);
          for (let r = 0; r < 6; r++) { const sh = bx(1.25, 0.03, 1.4, 0, 0.1 + r * 0.045, 0); sh.rotation.y = (r % 3 - 1) * 0.06; }
          for (let k = 0; k < 6; k++) bx(0.05, 0.035, 1.4, -0.5 + k * 0.2, 0.37, 0);
        } else if (id === 'bricks') { // v1.209.0: a pallet of red bricks in courses
          bx(1.1, 0.12, 1.1, 0, 0.06, 0);
          for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) for (let k = 0; k < 2; k++) {
            const across = r % 2 === 0;
            if (across) bx(0.24, 0.085, 0.5, -0.39 + c * 0.26, 0.17 + r * 0.095, -0.26 + k * 0.52);
            else bx(0.5, 0.085, 0.24, -0.26 + k * 0.52, 0.17 + r * 0.095, -0.39 + c * 0.26);
          }
        } else if (id === 'circuit') bx(0.3, 0.03, 0.2, 0, 0.015); else bx(0.16, 0.1, 0.16, 0, 0.05);
    }
    const mesh = parts.length > 1 ? BB.Mesh.MergeMeshes(parts, true) : parts[0];
    mesh.material = m; mesh.isVisible = false; mesh.isPickable = false;
    return mesh;
  }

  /** Called once per rendered frame. alpha = interpolation between the last two sim ticks. */
  /** Returns the zoom ratio (current FOV / hip FOV) so look sensitivity can follow it. */
  /** v1.203.0 spectator: the camera shows this player's view instead of our own (null = our own). */
  private viewId: number | null = null;
  setView(id: number | null) { this.viewId = id; this.playerViews.hideId = id; }
  sync(alpha: number, yaw: number, pitch: number, dt: number, aiming = false): number {
    const BB = B();
    const w = this.world;
    const me = w.players.get(this.viewId ?? this.localId);
    void BB;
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
      this.camCell = this.warehouse.update(this.camera.position, dt);
      // v1.154.0 (optimisation): from the sealed storage rooms (below the window) nothing outside
      // can be seen — switch the whole outdoor scenery off while the camera is there
      const sealed = this.camCell === 'storage' && this.camera.position.y < 2.8;
      if (sealed !== this.sealed) {
        this.sealed = sealed;
        for (const v of [this.district, this.depot, this.site, this.trees, this.clutter, this.occupied]) for (const m of (v as any)?.meshes ?? []) m.setEnabled(!sealed);
      }
      this.roomLight(dt);
      this.build?.update(w.build.pieces, w.build.rev, dt);
      this.locks?.update((l) => w.isOpen(l));
      this.factory?.update(dt);
      this.sewers?.update(dt);
      this.freezer?.update(dt);

      const weapon = w.activeWeapon(me);
      // Aim (right mouse / AIM button): zoom in, strongest with the bow.
      const gg = w.gunOf(me)?.g; // v1.237.0: every gun has its own zoom; the SR-98 looks through a scope
      const fovTarget = aiming && weapon ? (gg?.zoom ?? (weapon === 'axe' ? AIM.meleeFov : AIM.bowFov)) : AIM.hipFov;
      this.camera.fov += (fovTarget - this.camera.fov) * Math.min(1, dt * 12);
      this.aimBlend += ((aiming && (weapon === 'bow' || weapon === 'shooter') ? 1 : 0) - this.aimBlend) * Math.min(1, dt * 12);
      this.scoped = !!gg?.scope && this.aimBlend > 0.85;
      this.fp.setHidden(this.scoped);
      const wst = w.weaponIn(me, me.active), building = me.active === 3;
      this.fp.update({
        weapon: wst, armor: me.inv.equip.armor, kind: building ? 'build' : weapon, draw: me.draw,
        swing: building ? (me.meleeCd > 0 ? 1 - me.meleeCd / 0.35 : 1) : me.swingT < 0 ? 1 : me.swingT / meleeSpec(wst?.def).swingTime, cooldown: me.cooldown,
        hasAmmo: w.count(me, weapon === 'shooter' ? 'stones' : 'arrows') > 0, aim: this.aimBlend, bobY, dt,
        reload: (me.reloadT ?? -1) >= 0 ? (me.reloadT ?? 0) / (w.gunOf(me)?.g.reload ?? 1) : -1,
      });
    }

    // Arrows (instances of one mesh = one draw call).
    const seen = new Set<number>();
    for (const a of w.arrows) {
      seen.add(a.id);
      let m = this.arrowMeshes.get(a.id);
      if (!m) { m = (a.ammo === 'stones' ? this.stoneTemplate : a.ammo === 'bolas' ? bolasTemplates(this.scene).fly : a.ammo?.startsWith('rounds_') ? this.tracerTemplate : this.arrowTemplate).createInstance(`a${a.id}`); m.isPickable = false; this.arrowMeshes.set(a.id, m); }
      if (a.ammo === 'bolas') { m.position.set(a.pos.x, a.pos.y, a.pos.z); m.rotation.set(0.25, (performance.now() / 1000) * 17 + a.id, 0.1); } // spins flat in flight
      else this.orientArrow(m, a);
    }
    // Stone impacts: chips + dust when a stone sticks (hit the world) or vanishes mid-flight (hit a body).
    for (const a of w.arrows) {
      const l = this.arrowLast.get(a.id), stone = a.ammo === 'stones';
      if (stone && l && !l.stuck && a.stuck) this.fx.stone(a.pos.x, a.pos.y, a.pos.z, { x: l.vx, y: l.vy, z: l.vz });
      if (l) { l.x = a.pos.x; l.y = a.pos.y; l.z = a.pos.z; l.vx = a.vel.x; l.vy = a.vel.y; l.vz = a.vel.z; l.stuck = a.stuck; }
      else this.arrowLast.set(a.id, { x: a.pos.x, y: a.pos.y, z: a.pos.z, vx: a.vel.x, vy: a.vel.y, vz: a.vel.z, stuck: a.stuck, stone });
    }
    for (const [id, l] of this.arrowLast) if (!seen.has(id)) {
      if (l.stone && !l.stuck && l.y > -1) this.fx.stone(l.x + l.vx * 0.016, l.y + l.vy * 0.016, l.z + l.vz * 0.016, { x: l.vx, y: l.vy, z: l.vz }, 0.8);
      this.arrowLast.delete(id);
    }
    this.fx.update(dt);
    for (const [id, m] of this.arrowMeshes) if (!seen.has(id)) { m.dispose(); this.arrowMeshes.delete(id); }

    // Loot (instances per item type) and containers.
    this.spin += dt;
    const lseen = new Set<number>();
    for (const l of w.loot) {
      lseen.add(l.id);
      let m = this.lootMeshes.get(l.id);
      if (!m) {
        m = this.lootTemplate(l.def, l.item?.rarity).createInstance(`l${l.id}`);
        m.isPickable = false; m.position.set(l.pos.x, l.pos.y + 0.02, l.pos.z);
        m.rotation.y = (l.id * 1.7) % 6.28;
        m.freezeWorldMatrix(); // loot never moves once it lies on the ground
        this.lootMeshes.set(l.id, m);
        this.lootCell.set(l.id, this.warehouse.cells.cellOf(l.pos));
      }
    }
    for (const [id, m] of this.lootMeshes) if (!lseen.has(id)) { m.dispose(); this.lootMeshes.delete(id); this.lootCell.delete(id); this.lootOn.delete(id); }
    // Room culling: loot and loot boxes behind walls are not drawn.
    const cam = this.camera.position, cells = this.warehouse.cells, cc = this.camCell;
    for (const [id, m] of this.lootMeshes) {
      const oc = this.lootCell.get(id)!, on = oc === cc || cells.dynamicVisible(cc, cam, oc, m.position);
      if (this.lootOn.get(id) !== on) { m.setEnabled(on); this.lootOn.set(id, on); }
    }
    for (const [id, m] of this.containerMeshes) {
      const oc = this.contCell.get(id)!, on = oc === cc || cells.dynamicVisible(cc, cam, oc, m.position);
      if (this.contOn.get(id) !== on) { m.setEnabled(on); this.contOn.set(id, on); }
    }
    this.breaks.update(w.breakables, dt, (b) => { const p = { x: b.pos.x, y: b.pos.y + 0.5, z: b.pos.z }; const oc = cells.cellOf(p); return Math.hypot(p.x - cam.x, p.z - cam.z) < 110 && (oc === cc || cells.dynamicVisible(cc, cam, oc, p)); });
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
    this.enemyViews.sync(alpha, dt, cam, (e) => { const p = { x: e.pos.x, y: e.pos.y + 1, z: e.pos.z }; return cells.dynamicVisible(cc, cam, cells.cellOf(p), p); });
    this.crash?.update(dt, cam);
    if (w.players.size > 1) this.playerViews.sync(dt, (p) => cells.dynamicVisible(cc, cam, cells.cellOf(p), p));
    return this.camera.fov / AIM.hipFov;
  }

  dispose() { this.scene.dispose(); }

  /** Characters, loot and the first-person arms are lit by the hemi light; dim + tint it to match the room. */
  private roomLight(dt: number) {
    const T: Record<Cell, [number, number, number, number]> = {
      out: [1.05, 1, 1, 1], shop: [0.9, 1, 0.9, 0.78], storage: [0.75, 0.92, 0.94, 1], tunnel: [0.45, 1, 0.85, 0.7],
      chamber: [0.62, 1, 0.55, 0.5], ramp: [0.7, 0.95, 0.95, 1],
    };
    const [k, r, g, b] = this.world.map.sewers ? [0.56, 0.86, 1, 0.86] as const : this.world.map.freezer ? [0.62, 0.78, 0.9, 1.15] as const : this.world.map.dungeon ? [0.66, 0.9, 0.9, 1] as const : T[this.camCell], L = this.light, a = Math.min(1, dt * 3);
    L.k += (k - L.k) * a; L.r += (r - L.r) * a; L.g += (g - L.g) * a; L.b += (b - L.b) * a;
    this.hemi.intensity = L.k; this.hemi.diffuse.set(L.r, L.g, L.b);
    this.keyLight.intensity = 0.7 * Math.min(1, L.k / 0.9);
  }

  flashTarget(id: number) { const v = this.targets.get(id); if (v) v.flash = 0.15; else if (!this.playerViews.flash(id)) this.enemyViews.flash(id); }

  private orientArrow(m: any, a: ArrowState) {
    m.position.set(a.pos.x, a.pos.y, a.pos.z);
    if (!a.stuck || !m.__oriented) {
      const h = Math.hypot(a.vel.x, a.vel.z);
      m.rotation.set(-Math.atan2(a.vel.y, h), Math.atan2(a.vel.x, a.vel.z), 0);
      m.__oriented = a.stuck;
    }
  }
}
