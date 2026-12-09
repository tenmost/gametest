// North-up minimap of the whole map + the player's own extraction points and their status, drawn on the map
// (colour = status; circle = standard exit, square = bunker; small label = time until open / key needed / countdown).
// Only exits this player may use are shown (other players' exits and activity are never drawn).
import { BUILD, BUILD_RECTS, cellX, cellZ } from '../sim/building';
import { t } from '../i18n';
import { VEH } from '../sim/district';
import type { BoxKind } from '../sim/mapData';
import type { ExtractInfo } from '../sim/extraction';
import type { PlayerState, World } from '../sim/World';
import { waterRects } from '../sim/sewers';
import { DUNGEONS } from '../sim/dungeons';

const SOLID: BoxKind[] = ['building', 'house', 'wall', 'berm', 'extractWall', 'shipping', 'bunker'];
const STATUS_COLOR = { locked: '#9aa3ab', requirement: '#ffb347', available: '#3dff8a', extracting: '#5fd3ff' };

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stat: HTMLCanvasElement | null = null;
  private world: World | null = null;
  private me: PlayerState | null = null;
  private acc = 1;
  private t = 0;

  constructor(host: HTMLElement) {
    host.innerHTML = '';
    this.canvas = document.createElement('canvas');
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Raid over: drop the finished raid (v1.161.0). */
  clear() { (this as any).world = null; (this as any).me = null; this.stat = null; }
  /** v1.200.0: only these players (your party) are drawn; strangers never show on your map. */
  party = new Set<number>();
  private pings: { x: number; z: number; t: number }[] = [];
  /** Party quick-chat line: a pulsing ring at that spot for 4 s. */
  ping(x: number, z: number) { this.pings.push({ x, z, t: performance.now() }); if (this.pings.length > 6) this.pings.shift(); }
  setWorld(world: World, me: PlayerState) { this.world = world; this.me = me; this.stat = null; this.acc = 1; this.party = new Set(); }

  private fit() {
    const w = this.world!, r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = Math.max(40, Math.round(r.width * dpr)), H = Math.max(40, Math.round(r.height * dpr));
    if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; this.stat = null; }
    const pad = 4 * dpr, s = Math.min((W - pad * 2) / w.map.size.w, (H - pad * 2) / w.map.size.d);
    return { W, H, s, dpr, toX: (x: number) => W / 2 + x * s, toY: (z: number) => H / 2 - z * s };
  }

  private drawStatic(f: ReturnType<Minimap['fit']>) {
    const c = document.createElement('canvas');
    c.width = f.W; c.height = f.H;
    const g = c.getContext('2d')!, m = this.world!.map;
    g.fillStyle = 'rgba(48,60,48,0.85)';
    g.fillRect(f.toX(-m.size.w / 2), f.toY(m.size.d / 2), m.size.w * f.s, m.size.d * f.s);
    // district: road + car park (asphalt), pavements, vehicles
    const rect = (r: number[], col: string) => { g.fillStyle = col; g.fillRect(f.toX(r[0]), f.toY(r[3]), (r[2] - r[0]) * f.s, (r[3] - r[1]) * f.s); };
    if (m.sewers) { // dungeon (v1.165.0): the sewer cross — walkways, water, the boss chamber
      const S = m.sewers;
      for (const fl of S.floors) rect(fl.r, fl.room === 'chamber' ? 'rgba(120,78,64,0.9)' : 'rgba(112,116,104,0.95)');
      for (const r of waterRects(S)) rect(r, 'rgba(92,112,58,0.95)');
      for (const r of S.bridges) rect(r, 'rgba(150,150,140,0.95)');
      for (const p of S.props) rect(p.r, 'rgba(58,60,58,0.95)');
      this.stat = c; return;
    }
    if (m.freezer) { // dungeon (v1.175.0): the freezer — corridor, room, the two meat rows, props
      const Z = m.freezer;
      for (const fl of Z.floors) rect(fl.r, fl.room === 'hall' ? 'rgba(96,112,130,0.95)' : 'rgba(110,128,148,0.95)');
      for (const p of Z.props) rect(p.r, 'rgba(64,72,84,0.95)');
      for (const r of Z.rows) rect([r.x0, r.z - 0.35, r.x1, r.z + 0.35], 'rgba(190,96,100,0.95)');
      this.stat = c; return;
    }
    if (m.factory) { // dungeon (v1.162.0): the factory floor plan
      const F = m.factory, h = F.hall;
      rect([h.x0, h.z0, h.x1, h.z1], 'rgba(120,120,116,0.95)');
      rect(F.bossRoom, 'rgba(150,70,60,0.75)');
      rect(F.office, 'rgba(96,140,130,0.8)');
      for (const b of m.boxes) {
        if (b.kind === 'hidden' || b.kind === 'tape' || b.kind === 'container' || b.kind === 'floor') continue;
        g.fillStyle = b.kind === 'building' || b.kind === 'wall' ? 'rgba(210,206,196,0.95)' : b.kind === 'shipping' ? 'rgba(80,150,190,0.95)' : 'rgba(60,62,66,0.95)';
        g.fillRect(f.toX(b.min.x), f.toY(b.max.z), Math.max(1, (b.max.x - b.min.x) * f.s), Math.max(1, (b.max.z - b.min.z) * f.s));
      }
      this.stat = c; return;
    }
    const D = m.district;
    for (const r of D.walks) rect(r, 'rgba(150,148,138,0.9)');
    for (const r of [...D.road.rects, ...D.road.entries, D.lot]) rect(r, 'rgba(92,94,96,0.95)');
    g.strokeStyle = 'rgba(210,190,110,0.55)'; g.lineWidth = Math.max(1, 0.2 * f.s); g.setLineDash([3 * f.dpr, 3 * f.dpr]); g.beginPath();
    for (const C of [D.road.centre, ...(D.road.branches ?? [])]) C.forEach(([x, z], i) => (i ? g.lineTo(f.toX(x), f.toY(z)) : g.moveTo(f.toX(x), f.toY(z)))); g.stroke(); g.setLineDash([]);
    // UFO crash site: forecourt, petrol station, saucer, cordon tape
    const C = m.crash;
    rect(C.pad, 'rgba(120,118,112,0.95)');
    rect([C.shop.x0, C.shop.z0, C.shop.x1, C.shop.z1], 'rgba(190,80,70,0.95)');
    rect([C.canopy.x0, C.canopy.z0, C.canopy.breakX, C.canopy.z1], 'rgba(150,70,62,0.6)');
    g.fillStyle = 'rgba(176,120,230,0.95)'; g.beginPath(); g.ellipse(f.toX(C.ufo.x), f.toY(C.ufo.z), C.ufo.r * f.s, C.ufo.r * 0.85 * f.s, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(240,200,40,0.95)'; g.lineWidth = Math.max(1, 0.35 * f.s);
    for (const [x0, z0, x1, z1] of C.tape) { g.beginPath(); g.moveTo(f.toX(x0), f.toY(z0)); g.lineTo(f.toX(x1), f.toY(z1)); g.stroke(); }
    for (const fi of C.fires) { g.fillStyle = 'rgba(255,120,30,0.95)'; g.beginPath(); g.arc(f.toX(fi.x), f.toY(fi.z), Math.max(1.5, fi.r * f.s), 0, Math.PI * 2); g.fill(); }
    // crashed helicopter (v1.148.0): the two halves + fires
    if (m.heli) {
      for (const b of m.heli.boxes.slice(0, m.heli.boxes.length - m.heli.hubs.length - m.heli.crates.length)) rect([b.min.x, b.min.z, b.max.x, b.max.z], 'rgba(200,204,204,0.95)');
      for (const fi of m.heli.fires) { g.fillStyle = 'rgba(255,120,30,0.95)'; g.beginPath(); g.arc(f.toX(fi.x), f.toY(fi.z), Math.max(1.5, fi.r * f.s), 0, Math.PI * 2); g.fill(); }
    }
    // repair garage (area 4): yard, hall, office, container, fence
    const GG = m.garage;
    if (GG) {
      rect(GG.yard, 'rgba(112,112,108,0.95)');
      rect([GG.hall.x0, GG.hall.z0, GG.hall.x1, GG.hall.z1], 'rgba(150,120,96,0.95)');
      rect([GG.office.x0, GG.office.z0, GG.office.x1, GG.office.z1], 'rgba(130,104,86,0.95)');
      rect(GG.container.r, 'rgba(170,60,45,0.95)');
      g.strokeStyle = 'rgba(200,200,190,0.8)'; g.lineWidth = Math.max(1, 0.25 * f.s);
      for (const [x0, z0, x1, z1] of GG.fence) { g.beginPath(); g.moveTo(f.toX(x0), f.toY(z0)); g.lineTo(f.toX(x1), f.toY(z1)); g.stroke(); }
    }
    // cartoon storage depot (south-west)
    for (const DP of [m.depot, m.depot2]) if (DP) {
      rect(DP.yard, 'rgba(214,180,120,0.9)');
      rect([DP.hall.x0, DP.hall.z0, DP.hall.x1, DP.hall.z1], 'rgba(90,170,196,0.95)');
    }
    // military outpost (north-west): yard, command building, helipad, towers, solid fence
    const MM = m.military;
    if (MM) {
      rect(MM.yard, 'rgba(104,108,96,0.95)');
      rect([MM.hq.x0, MM.hq.z0, MM.hq.x1, MM.hq.z1], 'rgba(150,150,140,0.95)');
      rect([MM.post.x0, MM.post.z0, MM.post.x1, MM.post.z1], 'rgba(150,150,140,0.95)');
      for (const t of MM.towers) rect([t.x - t.half, t.z - t.half, t.x + t.half, t.z + t.half], 'rgba(120,100,80,0.95)');
      g.strokeStyle = 'rgba(110,122,86,0.95)'; g.lineWidth = Math.max(1.5, 0.5 * f.s);
      for (const [x0, z0, x1, z1] of MM.fence) { g.beginPath(); g.moveTo(f.toX(x0), f.toY(z0)); g.lineTo(f.toX(x1), f.toY(z1)); g.stroke(); }
    }
    // construction site (south-west): dirt yard, the concrete frame, sand mound + piles, lorries, the fallen crane, hoarding
    const KS = m.construction;
    if (KS) {
      for (const r of KS.yard) rect(r, 'rgba(170,140,104,0.95)');
      rect([KS.building.x0, KS.building.z0, KS.building.x1, KS.building.z1], 'rgba(196,192,184,0.95)');
      for (const s of KS.sand) rect([s.x0, s.z0, s.x1, s.z1], 'rgba(232,196,120,0.95)');
      rect([KS.crane.mast.x0, KS.crane.mast.z - 0.9, KS.crane.mast.x1, KS.crane.mast.z + 0.9], 'rgba(240,190,40,0.95)');
      for (const t of KS.trucks) rect([t.x - (t.side || Math.abs(Math.sin(t.yaw)) > 0.5 ? 4.3 : 1.25), t.z - (Math.abs(Math.sin(t.yaw)) > 0.5 ? 1.6 : 4.3), t.x + (t.side || Math.abs(Math.sin(t.yaw)) > 0.5 ? 4.3 : 1.25), t.z + (Math.abs(Math.sin(t.yaw)) > 0.5 ? 1.6 : 4.3)], 'rgba(205,120,80,0.95)');
      g.strokeStyle = 'rgba(90,160,110,0.95)'; g.lineWidth = Math.max(1.5, 0.45 * f.s);
      for (const b of KS.boxes) if (b.max.y >= 2.39 && b.max.y <= 2.41 && b.min.y === 0) g.strokeRect(f.toX(b.min.x), f.toY(b.max.z), Math.max(1, (b.max.x - b.min.x) * f.s), Math.max(1, (b.max.z - b.min.z) * f.s));
    }
    for (const v of [...D.vehicles, ...C.vehicles, ...(GG?.vehicles ?? [])]) {
      const { hw, hl } = VEH[v.kind];
      g.save(); g.translate(f.toX(v.x), f.toY(v.z)); g.rotate(v.yaw); // yaw turns +z (up on the map) towards +x (right)
      g.fillStyle = C.vehicles.includes(v) && v.kind !== 'tanker' ? 'rgba(40,44,52,0.98)' : 'rgba(205,120,80,0.95)'; g.fillRect(-hw * f.s, -hl * f.s, hw * 2 * f.s, hl * 2 * f.s); g.restore();
    }
    // trees (v1.125.0): soft green crowns with a dark trunk dot; big rocks grey
    if (m.vegetation) {
      for (const t of m.vegetation.trees) {
        const r = (t.kind === 'split' ? 3.6 : t.kind === 'curved' ? 2.6 : 1.9) * t.s * f.s;
        g.fillStyle = 'rgba(70,150,70,0.75)'; g.beginPath(); g.arc(f.toX(t.x), f.toY(t.z), Math.max(1.5, r), 0, Math.PI * 2); g.fill();
        g.fillStyle = 'rgba(90,60,40,0.95)'; g.beginPath(); g.arc(f.toX(t.x), f.toY(t.z), Math.max(0.8, 0.4 * f.s), 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = 'rgba(150,146,156,0.95)';
      for (const rk of m.vegetation.rocks) if (rk.size !== 'small') { g.beginPath(); g.arc(f.toX(rk.x), f.toY(rk.z), Math.max(1, (rk.size === 'big' ? 1.0 : 0.5) * f.s), 0, Math.PI * 2); g.fill(); }
    }
    for (const a of m.areas) {
      g.fillStyle = a.tier === 'high' ? 'rgba(189,142,71,0.55)' : 'rgba(85,94,97,0.9)';
      g.fillRect(f.toX(a.min.x), f.toY(a.max.z), (a.max.x - a.min.x) * f.s, (a.max.z - a.min.z) * f.s);
    }
    g.fillStyle = 'rgba(175,175,160,0.9)';
    for (const b of m.boxes) if (SOLID.includes(b.kind) && b.max.y - b.min.y > 1.5)
      g.fillRect(f.toX(b.min.x), f.toY(b.max.z), Math.max(1, (b.max.x - b.min.x) * f.s), Math.max(1, (b.max.z - b.min.z) * f.s));
    if (!m.dungeon) { // the build area (Dec 2026): a dashed sandy outline + label
      g.fillStyle = 'rgba(214,176,110,0.18)'; g.strokeStyle = 'rgba(255,214,140,0.75)'; g.lineWidth = Math.max(1, f.dpr); g.setLineDash([3 * f.dpr, 2 * f.dpr]);
      for (const r of BUILD_RECTS) { g.fillRect(f.toX(r[0]), f.toY(r[3]), (r[2] - r[0]) * f.s, (r[3] - r[1]) * f.s); }
      g.beginPath();
      const [a, b] = BUILD_RECTS; // L outline
      const pts: [number, number][] = [[b[0], b[1]], [a[0], b[1]], [a[0], a[1]], [a[2], a[1]], [b[2], b[3]], [b[0], b[3]]];
      pts.forEach(([x, z], i) => (i ? g.lineTo(f.toX(x), f.toY(z)) : g.moveTo(f.toX(x), f.toY(z)))); g.closePath(); g.stroke();
      g.setLineDash([]);
      g.fillStyle = 'rgba(255,226,170,0.9)'; g.font = `800 ${7 * f.dpr}px system-ui, sans-serif`; g.textAlign = 'center';
      g.fillText(t('BUILD AREA'), f.toX((b[0] + b[2]) / 2), f.toY((b[1] + b[3]) / 2));
    }
    this.stat = c;
  }

  update(dt: number) {
    const w = this.world, me = this.me;
    if (!w || !me) return;
    this.acc += dt; this.t += dt;
    if (this.acc < 0.12) return; // ~8 fps is plenty for a minimap
    this.acc = 0;
    const infos: ExtractInfo[] = w.allowedExtracts(me).map((e) => w.extractInfo(me, e));
    const f = this.fit();
    if (!this.stat) this.drawStatic(f);
    const g = this.ctx;
    g.clearRect(0, 0, f.W, f.H);
    g.drawImage(this.stat!, 0, 0);
    // what players built (Dec 2026): foundations as little squares, walls as lines
    if (w.build.pieces.size) {
      for (const p of w.build.pieces.values()) {
        if (p.k === 'found' || p.k === 'floor') { if (p.k === 'floor') continue; g.fillStyle = p.m === 'metal' ? 'rgba(150,190,215,0.95)' : 'rgba(214,160,96,0.95)'; g.fillRect(f.toX(cellX(p.i)), f.toY(cellZ(p.j) + BUILD.cell), BUILD.cell * f.s, BUILD.cell * f.s); }
      }
      g.strokeStyle = 'rgba(60,36,18,0.95)'; g.lineWidth = Math.max(1, 1.2 * f.dpr);
      g.beginPath();
      for (const p of w.build.pieces.values()) if (p.l === 0 && (p.k === 'wall' || p.k === 'doorway' || p.k === 'window')) {
        const x = cellX(p.i), z = cellZ(p.j); g.moveTo(f.toX(x), f.toY(z)); g.lineTo(f.toX(p.d === 'x' ? x + BUILD.cell : x), f.toY(p.d === 'x' ? z : z + BUILD.cell));
      }
      g.stroke();
    }
    // v1.211.0: your sleeping mat (purple bed) + where your things lie after a death (purple ✖)
    {
      const bed = w.build.bedOf(me.id), d = f.dpr;
      if (bed) { const c = w.build.storageTop(bed), x = f.toX(c.x), y = f.toY(c.z); g.fillStyle = '#b48cff'; g.strokeStyle = '#1c1030'; g.lineWidth = 1.5 * d; g.fillRect(x - 5 * d, y - 3 * d, 10 * d, 6 * d); g.strokeRect(x - 5 * d, y - 3 * d, 10 * d, 6 * d); g.fillStyle = '#fff'; g.fillRect(x + 1.5 * d, y - 2 * d, 2.5 * d, 4 * d); }
      const ds = w.deathSpots.get(me.id);
      if (ds && ds.exp > w.elapsed) { const x = f.toX(ds.x), y = f.toY(ds.z), r = 5 * d; g.strokeStyle = '#1c1030'; g.lineWidth = 4 * d; g.beginPath(); g.moveTo(x - r, y - r); g.lineTo(x + r, y + r); g.moveTo(x + r, y - r); g.lineTo(x - r, y + r); g.stroke(); g.strokeStyle = '#c9a2ff'; g.lineWidth = 2.2 * d; g.stroke(); }
    }
    // v1.219.0 locked places: a padlock on each closed barrier (gone once it's open)
    for (const l of w.map.locks ?? []) if (!w.isOpen(l)) {
      const cx = l.axis === 'x' ? (l.a + l.b) / 2 : l.at, cz = l.axis === 'x' ? l.at : (l.a + l.b) / 2, x = f.toX(cx), y = f.toY(cz), d = f.dpr;
      g.lineWidth = 1.4 * d; g.strokeStyle = '#1b2230'; g.fillStyle = l.look === 'metal' ? '#9fd3e0' : l.look === 'gate' ? '#c9b49a' : '#e3a35c';
      g.beginPath(); g.arc(x, y - 3.2 * d, 2.6 * d, Math.PI, 0); g.stroke();
      g.fillRect(x - 4 * d, y - 3 * d, 8 * d, 6.5 * d); g.strokeRect(x - 4 * d, y - 3 * d, 8 * d, 6.5 * d);
    }
    // building-material piles still lying on the map (v1.208.1): small plank / sheet markers
    for (const l of w.loot) if (l.def === 'planks' || l.def === 'metal_sheet' || l.def === 'bricks') {
      const x = f.toX(l.pos.x), y = f.toY(l.pos.z), r = 3.2 * f.dpr;
      g.fillStyle = l.def === 'planks' ? '#e3a35c' : l.def === 'bricks' ? '#e0664c' : '#a9cde3'; g.strokeStyle = '#2a1a0c'; g.lineWidth = f.dpr;
      g.fillRect(x - r, y - r * 0.6, r * 2, r * 1.2); g.strokeRect(x - r, y - r * 0.6, r * 2, r * 1.2);
    }
    // Own extraction points, status colour + shape + short label.
    const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.min(59, Math.ceil(sec % 60))).padStart(2, '0')}`;
    const d = f.dpr, pulse = 0.5 + 0.5 * Math.sin(this.t * 5);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const i of infos) {
      const e = i.point, x = f.toX((e.min.x + e.max.x) / 2), y = f.toY((e.min.z + e.max.z) / 2), r = 7 * d;
      const bunker = i.type.requirements.length > 0; // key-locked exits (bunkers) are squares
      if (i.status === 'available' || i.status === 'extracting') { // soft glow so open exits stand out
        g.fillStyle = STATUS_COLOR[i.status]; g.globalAlpha = 0.25 + 0.25 * pulse;
        g.beginPath(); g.arc(x, y, r * 1.9, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      }
      g.fillStyle = STATUS_COLOR[i.status]; g.strokeStyle = '#102010'; g.lineWidth = 1.5 * d;
      g.beginPath();
      if (bunker) g.rect(x - r * 0.9, y - r * 0.9, r * 1.8, r * 1.8); else g.arc(x, y, r, 0, Math.PI * 2);
      g.fill(); g.stroke();
      if (i.status === 'extracting' && i.remaining > 0) { // ring that fills as the countdown runs
        g.strokeStyle = '#ffffff'; g.lineWidth = 2 * d;
        g.beginPath(); g.arc(x, y, r + 3 * d, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * i.progress); g.stroke();
      }
      g.fillStyle = '#0b1a0b'; g.font = `800 ${9 * d}px system-ui, sans-serif`;
      g.fillText(e.id, x, y + 0.5);
      const tag = i.status === 'locked' ? fmt(i.opensIn) : i.status === 'requirement' ? 'KEY' : i.status === 'extracting' ? `${Math.ceil(i.remaining)}s` : '';
      if (tag) {
        g.font = `800 ${8 * d}px system-ui, sans-serif`;
        const tw = g.measureText(tag).width + 6 * d, ty = y + r + 7 * d > f.H - 4 * d ? y - r - 7 * d : y + r + 7 * d;
        g.fillStyle = 'rgba(0,0,0,.72)'; g.fillRect(x - tw / 2, ty - 5.5 * d, tw, 11 * d);
        g.fillStyle = STATUS_COLOR[i.status]; g.fillText(tag, x, ty + 0.5);
      }
    }
    // Hidden dungeon entrance (v1.162.0): only for the player carrying its clue — a flashing factory badge.
    for (const e of w.map.entrances ?? []) {
      if (me.status !== 'alive' || !w.hasClue(me, e.dungeon)) continue;
      const x = f.toX((e.min.x + e.max.x) / 2), y = f.toY((e.min.z + e.max.z) / 2), r = 8 * d, on = Math.sin(this.t * 6) > -0.2;
      g.fillStyle = DUNGEONS[e.dungeon]?.badge ?? '#ffd23f'; g.globalAlpha = 0.18 + 0.3 * pulse; g.beginPath(); g.arc(x, y, r * 2.2, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1;
      if (on && e.dungeon === 'sewers') { // a round manhole cover with a grid
        g.fillStyle = '#1d1a14'; g.strokeStyle = '#8fd16a'; g.lineWidth = 2 * d;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.lineWidth = 1.4 * d; g.beginPath(); g.arc(x, y, r * 0.55, 0, Math.PI * 2); g.stroke();
        for (const k of [-0.3, 0, 0.3]) { g.beginPath(); g.moveTo(x + k * r, y - r * 0.5); g.lineTo(x + k * r, y + r * 0.5); g.stroke(); }
      } else if (on && e.dungeon === 'freezer') { // a frosty door badge with a snowflake
        g.fillStyle = '#16212c'; g.strokeStyle = '#8fd8ff'; g.lineWidth = 2 * d;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        g.lineWidth = 1.5 * d; g.beginPath();
        for (let k = 0; k < 3; k++) { const a = (k * Math.PI) / 3, cx = Math.cos(a) * r * 0.62, cy = Math.sin(a) * r * 0.62; g.moveTo(x - cx, y - cy); g.lineTo(x + cx, y + cy); }
        g.stroke();
      } else if (on) {
        g.fillStyle = '#1d1a14'; g.strokeStyle = '#ffd23f'; g.lineWidth = 2 * d;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
        // little factory: saw-tooth roof + chimney
        g.fillStyle = '#ffd23f'; g.beginPath();
        g.moveTo(x - r * 0.6, y + r * 0.45); g.lineTo(x - r * 0.6, y - r * 0.05); g.lineTo(x - r * 0.3, y - r * 0.3); g.lineTo(x - r * 0.3, y - r * 0.05);
        g.lineTo(x, y - r * 0.3); g.lineTo(x, y - r * 0.05); g.lineTo(x + r * 0.25, y - r * 0.05); g.lineTo(x + r * 0.25, y - r * 0.6); g.lineTo(x + r * 0.45, y - r * 0.6);
        g.lineTo(x + r * 0.45, y + r * 0.45); g.closePath(); g.fill();
      }
    }
    // v1.221.2: purge raiders are always shown (red pulsing dots), so you can see the wave coming
    { const pulse = 0.6 + 0.4 * Math.sin(performance.now() / 180);
      for (const e of w.ai?.enemies ?? []) {
        if (!e.raider || e.state === 'dead') continue;
        g.fillStyle = `rgba(255,70,60,${pulse})`; g.strokeStyle = '#000'; g.lineWidth = 1 * f.dpr;
        g.beginPath(); g.arc(f.toX(e.pos.x), f.toY(e.pos.z), 3.8 * f.dpr, 0, Math.PI * 2); g.fill(); g.stroke();
      } }
    // Your party: green dots (other players are never shown).
    for (const o of w.players.values()) {
      if (o === me || o.status !== 'alive' || !this.party.has(o.id)) continue;
      g.fillStyle = '#7ddc4f'; g.strokeStyle = '#000'; g.lineWidth = 1 * f.dpr;
      g.beginPath(); g.arc(f.toX(o.pos.x), f.toY(o.pos.z), 3.6 * f.dpr, 0, Math.PI * 2); g.fill(); g.stroke();
    }
    const now = performance.now();
    this.pings = this.pings.filter((p) => now - p.t < 4000);
    for (const p of this.pings) {
      const k = ((now - p.t) % 1000) / 1000;
      g.strokeStyle = `rgba(255,211,107,${1 - k})`; g.lineWidth = 2.5 * f.dpr;
      g.beginPath(); g.arc(f.toX(p.x), f.toY(p.z), (4 + k * 10) * f.dpr, 0, Math.PI * 2); g.stroke();
    }
    // Player arrow.
    const px = f.toX(me.pos.x), py = f.toY(me.pos.z), a = me.yaw, L = 7 * f.dpr;
    g.save(); g.translate(px, py); g.rotate(a);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1 * f.dpr;
    g.beginPath(); g.moveTo(0, -L); g.lineTo(L * 0.6, L * 0.7); g.lineTo(0, L * 0.35); g.lineTo(-L * 0.6, L * 0.7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }
}
