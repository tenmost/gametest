// The two big buttons at the bottom of the lobby menu (FIND MATCH ONLINE / ENTER RAID), the search state on
// the online button, and the big MATCH FOUND countdown over the lobby (clicks go through it, so the stash
// still works while waiting).
import { MAX_ONLINE } from '../net/Online';
import { type Matchmaker } from '../net/Matchmaker';
import { PARTY_MAX, type Party } from '../net/Party';

const css = `
  .lb-nav { min-height: 0; }
  .lb-mm { margin-top: auto; display: flex; flex-direction: column; gap: 10px; }
  .lb-go { min-height: 64px; border-radius: 14px; border: 2px solid; color: #fff; font: 400 18px 'Lilita One', system-ui, sans-serif; letter-spacing: .05em; text-transform: uppercase; cursor: pointer; line-height: 1.1; padding: 8px 10px; text-shadow: 0 2px 0 rgba(0,0,0,.3); transition: transform .08s, filter .08s; }
  .lb-go.start { min-height: 74px; font-size: 24px; background: linear-gradient(#ffb43a, #ff7a1a); border-color: #ffe08a; box-shadow: 0 5px 0 #b9530c, 0 10px 22px rgba(120,50,0,.4); }
  .lb-sw { display: grid; grid-template-columns: 1fr 1fr; padding: 3px; gap: 3px; border-radius: 12px; background: rgba(16,11,7,.75); border: 2px solid #b98c4c; }
  .lb-sw button { min-height: 36px; border: 0; border-radius: 9px; background: transparent; color: #d9c7a5; font: 400 16px 'Lilita One', system-ui, sans-serif; letter-spacing: .05em; text-transform: uppercase; cursor: pointer; }
  .lb-sw button.on { background: linear-gradient(#8a6436, #5a3e21); color: #ffe9b8; box-shadow: inset 0 0 0 2px #ffd98a; }
  .lb-go:hover { filter: brightness(1.1); } .lb-go:active { transform: translateY(2px); }
  .lb-go.on { background: linear-gradient(#7a5532, #4f3520); border-color: #d8aa64; box-shadow: 0 4px 0 #1e130a, 0 8px 18px rgba(20,10,0,.4); }
  .lb-go.off { background: linear-gradient(#6fd34a, #2fa83a); border-color: #c4f5a6; box-shadow: 0 4px 0 #1d6e25, 0 8px 18px rgba(0,60,10,.3); }
  .lb-go.wait { background: linear-gradient(#5a4129, #2c1f14); border-color: #b98c4c; box-shadow: 0 4px 0 #140d07; animation: lbPulse 1.4s ease-in-out infinite; }
  .lb-go.found { background: linear-gradient(#ffb43a, #ff7a1a); border-color: #ffe08a; box-shadow: 0 4px 0 #b9530c; }
  .lb-go small { display: block; font: 700 12px system-ui, sans-serif; letter-spacing: .02em; text-transform: uppercase; opacity: .9; margin-top: 3px; text-shadow: none; }
  .lb-go .x { display: block; font: 700 12px system-ui, sans-serif; margin-top: 4px; opacity: .9; text-decoration: underline; text-shadow: none; }
  .lb-mm .err { font: 700 11px system-ui, sans-serif; color: #fff; background: rgba(160,40,30,.85); border-radius: 8px; padding: 5px 8px; line-height: 1.3; }
  .lb-mm .lowp { font: 700 12px system-ui, sans-serif; color: #2a1a06; background: #f2c25a; border: 1px solid #b98c4c; border-radius: 8px; padding: 6px 9px; line-height: 1.3; }
  .lb-pty { min-height: 44px; border-radius: 12px; border: 2px solid #b98c4c; background: linear-gradient(#5a3e21, #3a2817); color: #fbf0d8; font: 400 17px 'Lilita One', system-ui, sans-serif; letter-spacing: .04em; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 8px; position: relative; box-shadow: 0 3px 0 #140d07; }
  .lb-pty b { font: 800 13px system-ui; color: #2a1a06; background: #f2c25a; border-radius: 7px; padding: 1px 7px; }
  .lb-pty .dot { position: absolute; top: -5px; right: -5px; width: 16px; height: 16px; border-radius: 50%; background: #ff5a3c; border: 2px solid #fff; animation: lbPulse 1.2s infinite; }
  .lb-row { display: flex; gap: 6px; } .lb-row .lb-sw { flex: 1; } .lb-row .lb-pty { padding: 0 10px; } .lb-row .lb-pty .t { display: none; }
  .lb-pty-l { background: none; border: 0; color: #e9dcc2; font: 700 13px system-ui; text-decoration: underline; cursor: pointer; min-height: 32px; }
  @keyframes lbPulse { 50% { box-shadow: 0 0 0 4px rgba(230,182,96,.3); } }
  @media (max-height: 520px), (max-width: 760px) { .lb-mm { gap: 6px; } .lb-pty { min-height: 30px; font-size: 12px; } .lb-pty .t { display: none; } .lb-go.wait { min-height: 36px; } .lb-pty-l { min-height: 24px; font-size: 11px; } .lb-go { min-height: 42px; font-size: 12px; padding: 4px 6px; border-radius: 10px; } .lb-go small { font-size: 10px; } .lb-go.start { min-height: 46px; font-size: 14px; white-space: nowrap; } .lb-sw button { min-height: 28px; font-size: 12px; } html[lang="lv"] .lb-sw button { font-size: 10px; letter-spacing: 0; } }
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
  party: Party | null = null;
  /** v1.201.0: text while the leader's party-only raid is getting ready ('' = not starting). */
  partyWait = '';
  constructor(private mm: Matchmaker) {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'mmCount'; document.body.appendChild(this.el);
  }

  /** v1.170.2: ONE start button. A Solo / Online switch above it picks what START RAID does (saved per device). */
  static mode(): 'solo' | 'online' { try { return localStorage.getItem('ext_mode') === 'online' ? 'online' : 'solo'; } catch { return 'solo'; } }
  /** v1.200.0: 👥 Party button (always there; a red dot = an invite waits). */
  private partyBtn(): string {
    const p = this.party;
    if (!p) return '';
    const n = Math.max(1, p.members.length);
    return `<button class="lb-pty" data-act="party" title="Party">👥 <span class="t">${p.inParty ? 'Party' : 'Invite to party'}</span> <b>${n}/${PARTY_MAX}</b>${p.invites.length ? '<span class="dot"></span>' : ''}</button>`;
  }
  buttons(): string {
    const m = this.mm, p = this.party;
    if (p?.inParty && !p.isLeader) {
      // Party member: the leader starts; this shows what the leader's search is doing.
      const r = p.mirror, ln = p.leaderName();
      const leave = `<span class="x" data-act="party-leave">Leave party</span>`;
      if (!r || r.st === 'idle') return this.partyBtn() + `<button class="lb-go wait" data-act="party">👥 Leader: <span data-noi18n>${ln}</span><small>the leader starts the raid</small>${leave}</button>`;
      if (r.st === 'search') return this.partyBtn() + `<button class="lb-go wait" data-act="party">🔎 Searching ${fmt((Date.now() - r.since) / 1000)}<small>your party leader is looking for a raid</small>${leave}</button>`;
      return this.partyBtn() + `<button class="lb-go found" data-act="party">⚔ Match found · ${Math.ceil(r.left)}<small>${r.n} / ${MAX_ONLINE} players</small>${leave}</button>`;
    }
    if (m.state === 'idle' && p?.inParty) {
      // v1.201.0 (Dainis): the leader can start a raid with ONLY the party (no other players), or search for more.
      if (this.partyWait) return this.partyBtn() + `<button class="lb-go wait" data-act="party">⏳ ${this.partyWait}<small>party raid</small></button>`;
      return this.partyBtn() + `<button class="lb-go start" data-act="party-raid">▶ Party raid<small>only your party (${p.members.length})</small></button>`
        + `<button class="lb-go on" data-act="online">🔎 Party + others<small>find more players</small></button>${m.error ? `<div class="err">${m.error}</div>` : ''}`;
    }
    if (m.state === 'idle') {
      const md = MatchUI.mode(), on = md === 'online';
      return `<div class="lb-row"><div class="lb-sw"><button class="${on ? '' : 'on'}" data-act="mode" data-mode="solo">Solo</button><button class="${on ? 'on' : ''}" data-act="mode" data-mode="online">Online</button></div>${this.partyBtn()}</div>`
        + `<button class="lb-go start" data-act="${on ? 'online' : 'enter'}">▶ Start raid<small>${on ? 'find other players' : 'on your own'}</small></button>${m.error ? `<div class="err">${m.error}</div>` : ''}`;
    }
    if (m.state === 'search') {
      const t = (Date.now() - m.since) / 1000, n = Math.max(0, m.online - 1);
      return this.partyBtn() + `<button class="lb-go wait" data-act="cancel-online">🔎 Searching ${fmt(t)}<small>${n ? `${n} other player${n > 1 ? 's' : ''} online` : 'waiting for players…'}</small><span class="x">✕ Cancel</span></button>`
        + (m.low ? `<div class="lowp">⚠ Few players online right now — a raid can start with just 2.</div>` : '');
    }
    return `<button class="lb-go found" data-act="cancel-online">⚔ Match found · ${Math.ceil(m.left)}<small>${m.members.length} / ${MAX_ONLINE} players</small><span class="x">✕ Leave</span></button>`
        + (m.low && m.members.length < MAX_ONLINE ? `<div class="lowp">⚠ Few players online — waiting a little for more.</div>` : '');
  }

  /** Big countdown in the middle (only while a match is found and counting). */
  paint(visible: boolean) {
    const p = this.party, mir = p?.inParty && !p.isLeader ? p.mirror : null;
    const m = mir ? { state: mir.st, left: mir.left, members: { length: mir.n }, low: mir.low } : this.mm;
    const on = visible && (m.state === 'host' || m.state === 'match');
    this.el.classList.toggle('show', on);
    if (!on) return;
    const n = Math.ceil(m.left);
    this.el.innerHTML = `<div class="t">MATCH FOUND!</div><div class="n${n <= 3 ? ' hot' : ''}">${n > 0 ? n : 'GO'}</div>`
      + `<div class="p">${m.members.length} / ${MAX_ONLINE} players${m.members.length < MAX_ONLINE ? ' · more can join' : ''}<br>${m.low && m.members.length < MAX_ONLINE ? 'few players online right now' : 'get your gear ready'}</div>`;
  }
}
