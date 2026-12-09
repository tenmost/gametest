// Raid loading + return screens (v1.161.0, Dainis's "Entering Raid" reference picture).
// ENTERING RAID: four illustrated tips (LOOT · FIND CLUES (coming soon) · EXTRACT · STAY ALERT) and a REAL loading bar —
// main.ts reports each loading step with set(progress, status). Shown at least 3 s; it waits longer when the raid isn't ready.
// RETURNING: "EXTRACTION SUCCESSFUL — Returning to Stash…" while the loot + task progress are saved.
const ART = 'loading/'; // extraction-raid/loading/*.jpg (panels cut from Dainis's picture)
const PANELS: { img: string; title: string; text: string; icon: string; soon?: boolean }[] = [
  { img: 'loot', title: 'LOOT', icon: '📦', text: 'Search abandoned buildings and containers for valuable weapons, armour and equipment.' },
  { img: 'clues', title: 'FIND CLUES', icon: '🗝️', soon: true, text: 'Discover mysterious documents, keys and hidden dungeon entrances.' },
  { img: 'extract', title: 'SAVE & EXIT', icon: '💾', text: 'Esc → Save & exit when you are out of a fight: next time you carry on right there.' },
  { img: 'alert', title: 'STAY ALERT', icon: '🎯', text: 'Fight hostile enemies, explore carefully and survive dangerous encounters.' },
];
export const MIN_LOADING_MS = 3000;

export class RaidLoading {
  readonly el: HTMLDivElement;
  private bar: HTMLElement; private pct: HTMLElement; private stat: HTMLElement; private go: HTMLElement;
  private shown = 0; private target = 0; private raf = 0; private t0 = 0;
  private onGo: (() => void) | null = null; private outT = 0;

  constructor() {
    const el = (this.el = document.createElement('div'));
    el.id = 'raidLoad';
    el.innerHTML = `
      <div class="rl-bg"></div>
      <img class="rl-logo" src="logo-s.webp?v=3" alt="Fallscar">
      <div class="rl-wrap">
        <h1 class="rl-title rl-in"><span>ENTERING</span> <b>RAID</b></h1>
        <h1 class="rl-title rl-rt"><span>EXTRACTION</span> <b>SUCCESSFUL</b></h1>
        <div class="rl-sub">Returning to Stash…</div>
        <h1 class="rl-title rl-dgt"><span></span> <b></b></h1>
        <div class="rl-dgw"><div class="rl-dgpic" style="background-image:url('${ART}factory.jpg?v=1')"></div><p class="rl-tag"></p><span class="rl-diff"></span></div>
        <div class="rl-panels">${PANELS.map((p) => `
          <div class="rl-card${p.soon ? ' soon' : ''}">
            <div class="rl-pic" style="background-image:url('${ART}${p.img}.jpg?v=1')"></div>
            <div class="rl-txt"><h2><i>${p.icon}</i>${p.title}</h2><p>${p.text}</p>${p.soon ? '<span class="rl-soon">COMING SOON</span>' : ''}</div>
          </div>`).join('')}
        </div>
        <div class="rl-foot">
          <div class="rl-bar"><i></i><em></em></div>
          <div class="rl-line"><span class="rl-stat">Preparing…</span><b class="rl-pct">0%</b></div>
          <button class="rl-go" type="button">▶ START RAID<small>Click or tap anywhere</small></button>
        </div>
      </div>`;
    document.body.appendChild(el);
    this.bar = el.querySelector('.rl-bar i')!; this.pct = el.querySelector('.rl-pct')!;
    this.stat = el.querySelector('.rl-stat')!; this.go = el.querySelector('.rl-go')!;
    const fire = (e: Event) => { if (!this.onGo) return; e.preventDefault(); const f = this.onGo; this.onGo = null; f(); };
    el.addEventListener('pointerup', fire);
    window.addEventListener('keydown', (e) => { if (this.onGo && ['Enter', 'Space'].includes(e.code)) fire(e); });
  }

  get visible() { return this.el.classList.contains('show'); }

  /** Open the screen (0 %). */
  show() {
    clearTimeout(this.outT);
    this.el.classList.remove('ready', 'out', 'ret', 'dg');
    this.el.classList.add('show');
    this.shown = 0; this.target = 0; this.t0 = performance.now(); this.onGo = null;
    this.set(0, 'Preparing your raid…');
    cancelAnimationFrame(this.raf);
    const tick = () => {
      // The bar follows the REAL progress smoothly; it never runs ahead of it.
      this.shown += (this.target - this.shown) * 0.12;
      if (this.target - this.shown < 0.002) this.shown = this.target;
      this.bar.style.width = `${(this.shown * 100).toFixed(1)}%`;
      this.pct.textContent = `${Math.floor(this.shown * 100)}%`;
      if (this.visible) this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }
  /** Real progress 0–1 + what is happening now. */
  set(p: number, status?: string) {
    this.target = Math.max(this.target, Math.min(1, p));
    if (status) this.stat.textContent = status;
  }
  /** Wait until at least MIN_LOADING_MS have passed since show() and the bar has caught up. */
  async minTime(ms = MIN_LOADING_MS) {
    const left = ms - (performance.now() - this.t0);
    if (left > 0) await new Promise((r) => setTimeout(r, left));
    while (this.shown < this.target - 0.01) await new Promise((r) => requestAnimationFrame(r));
  }
  /** Solo: everything is ready — show START RAID and wait for the click / tap (mouse lock + full screen need it). */
  ready(): Promise<void> {
    this.set(1, 'Ready!');
    this.el.classList.add('ready');
    return new Promise((res) => { this.onGo = res; });
  }
  /** Fade out. */
  hide() {
    if (!this.visible) return;
    this.onGo = null;
    this.el.classList.add('out');
    this.outT = window.setTimeout(() => { this.el.classList.remove('show', 'out', 'ready', 'ret', 'dg'); cancelAnimationFrame(this.raf); }, 350);
  }

  /** Dungeon transfer (v1.162.0): its own title, a picture and the dungeon's goal line. */
  showDungeon(name: string, tagline: string, pic = 'factory', diff = '', diffCol = '#f0a030') {
    this.show();
    const pe = this.el.querySelector('.rl-dgpic') as HTMLElement;
    pe.style.backgroundImage = `url('${ART}${pic}.jpg?v=1')`;
    pe.classList.toggle('wide', pic === 'sewers'); // v1.165.0: the sewer picture is a wide banner
    pe.classList.toggle('w32', pic === 'freezer'); // v1.175.0: the freezer picture is 3:2
    this.el.classList.add('dg');
    const w = name.toUpperCase().split(' '), last = w.pop() ?? '';
    this.el.querySelector('.rl-dgt span')!.textContent = w.join(' ');
    this.el.querySelector('.rl-dgt b')!.textContent = last;
    this.el.querySelector('.rl-tag')!.textContent = tagline;
    const de = this.el.querySelector('.rl-diff') as HTMLElement;
    de.textContent = diff ? `Difficulty: ${diff}` : ''; de.style.background = diffCol; de.style.display = diff ? '' : 'none';
    this.set(0.03, 'Leaving the district…');
  }

  /** Extraction: "EXTRACTION SUCCESSFUL — Returning to Stash…" with a save bar. */
  showReturn() {
    this.show();
    this.el.classList.add('ret');
    this.set(0.05, 'Saving your equipment…');
  }
}
