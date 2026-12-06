// North-up minimap of the whole map + the player's own extraction points and their status.
// Only exits this player may use are shown (other players' exits and activity are never drawn).
import type { BoxKind } from '../sim/mapData';
import type { ExtractInfo } from '../sim/extraction';
import { STATUS_LABEL } from '../sim/extraction';
import type { PlayerState, World } from '../sim/World';

const SOLID: BoxKind[] = ['building', 'house', 'wall', 'berm', 'extractWall', 'shipping', 'bunker'];
const STATUS_COLOR = { locked: '#9aa3ab', requirement: '#ffb347', available: '#3dff8a', extracting: '#5fd3ff' };

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stat: HTMLCanvasElement | null = null;
  private list: HTMLDivElement;
  private world: World | null = null;
  private me: PlayerState | null = null;
  private acc = 1;
  private lastList = '';

  constructor(host: HTMLElement, listHost: HTMLElement) {
    host.innerHTML = '';
    this.canvas = document.createElement('canvas');
    host.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d')!;
    this.list = document.createElement('div');
    this.list.id = 'exlist';
    listHost.appendChild(this.list);
  }

  setWorld(world: World, me: PlayerState) { this.world = world; this.me = me; this.stat = null; this.acc = 1; this.lastList = ''; }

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
    g.strokeStyle = 'rgba(130,130,115,0.9)'; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const r of m.roads) {
      g.lineWidth = Math.max(1, r.width * f.s); g.beginPath();
      r.pts.forEach(([x, z], i) => (i ? g.lineTo(f.toX(x), f.toY(z)) : g.moveTo(f.toX(x), f.toY(z))));
      g.stroke();
    }
    for (const a of m.areas) {
      g.fillStyle = a.tier === 'high' ? 'rgba(189,142,71,0.55)' : 'rgba(85,94,97,0.9)';
      g.fillRect(f.toX(a.min.x), f.toY(a.max.z), (a.max.x - a.min.x) * f.s, (a.max.z - a.min.z) * f.s);
    }
    g.fillStyle = 'rgba(175,175,160,0.9)';
    for (const b of m.boxes) if (SOLID.includes(b.kind) && b.max.y - b.min.y > 1.5)
      g.fillRect(f.toX(b.min.x), f.toY(b.max.z), Math.max(1, (b.max.x - b.min.x) * f.s), Math.max(1, (b.max.z - b.min.z) * f.s));
    this.stat = c;
  }

  update(dt: number) {
    const w = this.world, me = this.me;
    if (!w || !me) return;
    const infos = w.allowedExtracts(me).map((e) => w.extractInfo(me, e));
    this.updateList(infos);
    this.acc += dt;
    if (this.acc < 0.12) return; // ~8 fps is plenty for a minimap
    this.acc = 0;
    const f = this.fit();
    if (!this.stat) this.drawStatic(f);
    const g = this.ctx;
    g.clearRect(0, 0, f.W, f.H);
    g.drawImage(this.stat!, 0, 0);
    // Own extraction points with status colour.
    for (const i of infos) {
      const e = i.point, x = f.toX((e.min.x + e.max.x) / 2), y = f.toY((e.min.z + e.max.z) / 2), r = 7 * f.dpr;
      g.fillStyle = STATUS_COLOR[i.status]; g.strokeStyle = '#102010'; g.lineWidth = 1.5 * f.dpr;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#0b1a0b'; g.font = `800 ${9 * f.dpr}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(e.id, x, y + 0.5);
    }
    // Player arrow.
    const px = f.toX(me.pos.x), py = f.toY(me.pos.z), a = me.yaw, L = 7 * f.dpr;
    g.save(); g.translate(px, py); g.rotate(a);
    g.fillStyle = '#ffffff'; g.strokeStyle = '#000'; g.lineWidth = 1 * f.dpr;
    g.beginPath(); g.moveTo(0, -L); g.lineTo(L * 0.6, L * 0.7); g.lineTo(0, L * 0.35); g.lineTo(-L * 0.6, L * 0.7); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  private updateList(infos: ExtractInfo[]) {
    const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.ceil(s % 60) === 60 ? 59 : Math.ceil(s % 60)).padStart(2, '0')}`;
    const rows = infos.map((i) => {
      let st: string = STATUS_LABEL[i.status];
      if (i.status === 'locked') st += ` ${fmt(i.opensIn)}`;
      if (i.status === 'requirement') st = i.missing.join(', ') + ' required';
      if (i.status === 'extracting') st += ` ${Math.ceil(i.remaining)}s`;
      return `<div class="exrow ${i.status}"><b>${i.point.id}</b><span>${i.type.label}</span><em>${st}</em></div>`;
    }).join('');
    if (rows !== this.lastList) { this.lastList = rows; this.list.innerHTML = rows; }
  }
}
