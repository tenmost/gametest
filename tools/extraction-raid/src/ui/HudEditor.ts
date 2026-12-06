// Touch HUD editor: drag any control or the minimap to move it, drag the corner knob (or the slider) to
// resize, and set each control's opacity. Save / Cancel / Reset to default. Works on the REAL HUD elements
// (shown under a dim overlay), so what you see is exactly what you get in the raid. Nothing runs per frame:
// handles are only re-measured after a change.
import { ALPHA_MIN, HUD_ITEMS, type HudHooks, type HudId, type HudItem, type HudLayout, SIZE_MAX, SIZE_MIN, applyHudLayout, elOf } from './hudLayout';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class HudEditor {
  private root: HTMLDivElement;
  private handles = new Map<HudId, HTMLDivElement>();
  private draft: HudLayout = {};
  private original: HudLayout = {};
  private sel: HudId | null = null;
  private drag: { id: HudId; pid: number; mode: 'move' | 'size'; sx: number; sy: number; o: HudItem; d0: number } | null = null;
  private raf = 0;
  private onDone: (saved: HudLayout | null) => void = () => {};
  open = false;

  constructor(private hooks: HudHooks) {
    const r = (this.root = document.createElement('div'));
    r.id = 'hudEdit';
    r.innerHTML = `
      <div class="he-handles"></div>
      <div class="he-panel">
        <div class="he-title"><b>Customize controls</b><button class="he-dock" data-he="dock" aria-label="Move this panel">⇅</button></div>
        <p class="he-hint">Drag a control to move it. Drag its corner ◢ or use the slider to resize.</p>
        <div class="he-sel">
          <div class="he-name">Tap a control to change it</div>
          <label class="he-row"><span>Size</span><input type="range" min="${SIZE_MIN * 100}" max="${SIZE_MAX * 100}" step="5" data-he="s"><b class="he-sv"></b></label>
          <label class="he-row"><span>Opacity</span><input type="range" min="${ALPHA_MIN * 100}" max="100" step="5" data-he="a"><b class="he-av"></b></label>
          <button class="he-b small" data-he="one">Reset this control</button>
        </div>
        <div class="he-btns">
          <button class="he-b" data-he="reset">Reset to default</button>
          <button class="he-b" data-he="cancel">Cancel</button>
          <button class="he-b save" data-he="save">Save</button>
        </div>
      </div>`;
    document.body.appendChild(r);
    const layer = r.querySelector('.he-handles') as HTMLDivElement;
    for (const it of HUD_ITEMS) {
      const h = document.createElement('div');
      h.className = 'he-h';
      h.dataset.id = it.id;
      h.innerHTML = `<span class="he-l">${it.label}</span><span class="he-k" aria-hidden="true"></span>`;
      layer.appendChild(h);
      this.handles.set(it.id, h);
    }
    r.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    r.addEventListener('input', (e) => this.slider(e));
    window.addEventListener('resize', () => { if (this.open) this.refresh(); });
  }

  /** Open with the saved layout. onDone gets the new layout on Save, null on Cancel. */
  show(current: HudLayout, onDone: (saved: HudLayout | null) => void) {
    this.original = JSON.parse(JSON.stringify(current ?? {}));
    this.draft = JSON.parse(JSON.stringify(this.original));
    this.onDone = onDone;
    this.sel = null; this.drag = null; this.open = true;
    document.body.classList.add('hud-edit');
    this.root.classList.add('show');
    this.root.classList.remove('dock-top');
    applyHudLayout(this.draft, this.hooks);
    this.refresh();
  }

  private close(saved: HudLayout | null) {
    this.open = false;
    this.root.classList.remove('show');
    document.body.classList.remove('hud-edit');
    applyHudLayout(saved ?? this.original, this.hooks);
    this.onDone(saved);
  }

  /** Re-measure the real controls and place the handles over them (after layout settles). */
  private refresh() {
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(() => {
      for (const it of HUD_ITEMS) {
        const h = this.handles.get(it.id)!, el = elOf(it.id);
        const r = el?.getBoundingClientRect();
        if (!r || !r.width) { h.style.display = 'none'; continue; }
        h.style.display = '';
        h.style.left = `${r.left}px`; h.style.top = `${r.top}px`; h.style.width = `${r.width}px`; h.style.height = `${r.height}px`;
        h.classList.toggle('sel', this.sel === it.id);
        h.classList.toggle('custom', !!this.draft[it.id]);
      }
      this.paintPanel();
    });
  }

  private paintPanel() {
    const box = this.root.querySelector('.he-sel') as HTMLElement;
    box.classList.toggle('on', !!this.sel);
    const it = this.sel ? this.item(this.sel) : null;
    (this.root.querySelector('.he-name') as HTMLElement).textContent = this.sel ? HUD_ITEMS.find((h) => h.id === this.sel)!.label : 'Tap a control to change it';
    const s = this.root.querySelector('[data-he=s]') as HTMLInputElement, a = this.root.querySelector('[data-he=a]') as HTMLInputElement;
    s.disabled = a.disabled = !it;
    s.value = String(Math.round((it?.s ?? 1) * 100)); a.value = String(Math.round((it?.a ?? 1) * 100));
    (this.root.querySelector('.he-sv') as HTMLElement).textContent = `${s.value}%`;
    (this.root.querySelector('.he-av') as HTMLElement).textContent = `${a.value}%`;
  }

  /** The control's current settings; a default control is measured once so editing starts where it is. */
  private item(id: HudId): HudItem {
    const cur = this.draft[id];
    if (cur) return cur;
    const r = elOf(id)?.getBoundingClientRect();
    const W = window.innerWidth, H = window.innerHeight;
    return r ? { x: (r.left + r.width / 2) / W, y: (r.top + r.height / 2) / H, s: 1, a: 1 } : { x: 0.5, y: 0.5, s: 1, a: 1 };
  }

  private set(id: HudId, o: HudItem) {
    // Keep the whole control on screen.
    const r = elOf(id)?.getBoundingClientRect(), cur = this.item(id);
    const W = window.innerWidth, H = window.innerHeight;
    const k = cur.s ? o.s / cur.s : 1; // size after this change
    const hw = r ? (r.width * k) / 2 / W : 0, hh = r ? (r.height * k) / 2 / H : 0;
    o.s = clamp(o.s, SIZE_MIN, SIZE_MAX); o.a = clamp(o.a, ALPHA_MIN, 1);
    o.x = clamp(o.x, Math.min(0.5, hw), Math.max(0.5, 1 - hw)); o.y = clamp(o.y, Math.min(0.5, hh), Math.max(0.5, 1 - hh));
    this.draft[id] = o;
    applyHudLayout(this.draft, this.hooks);
    this.refresh();
  }

  private btn: { el: Element; pid: number } | null = null;

  private down(e: PointerEvent) {
    const t = e.target as HTMLElement;
    const b = t.closest('button[data-he]');
    if (b) { this.btn = { el: b, pid: e.pointerId }; return; } // buttons act on release (no click delay on touch)
    const h = t.closest('.he-h') as HTMLElement | null;
    if (!h) { if (!t.closest('.he-panel')) { this.sel = null; this.refresh(); } return; }
    e.preventDefault();
    const id = h.dataset.id as HudId;
    this.sel = id;
    const o = { ...this.item(id) };
    const W = window.innerWidth, H = window.innerHeight;
    const d0 = Math.max(12, Math.hypot(e.clientX - o.x * W, e.clientY - o.y * H));
    this.drag = { id, pid: e.pointerId, mode: t.closest('.he-k') ? 'size' : 'move', sx: e.clientX, sy: e.clientY, o, d0 };
    try { h.setPointerCapture(e.pointerId); } catch { /* ignore */ }
    this.refresh();
  }

  private move(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.pid) return;
    e.preventDefault();
    const W = window.innerWidth, H = window.innerHeight;
    if (d.mode === 'move') this.set(d.id, { ...d.o, x: d.o.x + (e.clientX - d.sx) / W, y: d.o.y + (e.clientY - d.sy) / H });
    else this.set(d.id, { ...d.o, s: d.o.s * Math.hypot(e.clientX - d.o.x * W, e.clientY - d.o.y * H) / d.d0 });
  }

  private up(e: PointerEvent) {
    if (this.drag && e.pointerId === this.drag.pid) this.drag = null;
    const b = this.btn;
    if (b && e.pointerId === b.pid) {
      this.btn = null;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('button[data-he]');
      if (this.open && over === b.el) this.press(b.el.getAttribute('data-he'));
    }
  }

  private slider(e: Event) {
    const t = e.target as HTMLInputElement, k = t.dataset.he;
    if (!this.sel || (k !== 's' && k !== 'a')) return;
    this.set(this.sel, { ...this.item(this.sel), [k]: +t.value / 100 });
  }

  private press(k: string | null) {
    if (k === 'save') this.close(Object.keys(this.draft).length ? this.draft : {});
    else if (k === 'cancel') this.close(null);
    else if (k === 'reset') { this.draft = {}; this.sel = null; applyHudLayout(this.draft, this.hooks); this.refresh(); }
    else if (k === 'one' && this.sel) { delete this.draft[this.sel]; applyHudLayout(this.draft, this.hooks); this.refresh(); }
    else if (k === 'dock') this.root.classList.toggle('dock-top');
  }
}
