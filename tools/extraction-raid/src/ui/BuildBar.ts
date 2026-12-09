// BUILD BAR (Dec 2026): shown while the build hammer is out (B, or the 🔨 button). A row of pieces (tap/click or the
// mouse wheel), wood → metal → brick with how much you carry (F), turn (R, for the ramp) and a status line that says what a
// click will do — or why it can't (red). When the hammer is put away only the small 🔨 button stays.
import { MATS, PIECES, costOf } from '../sim/building';

const SVG = (body: string) => `<svg viewBox="0 0 32 32" aria-hidden="true">${body}</svg>`;
const OL = 'stroke="#2a1c10" stroke-width="1.6" stroke-linejoin="round"';
/** Little drawn icons (one per piece), cheerful colours. */
const ICON: Record<string, string> = {
  found: SVG(`<path d="M4 20 L16 26 L28 20 L16 14 Z" fill="#c9b79a" ${OL}/><path d="M4 20 L4 23 L16 29 L16 26 Z" fill="#9c8a70" ${OL}/><path d="M28 20 L28 23 L16 29 L16 26 Z" fill="#b39f82" ${OL}/>`),
  wall: SVG(`<rect x="6" y="5" width="20" height="22" rx="2" fill="#e0a25a" ${OL}/><path d="M6 12 H26 M6 19 H26 M13 5 V12 M19 12 V19 M13 19 V27" stroke="#9a5f2a" stroke-width="1.4"/>`),
  doorway: SVG(`<path d="M6 27 V5 H26 V27 H20 V13 H12 V27 Z" fill="#e0a25a" ${OL}/>`),
  window: SVG(`<rect x="6" y="5" width="20" height="22" rx="2" fill="#e0a25a" ${OL}/><rect x="11" y="10" width="10" height="9" fill="#8fd3ff" ${OL}/>`),
  floor: SVG(`<path d="M3 15 L16 9 L29 15 L16 21 Z" fill="#d49a58" ${OL}/><path d="M9.5 12 L22.5 18 M16 9 L16 9" stroke="#9a5f2a" stroke-width="1.2"/><path d="M3 15 V18 L16 24 V21 Z" fill="#a8743c" ${OL}/><path d="M29 15 V18 L16 24 V21 Z" fill="#bf8648" ${OL}/>`),
  ramp: SVG(`<path d="M4 27 L28 27 L28 7 Z" fill="#e0a25a" ${OL}/><path d="M10 27 V22 M16 27 V17 M22 27 V12" stroke="#9a5f2a" stroke-width="1.3"/>`),
  door: SVG(`<rect x="9" y="4" width="14" height="24" rx="1.5" fill="#d66a4a" ${OL}/><circle cx="19.5" cy="16" r="1.6" fill="#ffd36a" stroke="#2a1c10" stroke-width="1"/>`),
  bench: SVG(`<rect x="3" y="11" width="26" height="5" rx="1" fill="#d99550" ${OL}/><path d="M6 16 V28 M26 16 V28" stroke="#2a1c10" stroke-width="4"/><path d="M6 16 V28 M26 16 V28" stroke="#9a5f2a" stroke-width="2"/><rect x="18" y="6" width="7" height="5" fill="#8fa3b5" ${OL}/><path d="M7 9 L14 9" stroke="#e0473a" stroke-width="3" stroke-linecap="round"/>`),
  matbox: SVG(`<rect x="4" y="9" width="24" height="17" rx="2" fill="#c98a4c" ${OL}/><path d="M4 14 H28" stroke="#2a1c10" stroke-width="1.6"/><rect x="11" y="17" width="10" height="5" fill="#6fd06a" ${OL}/>`),
  weapbox: SVG(`<rect x="2" y="12" width="28" height="11" rx="2" fill="#6f8a52" ${OL}/><path d="M9 12 V23 M23 12 V23" stroke="#c9d2b0" stroke-width="2"/><path d="M12 17.5 H20" stroke="#2a1c10" stroke-width="2"/>`),
  armcab: SVG(`<rect x="8" y="3" width="16" height="26" rx="2" fill="#5f88b8" ${OL}/><path d="M16 3 V29" stroke="#2a1c10" stroke-width="1.6"/><circle cx="14" cy="16" r="1.3" fill="#ffd36a"/><circle cx="18" cy="16" r="1.3" fill="#ffd36a"/>`),
  ammobox: SVG(`<rect x="6" y="12" width="20" height="14" rx="2" fill="#7c8a4a" ${OL}/><path d="M12 12 V8 H20 V12" fill="none" stroke="#2a1c10" stroke-width="2"/><rect x="6" y="17" width="20" height="3" fill="#e9dcc2"/>`),
  bed: SVG(`<rect x="2" y="18" width="28" height="6" rx="2" fill="#8fd6a6" ${OL}/><rect x="22" y="14" width="7" height="5" rx="2" fill="#fff3d6" ${OL}/><rect x="4" y="15" width="15" height="4" rx="1.5" fill="#9d97ff" ${OL}/>`),
  spikes: SVG(`<rect x="3" y="22" width="26" height="5" rx="1" fill="#9a5f2a" ${OL}/><path d="M6 22 L8 9 L10 22 M12 22 L14 7 L16 22 M18 22 L20 9 L22 22 M24 22 L26 10 L28 22" fill="#e0a25a" ${OL}/>`),
  barricade: SVG(`<path d="M7 28 V8 M25 28 V8" stroke="#2a1c10" stroke-width="4"/><path d="M7 28 V8 M25 28 V8" stroke="#9a5f2a" stroke-width="2"/><rect x="3" y="10" width="26" height="5" rx="1" fill="#e0a25a" ${OL}/><rect x="3" y="17" width="26" height="5" rx="1" fill="#d49a58" ${OL}/>`),
  sentry: SVG(`<path d="M16 17 V27 M8 28 H24" stroke="#2a1c10" stroke-width="4"/><path d="M16 17 V27 M8 28 H24" stroke="#9a5f2a" stroke-width="2"/><rect x="9" y="10" width="14" height="8" rx="2" fill="#6f8a52" ${OL}/><path d="M3 11 Q16 5 29 11" fill="none" stroke="#2a1c10" stroke-width="3"/><path d="M3 11 Q16 5 29 11" fill="none" stroke="#d99550" stroke-width="1.6"/><circle cx="16" cy="9" r="3" fill="#5fd3e0" ${OL}/>`),
  remove: SVG(`<path d="M8 8 L24 24 M24 8 L8 24" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M8 8 L24 24 M24 8 L8 24" stroke="#e0473a" stroke-width="3" stroke-linecap="round"/>`),
};
export const HAMMER_ICON = SVG(`<rect x="14" y="11" width="4.5" height="19" rx="2" fill="#d98a3c" ${OL}/><path d="M6 5 H22 L26 8 L22 11 H6 Z" fill="#9fb2c4" ${OL}/><rect x="5" y="4" width="5" height="8" rx="1" fill="#6d7f90" ${OL}/>`);

export class BuildBar {
  el: HTMLDivElement;
  private toggle: HTMLButtonElement;
  private round: HTMLButtonElement | null = null;
  private last = '';
  onPick: (i: number) => void = () => {};
  onMat: () => void = () => {};
  onTurn: () => void = () => {};
  onToggle: () => void = () => {};

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'buildBar';
    this.el.innerHTML = `<div class="bbStat"></div><div class="bbProg"><i></i></div><div class="bbRow">${PIECES.map((p, i) => `<button class="bbP" data-i="${i}" title="${p.name}">${ICON[p.k]}<span class="bbN">${p.name.split(' / ')[0]}</span><span class="bbC"></span></button>`).join('')}
      <span class="bbSep"></span><button class="bbM" data-mat="1"></button><button class="bbT" title="Turn (R)">↻</button></div><div class="bbKeys">Hold click: build · Wheel: piece · F: wood / metal / brick · R: turn the ramp · B: put the hammer away</div>`;
    document.body.appendChild(this.el);
    this.toggle = document.createElement('button');
    this.toggle.id = 'buildBtn';
    this.toggle.innerHTML = `${HAMMER_ICON}<span>Build</span><kbd>B</kbd>`;
    document.body.appendChild(this.toggle);
    const tap = (el: HTMLElement, f: (t: HTMLElement) => void) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); f(e.target as HTMLElement); });
    tap(this.el, (t) => {
      const b = t.closest('button') as HTMLElement | null;
      if (!b) return;
      if (b.dataset.i) this.onPick(+b.dataset.i);
      else if (b.dataset.mat) this.onMat();
      else if (b.classList.contains('bbT')) this.onTurn();
    });
    tap(this.toggle, () => this.onToggle());
    // touch: a round 🔨 next to full screen / buttons (the long button would sit under the touch buttons)
    this.round = document.getElementById('buildRound') as HTMLButtonElement | null;
    if (this.round) { this.round.innerHTML = HAMMER_ICON; tap(this.round, () => this.onToggle()); }
  }

  /** Every frame (cheap: only touches the DOM when something changed). */
  private placeT = 0;
  update(on: boolean, show: boolean, sel: [number, number, number], have: number[], status: { ok: boolean; text: string }, prog = 0, tool = '') {
    const pb = this.el.querySelector<HTMLElement>('.bbProg')!;
    pb.classList.toggle('on', on && show && prog > 0); (pb.firstElementChild as HTMLElement).style.width = `${Math.round(Math.min(1, prog) * 100)}%`;
    // the 🔨 button sits just left of the hotbar (wherever the hotbar is)
    if (show && --this.placeT <= 0) {
      this.placeT = 30;
      const hb = document.querySelector('.hud-bar') as HTMLElement | null, r = hb?.getBoundingClientRect();
      if (r && r.width) { const w = this.toggle.offsetWidth || 110; this.toggle.style.left = `${Math.min(innerWidth - w - 8, r.right + 10)}px`; void w; this.toggle.style.bottom = `${Math.max(8, innerHeight - r.bottom)}px`; this.toggle.style.height = `${Math.max(40, r.height)}px`; }
    }
    const key = JSON.stringify([on, show, sel, have, status, tool]);
    if (key === this.last) return;
    this.last = key;
    document.body.classList.toggle('building', on && show);
    this.toggle.style.display = show ? '' : 'none';
    this.toggle.classList.toggle('on', on);
    if (this.round) { this.round.classList.toggle('hide', !show); this.round.classList.toggle('on', on); }
    if (!on || !show) return;
    const m = sel[1], mat = MATS[m], n = have[m] ?? 0;
    this.el.querySelectorAll<HTMLElement>('.bbP').forEach((b, i) => {
      const k = PIECES[i].k, cost = k === 'remove' ? [] : costOf(k, mat.m);
      b.classList.toggle('on', i === sel[0]);
      b.classList.toggle('poor', cost.some(([it, c]) => { const mi = MATS.findIndex((x) => x.item === it); return mi >= 0 && c > (have[mi] ?? 0); }));
      b.querySelector('.bbC')!.textContent = cost.map(([, c]) => c).join('+');
    });
    const mb = this.el.querySelector<HTMLElement>('.bbM')!;
    mb.className = `bbM ${mat.m}`;
    mb.innerHTML = `<b>${mat.name}</b><i>${n}</i><small>${tool ? `🔧 ${tool} · ` : ''}${MATS.filter((_, i) => i !== m).map((x) => `${x.name}: ${have[MATS.indexOf(x)] ?? 0}`).join(' · ')}</small>`;
    const st = this.el.querySelector<HTMLElement>('.bbStat')!;
    st.textContent = status.text; st.classList.toggle('bad', !status.ok);
  }
}
