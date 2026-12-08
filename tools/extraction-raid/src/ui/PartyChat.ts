// PARTY QUICK CHAT in a raid (v1.200.0): ready-made lines only (no typing — kids play this), seen only by your
// party. Computer: T opens the list, 1-8 picks a line. Touch: the 💬 button. A line also pings your spot on the
// party's minimap for a few seconds.
export const QUICK_LINES = ['👋 Hi!', '➡ Follow me', '🆘 Help me!', '⚠ Enemy here!', '🎁 Loot here', '🚪 Go to the exit', '✋ Wait for me', '👍 OK'];

const css = `
  #pcMenu { position: fixed; right: max(12px, 2vw); top: 50%; transform: translateY(-50%); z-index: 62; display: none; flex-direction: column; gap: 6px; pointer-events: auto; font-family: system-ui, sans-serif; }
  #pcMenu.show { display: flex; }
  #pcMenu button { min-width: 190px; min-height: 40px; text-align: left; padding: 6px 12px; border-radius: 10px; border: 2px solid #b98c4c; background: rgba(32,22,12,.9); color: #fbf0d8; font: 700 15px system-ui; cursor: pointer; }
  #pcMenu button b { display: inline-block; width: 20px; color: #e6b660; }
  body.touch #pcMenu button b { display: none; }
  #pcFeed { position: fixed; left: max(12px, 2vw); bottom: 34%; z-index: 61; display: flex; flex-direction: column; gap: 4px; pointer-events: none; font-family: system-ui, sans-serif; }
  #pcFeed div { padding: 5px 10px; border-radius: 9px; background: rgba(10,14,12,.78); border-left: 4px solid #7ddc4f; color: #fff; font: 700 14px system-ui; animation: pcIn .2s ease-out; max-width: 60vw; }
  #pcFeed div i { font-style: normal; color: #9fe07a; }
  #pcHint { position: fixed; right: max(12px, 2vw); bottom: 31%; z-index: 61; display: none; padding: 4px 9px; border-radius: 8px; background: rgba(10,14,12,.6); color: #e9dcc2; font: 700 12px system-ui; pointer-events: none; }
  #pcHint.show { display: block; }
  body.touch #pcHint { display: none; }
  @keyframes pcIn { from { opacity: 0; transform: translateX(-12px); } }
  @media (max-height: 520px) { #pcMenu button { min-height: 32px; font-size: 13px; padding: 3px 10px; } #pcMenu { gap: 4px; } #pcFeed { bottom: 40%; } }`;

export class PartyChat {
  private menu: HTMLDivElement;
  private feed: HTMLDivElement;
  private hint: HTMLDivElement;
  private btn: HTMLElement | null;
  private on = false;
  private last = 0;
  /** Send line i (the raid sends it to the room). */
  onSend: (i: number) => void = () => {};
  constructor() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.menu = document.createElement('div'); this.menu.id = 'pcMenu';
    this.menu.innerHTML = QUICK_LINES.map((l, i) => `<button data-i="${i}"><b>${i + 1}</b>${l}</button>`).join('');
    this.feed = document.createElement('div'); this.feed.id = 'pcFeed';
    this.hint = document.createElement('div'); this.hint.id = 'pcHint'; this.hint.textContent = 'T · party chat';
    document.body.append(this.menu, this.feed, this.hint);
    this.menu.addEventListener('pointerup', (e) => { const b = (e.target as HTMLElement).closest('button'); if (b) { e.preventDefault(); this.pick(+b.dataset.i!); } });
    this.btn = document.getElementById('chatBtn');
    this.btn?.addEventListener('pointerup', (e) => { e.preventDefault(); e.stopPropagation(); if (this.on) this.toggle(); });
    // Capture phase on document: runs before the game's own key handlers, so 1-8 pick a line instead of the hotbar.
    document.addEventListener('keydown', (e) => {
      if (!this.on || e.repeat) return;
      if (e.code === 'KeyT') { e.stopPropagation(); this.toggle(); return; }
      if (!this.open) return;
      const n = /^Digit([1-8])$/.exec(e.code);
      if (n) { e.stopPropagation(); e.preventDefault(); this.pick(+n[1] - 1); }
      else if (e.code === 'Escape') { e.stopPropagation(); this.toggle(false); }
    }, true);
  }
  get open() { return this.menu.classList.contains('show'); }
  /** Party chat is only there when you have party members in this raid. */
  enable(on: boolean) {
    this.on = on;
    if (!on) { this.toggle(false); this.feed.innerHTML = ''; }
    this.hint.classList.toggle('show', on);
    this.btn?.classList.toggle('hide', !on);
  }
  toggle(open = !this.open) { this.menu.classList.toggle('show', this.on && open); }
  private pick(i: number) {
    this.toggle(false);
    const now = performance.now();
    if (now - this.last < 1500 || !QUICK_LINES[i]) return; // no spamming
    this.last = now;
    this.onSend(i);
  }
  /** Show a line in the feed (yours or a party member's). */
  show(name: string, i: number) {
    const line = QUICK_LINES[i];
    if (!line || !this.on) return;
    const d = document.createElement('div');
    d.innerHTML = `<i data-noi18n></i>: <span></span>`;
    d.querySelector('i')!.textContent = name;
    d.querySelector('span')!.textContent = line;
    this.feed.appendChild(d);
    while (this.feed.children.length > 4) this.feed.firstElementChild!.remove();
    setTimeout(() => d.remove(), 6000);
  }
}
