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
    this.el.innerHTML = `<i>📜</i><div><b>Task progress</b>${esc}<small>Extract to confirm</small></div>`;
    this.el.classList.add('show');
    this.t = 3.2;
  }
}
