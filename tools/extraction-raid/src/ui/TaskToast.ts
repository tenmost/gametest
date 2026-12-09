// Small in-raid task notification (v1.158.0): "objective done — extract to confirm". Queued, one at a time.
const CSS = `
#taskToast { position: fixed; top: max(64px, calc(env(safe-area-inset-top) + 58px)); left: 50%; transform: translate(-50%, -12px); z-index: 30; pointer-events: none;
  display: flex; align-items: center; gap: 10px; max-width: min(460px, 88vw); padding: 8px 14px 8px 10px; border-radius: 12px;
  background: linear-gradient(#245fa8, #163f78); border: 2px solid #ffd36b; color: #fff; box-shadow: 0 4px 0 #0c2a55, 0 10px 22px rgba(0,0,0,.35);
  font: 700 13px/1.25 system-ui, sans-serif; opacity: 0; transition: opacity .25s, transform .25s; }
#taskToast.show { opacity: 1; transform: translate(-50%, 0); }
#taskToast i { flex: none; width: 30px; height: 30px; border-radius: 8px; background: linear-gradient(#ffb43a, #ff7a1a); display: grid; place-items: center; font-style: normal; font-size: 16px; }
#taskToast b { display: block; font: 400 12px 'Lilita One', system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; color: #ffd36b; }
#taskToast small { display: block; font-weight: 600; font-size: 11px; opacity: .8; }
body.in-lobby #taskToast { display: none; }
@media (max-height: 520px) { #taskToast { top: max(44px, calc(env(safe-area-inset-top) + 40px)); font-size: 11px; padding: 5px 10px 5px 7px; } #taskToast i { width: 22px; height: 22px; font-size: 12px; } }
`;

export class TaskToast {
  private el: HTMLDivElement;
  private queue: string[] = [];
  private t = 0;
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'taskToast'; document.body.appendChild(this.el);
  }
  push(lines: string[]) { this.queue.push(...lines); }
  clear() { this.queue = []; this.t = 0; this.el.classList.remove('show'); }
  update(dt: number) {
    if (this.t > 0) { this.t -= dt; if (this.t <= 0) this.el.classList.remove('show'); return; }
    if (this.t > -0.35) { this.t -= dt; return; } // short gap between notifications
    const m = this.queue.shift();
    if (!m) return;
    const esc = m.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    this.el.innerHTML = `<i>📜</i><div><b>Task progress</b>${esc}<small>Get back to camp to confirm</small></div>`;
    this.el.classList.add('show');
    this.t = 3.2;
  }
}

// ---- Task tracker (v1.173.0, Dainis: "show the task I'm on in the corner while I play, I forgot what I was doing") ----------
const CSS2 = `
#taskTrack { position: fixed; left: max(10px, env(safe-area-inset-left)); top: calc(max(6px, env(safe-area-inset-top)) + 62px); z-index: 12; display: none;
  width: min(250px, 40vw); background: rgba(24,16,9,.78); border: 2px solid #b98c4c; border-radius: 10px; padding: 7px 10px 8px; color: #fbf0d8;
  font: 600 13px/1.25 system-ui, sans-serif; box-shadow: 0 3px 0 rgba(0,0,0,.35); pointer-events: auto; cursor: pointer; user-select: none; }
#taskTrack.show { display: block; }
#taskTrack h4 { margin: 0; display: flex; align-items: center; gap: 6px; font: 400 15px 'Lilita One', system-ui, sans-serif; letter-spacing: .02em; color: #e6b660; }
#taskTrack h4 small { font: 700 10px system-ui, sans-serif; letter-spacing: .08em; color: #d9c7a5; text-transform: uppercase; }
#taskTrack h4 em { margin-left: auto; font-style: normal; font: 700 12px system-ui, sans-serif; color: #d9c7a5; }
#taskTrack .tt-n { margin-top: 1px; font: 400 14px 'Lilita One', system-ui, sans-serif; color: #fbf0d8; }
#taskTrack .tt-r { display: flex; gap: 7px; align-items: flex-start; margin-top: 4px; }
#taskTrack .tt-r i { flex: none; width: 15px; height: 15px; margin-top: 1px; border-radius: 4px; border: 1.5px solid #d9c7a5; font-style: normal; font-size: 11px; display: grid; place-items: center; }
#taskTrack .tt-r b { margin-left: auto; padding-left: 6px; color: #e6b660; white-space: nowrap; }
#taskTrack .tt-r.ok { color: #a9ef9a; } #taskTrack .tt-r.ok i { background: #3fbf5f; border-color: #3fbf5f; color: #fff; }
#taskTrack .tt-x { margin-top: 6px; padding: 3px 7px; border-radius: 6px; background: #2f7d3a; color: #fff; font-size: 12px; text-align: center; }
#taskTrack.mini .tt-b { display: none; }
#taskTrack.flash { animation: ttFlash .9s; }
@keyframes ttFlash { 0%,100% { border-color: #b98c4c; } 30% { border-color: #8ff07c; box-shadow: 0 0 14px #8ff07c; } }
body.in-lobby #taskTrack { display: none !important; }
@media (max-height: 520px), (max-width: 760px) { #taskTrack { width: min(200px, 36vw); font-size: 11px; padding: 5px 8px 6px; top: calc(max(4px, env(safe-area-inset-top)) + 44px); }
  #taskTrack h4 { font-size: 13px; } #taskTrack .tt-n { font-size: 12px; } #taskTrack .tt-r { margin-top: 2px; } }
`;

export type TaskView = { id: string; title: string; done: boolean; rows: { text: string; now: number; n: number; extract: boolean }[]; more?: string[] };

/** The active task, always on screen in the top-left corner during a raid; tap it to fold it to the title. */
export class TaskTracker {
  private el: HTMLDivElement;
  private last = '';
  private mini = false;
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS2; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'taskTrack'; this.el.className = 'hud'; document.body.appendChild(this.el);
    try { this.mini = localStorage.getItem('ext_tt_mini') === '1'; } catch { /* */ }
    this.el.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault();
      this.mini = !this.mini; this.el.classList.toggle('mini', this.mini);
      try { localStorage.setItem('ext_tt_mini', this.mini ? '1' : '0'); } catch { /* */ } });
  }
  /** v = null hides it (guests, all tasks done, lobby). `below` = an element it must stay under (dungeon tracker). */
  set(v: TaskView | null, below?: HTMLElement | null) {
    const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
    const key = v ? JSON.stringify(v) : '';
    if (key !== this.last) {
      const prev = this.last ? (JSON.parse(this.last) as TaskView) : null;
      this.last = key;
      this.el.classList.toggle('show', !!v);
      if (v) {
        const left = v.rows.filter((r) => !r.extract && r.now < r.n).length;
        this.el.innerHTML = `<h4><small>📜 Task</small><em>${v.done ? '✓' : `${left} to do`}</em></h4><div class="tt-n">${esc(v.title)}</div><div class="tt-b">${
          v.rows.map((r) => { const ok = !r.extract && r.now >= r.n;
            return `<div class="tt-r${ok ? ' ok' : ''}"><i>${ok ? '✓' : ''}</i><span>${esc(r.text)}</span>${r.n > 1 ? `<b>${Math.min(r.now, r.n)}/${r.n}</b>` : ''}</div>`; }).join('')}${
          v.done ? '<div class="tt-x">Get out alive to finish it!</div>' : ''}${
          v.more?.length ? `<div class="tt-x">Also moving: ${v.more.map(esc).join(', ')}</div>` : ''}</div>`;
        this.el.classList.toggle('mini', this.mini);
        if (prev && prev.id === v.id) { this.el.classList.remove('flash'); void this.el.offsetWidth; this.el.classList.add('flash'); }
      }
    }
    // stay under the dungeon tracker when it shows
    const r = below && below.offsetParent ? below.getBoundingClientRect() : null;
    this.el.style.top = r && r.height ? `${Math.round(r.bottom + 8)}px` : '';
  }
}
