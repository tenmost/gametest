// The two big buttons at the bottom of the lobby menu (FIND MATCH ONLINE / ENTER RAID), the search state on
// the online button, and the big MATCH FOUND countdown over the lobby (clicks go through it, so the stash
// still works while waiting).
import { MAX_ONLINE } from '../net/Online';
import { type Matchmaker } from '../net/Matchmaker';

const css = `
  .lb-nav { min-height: 0; }
  .lb-mm { margin-top: auto; display: flex; flex-direction: column; gap: 10px; }
  .lb-go { min-height: 64px; border-radius: 14px; border: 2px solid; color: #fff; font: 400 18px 'Lilita One', system-ui, sans-serif; letter-spacing: .05em; text-transform: uppercase; cursor: pointer; line-height: 1.1; padding: 8px 10px; text-shadow: 0 2px 0 rgba(0,0,0,.3); transition: transform .08s, filter .08s; }
  .lb-go:hover { filter: brightness(1.1); } .lb-go:active { transform: translateY(2px); }
  .lb-go.on { background: linear-gradient(#4fb0ff, #1f6fd6); border-color: #b5e2ff; box-shadow: 0 4px 0 #124a99, 0 8px 18px rgba(0,30,80,.35); }
  .lb-go.off { background: linear-gradient(#6fd34a, #2fa83a); border-color: #c4f5a6; box-shadow: 0 4px 0 #1d6e25, 0 8px 18px rgba(0,60,10,.3); }
  .lb-go.wait { background: linear-gradient(#2a6cc0, #163f78); border-color: #5aa0e6; box-shadow: 0 4px 0 #0c2a55; animation: lbPulse 1.4s ease-in-out infinite; }
  .lb-go.found { background: linear-gradient(#ffb43a, #ff7a1a); border-color: #ffe08a; box-shadow: 0 4px 0 #b9530c; }
  .lb-go small { display: block; font: 700 11px system-ui, sans-serif; letter-spacing: .02em; text-transform: uppercase; opacity: .9; margin-top: 3px; text-shadow: none; }
  .lb-go .x { display: block; font: 700 11px system-ui, sans-serif; margin-top: 4px; opacity: .9; text-decoration: underline; text-shadow: none; }
  .lb-mm .err { font: 700 11px system-ui, sans-serif; color: #fff; background: rgba(160,40,30,.85); border-radius: 8px; padding: 5px 8px; line-height: 1.3; }
  @keyframes lbPulse { 50% { box-shadow: 0 0 0 4px rgba(90,160,230,.25); } }
  @media (max-height: 520px), (max-width: 760px) { .lb-mm { gap: 6px; } .lb-go { min-height: 42px; font-size: 12px; padding: 4px 6px; border-radius: 10px; } .lb-go small { font-size: 8.5px; } }
  /* Match found: a slim bar over the lobby's top header (never over the stash / loadout), clicks go through. */
  #mmCount { position: fixed; left: 50%; top: max(6px, 1.2vh); transform: translateX(-50%); z-index: 70; pointer-events: none; display: none; align-items: center; gap: 12px;
    background: rgba(10,14,12,.92); border: 2px solid #ffd36b; border-radius: 10px; padding: 2px 14px; color: #fff; font-family: system-ui, sans-serif; box-shadow: 0 4px 18px rgba(0,0,0,.55); white-space: nowrap; }
  #mmCount.show { display: flex; }
  #mmCount .t { font: 900 15px system-ui, sans-serif; letter-spacing: .12em; color: #ffd36b; }
  #mmCount .n { font: 900 38px/1.05 system-ui, sans-serif; min-width: 1.3em; text-align: center; }
  #mmCount .n.hot { color: #ff6b4a; animation: mmBeat .5s ease-out infinite alternate; }
  #mmCount .p { font: 600 12px system-ui, sans-serif; color: #cfe3b8; }
  @keyframes mmBeat { to { transform: scale(1.12); } }
  @media (max-width: 700px), (max-height: 520px) { #mmCount { gap: 8px; padding: 1px 10px; } #mmCount .n { font-size: 28px; } #mmCount .t { font-size: 12px; } #mmCount .p { display: none; } }`;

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
      + `<div class="p">${m.members.length} / ${MAX_ONLINE} players${m.members.length < MAX_ONLINE ? ' · more can join' : ''}<br>get your gear ready</div>`;
  }
}
