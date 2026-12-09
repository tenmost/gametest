// SPECTATOR BAR (v1.203.0): after you die in a party raid you watch your friends who are still alive.
// Shows who you watch, the time left, ◀ ▶ to switch (also ← → / A D / Q E keys) and BACK TO CAMP.
// No free camera, no respawn. Big buttons for phones.
const css = `
  #spect { position: fixed; left: 50%; top: max(10px, 2vh); transform: translateX(-50%); z-index: 66; display: none; align-items: center; gap: 8px;
    padding: 8px 10px; border-radius: 14px; background: rgba(16,11,7,.86); border: 2px solid #b98c4c; box-shadow: 0 6px 20px rgba(0,0,0,.5); color: #fbf0d8; font-family: system-ui, sans-serif; }
  #spect.show { display: flex; }
  #spect .mid { min-width: 150px; text-align: center; }
  #spect .k { font: 700 11px system-ui; letter-spacing: .08em; text-transform: uppercase; color: #e6b660; }
  #spect .n { font: 400 22px 'Lilita One', system-ui, sans-serif; line-height: 1.1; max-width: 46vw; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #spect .tm { font: 700 13px system-ui; color: #d9c7a5; }
  #spect button { min-width: 48px; min-height: 48px; border-radius: 11px; border: 2px solid #d8aa64; background: linear-gradient(#7a5532, #4f3520); color: #fbf0d8; font: 400 20px 'Lilita One', system-ui, sans-serif; cursor: pointer; }
  #spect button.out { font-size: 15px; padding: 0 12px; border-color: #ffe08a; background: linear-gradient(#ffb43a, #ff7a1a); color: #fff; }
  #spect button:disabled { opacity: .4; }
  #spectDim { position: fixed; inset: 0; z-index: 4; pointer-events: none; display: none; box-shadow: inset 0 0 160px rgba(0,0,0,.75); }
  #spectDim.show { display: block; }
  /* while spectating our own HUD (weapon, ammo, crosshair, bag, prompts, raid timer under the bar) is hidden */
  body.spectating #cross, body.spectating #ammo, body.spectating #draw, body.spectating #status, body.spectating #prompt, body.spectating #lootcard,
  body.spectating #carried, body.spectating #bagBtn, body.spectating #chatBtn, body.spectating #padBtn, body.spectating #raidtimer, body.spectating .hud-bar,
  body.spectating #exbar, body.spectating #hitmark, body.spectating #pcHint { display: none !important; }
  @media (max-width: 700px), (max-height: 520px) { #spect { gap: 6px; padding: 6px 8px; } #spect .n { font-size: 17px; } #spect button { min-width: 44px; min-height: 44px; } #spect button.out { font-size: 13px; } }`;

export class SpectateBar {
  private el: HTMLDivElement;
  private dim: HTMLDivElement;
  onPrev: () => void = () => {};
  onNext: () => void = () => {};
  onLeave: () => void = () => {};
  constructor() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.dim = document.createElement('div'); this.dim.id = 'spectDim'; document.body.appendChild(this.dim);
    this.el = document.createElement('div'); this.el.id = 'spect'; document.body.appendChild(this.el);
    this.el.innerHTML = `<button data-s="prev" aria-label="Previous">◀</button><div class="mid"><div class="k">👁 Spectating</div><div class="n" data-noi18n></div><div class="tm"></div></div>`
      + `<button data-s="next" aria-label="Next">▶</button><button class="out" data-s="out">Back to camp</button>`;
    this.el.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
    this.el.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      if (b.dataset.s === 'prev') this.onPrev(); else if (b.dataset.s === 'next') this.onNext(); else this.onLeave();
    });
    window.addEventListener('keydown', (e) => {
      if (!this.open || e.repeat) return;
      if (['ArrowLeft', 'KeyA', 'KeyQ'].includes(e.code)) this.onPrev();
      else if (['ArrowRight', 'KeyD', 'KeyE'].includes(e.code)) this.onNext();
    });
  }
  get open() { return this.el.classList.contains('show'); }
  show(on: boolean) { this.el.classList.toggle('show', on); this.dim.classList.toggle('show', on); document.body.classList.toggle('spectating', on); }
  set(name: string, timeLeft: number, many: boolean) {
    (this.el.querySelector('.n') as HTMLElement).textContent = name;
    const s = Math.max(0, Math.ceil(timeLeft));
    (this.el.querySelector('.tm') as HTMLElement).textContent = s > 86400 ? '' : `⏱ ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} left`; // v1.221.0: the main map has no clock
    for (const b of this.el.querySelectorAll<HTMLButtonElement>('[data-s="prev"],[data-s="next"]')) b.disabled = !many;
  }
}
