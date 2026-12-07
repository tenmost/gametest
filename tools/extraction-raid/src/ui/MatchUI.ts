// The two big buttons at the bottom of the lobby menu (FIND MATCH ONLINE / ENTER RAID), the search state on
// the online button, and the big MATCH FOUND countdown over the lobby (clicks go through it, so the stash
// still works while waiting).
import { MAX_ONLINE } from '../net/Online';
import { type Matchmaker } from '../net/Matchmaker';

const css = `
  .lb-nav { min-height: 0; }
  .lb-mm { margin-top: auto; display: flex; flex-direction: column; gap: 8px; }
  .lb-go { min-height: 56px; border-radius: 8px; border: 0; color: #fff; font: 800 14px system-ui, sans-serif; letter-spacing: .05em; text-transform: uppercase; cursor: pointer; line-height: 1.15; padding: 6px 8px; }
  .lb-go.on { background: #3d6fa8; } .lb-go.on:hover { background: #4a80bd; }
  .lb-go.off { background: #6b8150; } .lb-go.off:hover { background: #7a925d; }
  .lb-go.wait { background: #24486f; border: 2px solid #5aa0e6; animation: lbPulse 1.4s ease-in-out infinite; }
  .lb-go.found { background: #b8862a; border: 2px solid #ffd36b; }
  .lb-go small { display: block; font: 600 11px system-ui, sans-serif; letter-spacing: 0; text-transform: none; opacity: .85; margin-top: 3px; }
  .lb-go .x { display: block; font: 700 11px system-ui, sans-serif; margin-top: 4px; opacity: .9; text-decoration: underline; }
  .lb-mm .err { font-size: 11px; color: #ffb36b; line-height: 1.3; }
  @keyframes lbPulse { 50% { box-shadow: 0 0 0 4px rgba(90,160,230,.25); } }
  @media (max-height: 520px) { .lb-go { min-height: 42px; font-size: 11px; } .lb-go small { font-size: 9.5px; } }
  #mmCount { position: fixed; left: 50%; top: 8%; transform: translateX(-50%); z-index: 70; pointer-events: none; display: none; text-align: center;
    background: rgba(10,14,12,.86); border: 2px solid #ffd36b; border-radius: 14px; padding: 10px 34px 14px; color: #fff; font-family: system-ui, sans-serif; box-shadow: 0 10px 40px rgba(0,0,0,.6); }
  #mmCount.show { display: block; }
  #mmCount .t { font: 900 22px system-ui, sans-serif; letter-spacing: .14em; color: #ffd36b; }
  #mmCount .n { font: 900 96px/1 system-ui, sans-serif; margin: 4px 0; text-shadow: 0 4px 0 rgba(0,0,0,.5); }
  #mmCount .n.hot { color: #ff6b4a; }
  #mmCount .p { font: 600 14px system-ui, sans-serif; color: #cfe3b8; }
  @media (max-height: 520px) { #mmCount .n { font-size: 60px; } #mmCount .t { font-size: 16px; } }`;

const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class MatchUI {
  private el: HTMLDivElement;
  constructor(private mm: Matchmaker) {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'mmCount'; document.body.appendChild(this.el);
  }

  buttons(): string {
    const m = this.mm;
    const offline = '<button class="lb-go off" data-act="enter">▶ Enter raid<small>offline, alone</small></button>';
    if (m.state === 'idle') {
      return `<button class="lb-go on" data-act="online">🌐 Find match online<small>raid with other players</small></button>${offline}${m.error ? `<div class="err">${m.error}</div>` : ''}`;
    }
    if (m.state === 'search') {
      const t = (Date.now() - m.since) / 1000, n = Math.max(0, m.online - 1);
      return `<button class="lb-go wait" data-act="cancel-online">🔎 Searching ${fmt(t)}<small>${n ? `${n} other player${n > 1 ? 's' : ''} online` : 'waiting for players…'}</small><span class="x">✕ Cancel</span></button>${offline}`;
    }
    return `<button class="lb-go found" data-act="cancel-online">⚔ Match found · ${Math.ceil(m.left)}<small>${m.members.length} / ${MAX_ONLINE} players</small><span class="x">✕ Leave</span></button>${offline}`;
  }

  /** Big countdown in the middle (only while a match is found and counting). */
  paint(visible: boolean) {
    const m = this.mm, on = visible && (m.state === 'host' || m.state === 'match');
    this.el.classList.toggle('show', on);
    if (!on) return;
    const n = Math.ceil(m.left);
    this.el.innerHTML = `<div class="t">MATCH FOUND!</div><div class="n${n <= 3 ? ' hot' : ''}">${n > 0 ? n : 'GO'}</div>`
      + `<div class="p">${m.members.length} player${m.members.length > 1 ? 's' : ''}${m.members.length < MAX_ONLINE ? ' · more can still join' : ' · full'} · raid starts when the countdown ends</div>`;
  }
}
