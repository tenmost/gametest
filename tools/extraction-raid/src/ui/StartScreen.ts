// START SCREEN (v1.177.0, Dainis: "don't open the game until the music and everything is ready").
// Covers the page from the first moment: the lobby picture behind, the title, a real progress bar and the
// steps it waits for (account + profile, lobby picture, lobby music downloaded, the 3D character ready).
// Then a big ▶ TAP TO PLAY: browsers only allow sound after a tap, so that tap starts the music at once
// and opens the lobby (or the story intro first, on the first launch).
const CSS = `
#start { position: fixed; inset: 0; z-index: 400; display: grid; place-items: center; color: #fbf0d8; overflow: hidden;
  background: #120c07; font: 15px/1.3 system-ui, -apple-system, Segoe UI, Roboto, sans-serif; transition: opacity .45s ease; }
#start.out { opacity: 0; pointer-events: none; }
#start .st-bg { position: absolute; inset: -20px; background: #1d140c center 62% / cover no-repeat; filter: blur(6px) brightness(.45) saturate(1.1); }
#start .st-box { position: relative; width: min(520px, 88vw); text-align: center; }
#start .st-logo { display: block; width: min(520px, 88vw); max-height: 38vh; object-fit: contain; margin: 0 auto 6px; filter: drop-shadow(0 8px 18px rgba(0,0,0,.55)); }
#start h1 { margin: 0 0 4px; font: 400 clamp(34px, 7vmin, 64px)/1 'Lilita One', system-ui, sans-serif; letter-spacing: .03em;
  color: #ffd27a; text-shadow: 0 3px 0 #6b3d12, 0 8px 24px rgba(0,0,0,.6); }
#start .st-sub { margin: 0 0 22px; color: #e9dcc2; font-weight: 600; letter-spacing: .14em; text-transform: uppercase; font-size: 12px; }
#start .st-bar { height: 12px; border-radius: 99px; background: rgba(0,0,0,.55); border: 2px solid #b98c4c; overflow: hidden; }
#start .st-fill { height: 100%; width: 0; background: linear-gradient(90deg, #f0a43a, #ffd27a); transition: width .35s ease; }
#start .st-msg { margin-top: 10px; min-height: 1.3em; color: #e9dcc2; font-size: 14px; }
#start .st-go { margin-top: 18px; display: none; padding: 16px 40px; border-radius: 16px; border: 3px solid #fff3; cursor: pointer;
  background: linear-gradient(#ffb347, #e07a1e); color: #fff; font: 400 clamp(22px, 4.5vmin, 32px)/1 'Lilita One', system-ui, sans-serif;
  letter-spacing: .04em; text-shadow: 0 2px 0 #8a4410; box-shadow: 0 6px 0 #8a4410, 0 10px 30px rgba(0,0,0,.5); animation: stPulse 1.4s ease-in-out infinite; }
#start.ready .st-go { display: inline-block; }
#start.ready .st-bar, #start.ready .st-msg { display: none; }
#start .st-hint { margin-top: 14px; font-size: 12px; color: #d9c7a5; display: none; }
#start.ready .st-hint { display: block; }
@keyframes stPulse { 50% { transform: scale(1.05); } }
@media (prefers-reduced-motion: reduce) { #start .st-go { animation: none; } }
`;

export class StartScreen {
  readonly el: HTMLDivElement;
  private fill: HTMLElement;
  private msg: HTMLElement;
  private steps = new Map<string, number>(); // weight of each finished step
  private total = 0;
  private resolveTap!: () => void;
  /** Resolves on the TAP TO PLAY tap (inside that tap's event, so sound may start there). */
  readonly tapped: Promise<void>;
  onTap: () => void = () => {};

  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const small = Math.min(innerWidth, innerHeight * 16 / 9) <= 1000 || innerHeight <= 560;
    const el = document.createElement('div'); el.id = 'start';
    el.innerHTML = `<div class="st-bg" style="background-image:url('lobby-bg${small ? '-s' : ''}.jpg')"></div>
      <div class="st-box"><h1><img class="st-logo" src="logo.webp?v=1" alt="Extraction Raid"></h1><p class="st-sub">Loot · Fight · Get out alive</p>
        <div class="st-bar"><div class="st-fill"></div></div><div class="st-msg">Starting…</div>
        <button class="st-go" type="button">▶ TAP TO PLAY</button>
        <div class="st-hint">Sound on — the camp music starts when you tap</div></div>`;
    document.body.appendChild(el);
    this.el = el;
    this.fill = el.querySelector('.st-fill')!; this.msg = el.querySelector('.st-msg')!;
    this.tapped = new Promise((r) => { this.resolveTap = r; });
    const go = (e: Event) => { if (!el.classList.contains('ready')) return; e.preventDefault(); this.onTap(); this.resolveTap(); this.hide(); };
    el.querySelector('.st-go')!.addEventListener('click', go);
    window.addEventListener('keydown', (e) => { if (e.code === 'Enter' || e.code === 'Space') go(e); });
  }
  /** Register a step of `w` weight; the bar fills as they finish. */
  track<T>(label: string, p: Promise<T>, w = 1): Promise<T> {
    this.total += w;
    const done = () => { this.steps.set(label, w); this.paint(); };
    p.then(done, done);
    return p;
  }
  status(t: string) { this.msg.textContent = t; }
  private paint() {
    const got = [...this.steps.values()].reduce((a, b) => a + b, 0);
    this.fill.style.width = `${Math.round((got / Math.max(1, this.total)) * 100)}%`;
  }
  /** Tests / automation: no screen at all (the Playwright tests drive the lobby directly; ?start=1 forces it). */
  skip() { this.onTap(); this.resolveTap(); this.el.remove(); }
  ready() { this.fill.style.width = '100%'; setTimeout(() => this.el.classList.add('ready'), 250); }
  private hide() { this.el.classList.add('out'); setTimeout(() => this.el.remove(), 500); }
}

/** Wait until an image has loaded (or failed). */
export const loadImage = (src: string) => new Promise<void>((r) => { const i = new Image(); i.onload = i.onerror = () => r(); i.src = src; });
