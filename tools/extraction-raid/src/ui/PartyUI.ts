// PARTY window + invite pop-up (v1.200.0; private since v1.203.0). Big buttons, works the same on phones and computers.
// The window shows your party, your private party CODE + invite link, a box to join a friend's party with their
// code, and your joyjoy.gg FRIENDS who are online (never strangers) with an Invite button; an invite to you pops
// up at the bottom with ✓ Join / ✕ No (it runs out after 25 s).
import { PARTY_MAX, type Party } from '../net/Party';

const css = `
  #partyPanel { position: fixed; inset: 0; z-index: 75; display: none; align-items: center; justify-content: center; background: rgba(8,5,2,.55); font-family: system-ui, sans-serif; }
  #partyPanel.show { display: flex; }
  #partyPanel .pp { width: min(480px, 94vw); max-height: 90vh; display: flex; flex-direction: column; background: linear-gradient(#3a2817f2, #20160ce8); border: 2px solid #b98c4c; border-radius: 16px; box-shadow: 0 8px 0 #140d07, 0 18px 40px rgba(0,0,0,.6); color: #fbf0d8; overflow: hidden; }
  #partyPanel .ph { display: flex; align-items: center; gap: 10px; padding: 12px 14px 8px; }
  #partyPanel .ph h2 { margin: 0; flex: 1; font: 400 24px 'Lilita One', system-ui, sans-serif; color: #e6b660; letter-spacing: .03em; }
  #partyPanel .x { width: 44px; height: 44px; border-radius: 50%; border: 2px solid #b98c4c; background: #4f3520; color: #fbf0d8; font: 800 20px system-ui; cursor: pointer; }
  #partyPanel .pb { overflow: auto; padding: 0 14px 14px; }
  #partyPanel h3 { margin: 12px 0 6px; font: 400 16px 'Lilita One', system-ui, sans-serif; color: #e6b660; letter-spacing: .04em; text-transform: uppercase; }
  #partyPanel .row { display: flex; align-items: center; gap: 10px; min-height: 52px; padding: 6px 8px 6px 12px; margin-bottom: 6px; border-radius: 11px; background: rgba(16,11,7,.7); border: 1px solid #6e5233; }
  #partyPanel .row.me { border-color: #e6b660; }
  #partyPanel .nm { flex: 1; min-width: 0; font: 800 16px system-ui, sans-serif; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  #partyPanel .lv { font: 800 13px system-ui; color: #2a1a06; background: #f2c25a; border-radius: 7px; padding: 2px 7px; }
  #partyPanel .st { display: block; font: 600 12px system-ui; color: #d9c7a5; margin-top: 2px; }
  #partyPanel .st.s { color: #9fe07a; } #partyPanel .st.r { color: #f29a6a; }
  #partyPanel .b { min-width: 92px; min-height: 44px; border-radius: 10px; border: 2px solid #c4f5a6; background: linear-gradient(#6fd34a, #2fa83a); color: #fff; font: 400 16px 'Lilita One', system-ui, sans-serif; letter-spacing: .03em; cursor: pointer; box-shadow: 0 3px 0 #1d6e25; }
  #partyPanel .b.w { border-color: #d8aa64; background: linear-gradient(#7a5532, #4f3520); box-shadow: 0 3px 0 #140d07; }
  #partyPanel .b.r { border-color: #ffb0a0; background: linear-gradient(#e0603e, #a8321c); box-shadow: 0 3px 0 #5e1a0c; }
  #partyPanel .b:disabled { opacity: .55; cursor: default; filter: grayscale(.4); }
  #partyPanel .note { font: 600 13px/1.4 system-ui; color: #d9c7a5; margin: 8px 2px 0; }
  #partyPanel .code { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; padding: 10px 12px; border-radius: 11px; background: rgba(16,11,7,.7); border: 1px solid #6e5233; }
  #partyPanel .code .c { font: 400 30px 'Lilita One', system-ui, sans-serif; letter-spacing: .14em; color: #ffd36b; flex: 1; min-width: 120px; user-select: all; }
  #partyPanel .join { display: flex; gap: 8px; }
  #partyPanel .join input { flex: 1; min-width: 0; min-height: 44px; border-radius: 10px; border: 2px solid #6e5233; background: #140d07; color: #fbf0d8; font: 400 22px 'Lilita One', system-ui, sans-serif; letter-spacing: .14em; text-transform: uppercase; padding: 0 12px; }
  #partyPanel .empty { font: 600 14px/1.4 system-ui; color: #e9dcc2; padding: 12px; border-radius: 10px; background: rgba(16,11,7,.5); }
  #partyInv { position: fixed; left: 50%; bottom: max(14px, 3vh); transform: translateX(-50%); z-index: 76; display: none; width: min(440px, 94vw); padding: 12px 14px; border-radius: 14px;
    background: linear-gradient(#3a2817f7, #20160cf2); border: 2px solid #ffd36b; box-shadow: 0 8px 26px rgba(0,0,0,.6); color: #fbf0d8; font-family: system-ui, sans-serif; }
  #partyInv.show { display: block; animation: piIn .25s ease-out; }
  #partyInv .t { font: 400 19px 'Lilita One', system-ui, sans-serif; color: #ffd36b; }
  #partyInv .s { font: 600 14px system-ui; margin: 3px 0 10px; color: #e9dcc2; }
  #partyInv .bb { display: flex; gap: 10px; }
  #partyInv button { flex: 1; min-height: 48px; border-radius: 11px; border: 2px solid #c4f5a6; background: linear-gradient(#6fd34a, #2fa83a); color: #fff; font: 400 19px 'Lilita One', system-ui, sans-serif; cursor: pointer; box-shadow: 0 3px 0 #1d6e25; }
  #partyInv button.no { flex: .6; border-color: #d8aa64; background: linear-gradient(#7a5532, #4f3520); box-shadow: 0 3px 0 #140d07; }
  #partyInv .bar { height: 4px; margin-top: 10px; border-radius: 3px; background: #ffd36b; transform-origin: left; }
  @keyframes piIn { from { transform: translate(-50%, 30px); opacity: 0; } }
  @media (max-height: 520px) { #partyPanel .pp { max-height: 96vh; } #partyPanel .ph { padding: 8px 12px 4px; } #partyPanel .row { min-height: 46px; } #partyInv { bottom: 8px; padding: 8px 12px; } #partyInv .s { margin-bottom: 6px; } #partyInv button { min-height: 42px; } }`;

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const ST: Record<string, [string, string]> = { camp: ['In the camp', ''], search: ['Getting ready', 's'], raid: ['In a raid', 'r'] };

export class PartyUI {
  private el: HTMLDivElement;
  private inv: HTMLDivElement;
  private key = '';
  private invKey = '';
  /** Before accepting an invite (stop searching etc.). */
  onAccept: () => void = () => {};
  constructor(private party: Party, private canShow: () => boolean) {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'partyPanel'; document.body.appendChild(this.el);
    this.inv = document.createElement('div'); this.inv.id = 'partyInv'; document.body.appendChild(this.inv);
    this.el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t === this.el) { this.close(); return; }
      const b = t.closest('[data-pa]') as HTMLElement | null;
      if (!b || (b as HTMLButtonElement).disabled) return;
      const k = b.dataset.k ?? '';
      if (b.dataset.pa === 'close') this.close();
      else if (b.dataset.pa === 'inv') party.invite(k);
      else if (b.dataset.pa === 'kick') party.kick(k);
      else if (b.dataset.pa === 'leave') party.leave();
      else if (b.dataset.pa === 'copy') this.copyLink(b);
      else if (b.dataset.pa === 'join') { const i = this.el.querySelector('#ppCode') as HTMLInputElement | null; if (i) { this.onAccept(); party.joinCode(i.value); } }
      this.paint(true);
    });
    this.inv.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest('button') as HTMLButtonElement | null;
      if (!b) return;
      const from = b.dataset.k ?? '';
      if (b.dataset.pa === 'yes') { this.onAccept(); party.accept(from); } else party.decline(from);
      this.paint(true);
    });
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).id === 'ppCode') { this.onAccept(); party.joinCode((e.target as HTMLInputElement).value); this.paint(true); } });
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.open) { e.stopPropagation(); this.close(); } }, true);
  }
  /** Logged in to joyjoy.gg (friends can be listed). */
  account = false;
  private async copyLink(b: HTMLElement) {
    const url = this.party.link();
    let ok = false;
    try { if ((navigator as any).share && document.body.classList.contains('touch')) { await (navigator as any).share({ title: 'Fallscar', text: 'Join my Fallscar party!', url }); ok = true; } } catch { /* cancelled */ }
    if (!ok) { try { await navigator.clipboard.writeText(url); ok = true; } catch { /* no clipboard */ } }
    b.textContent = ok ? '✓ Copied' : url;
  }
  get open() { return this.el.classList.contains('show'); }
  show() { this.el.classList.add('show'); this.key = ''; this.paint(true); }
  close() { this.el.classList.remove('show'); }

  /** Called often: redraws only when something changed. */
  paint(force = false) {
    const p = this.party, vis = this.canShow();
    if (!vis && this.open) this.close();
    // Invite pop-up
    const iv = vis ? p.invites[0] : undefined;
    this.inv.classList.toggle('show', !!iv);
    if (iv) {
      const k = iv.from + iv.at;
      if (k !== this.invKey) {
        this.invKey = k;
        this.inv.innerHTML = `<div class="t">👥 Party invite</div><div class="s"><b data-noi18n>${esc(iv.n)}</b> · Lv ${iv.lv} wants you in their party</div>`
          + `<div class="bb"><button data-pa="yes" data-k="${esc(iv.from)}">✓ Join</button><button class="no" data-pa="no" data-k="${esc(iv.from)}">✕ No</button></div><div class="bar"></div>`;
      }
      const bar = this.inv.querySelector('.bar') as HTMLElement | null;
      if (bar) bar.style.transform = `scaleX(${Math.max(0, 1 - (Date.now() - iv.at) / 25000)})`;
    } else this.invKey = '';
    if (!this.open) return;
    const me = p.me, lead = p.isLeader, full = p.members.length >= PARTY_MAX;
    const players = [...p.players].sort((a, b) => (a.st === 'raid' ? 1 : 0) - (b.st === 'raid' ? 1 : 0) || a.n.localeCompare(b.n));
    const key = JSON.stringify([p.members, p.leader, players, [...p.sent.keys()], lead, p.knocking, this.account]);
    if (!force && key === this.key) return;
    this.key = key;
    const mem = p.inParty ? p.members : [{ key: me, n: '', lv: 0 }];
    const memRows = p.inParty
      ? mem.map((m) => `<div class="row${m.key === me ? ' me' : ''}"><div class="nm">${m.key === p.leader ? '👑 ' : ''}<span data-noi18n>${esc(m.n)}</span>${m.key === me ? ' (you)' : ''}</div><span class="lv">Lv ${m.lv}</span>`
        + (lead && m.key !== me ? `<button class="b r" data-pa="kick" data-k="${esc(m.key)}">Remove</button>` : '') + `</div>`).join('')
        + `<button class="b w" data-pa="leave" style="width:100%">${lead ? 'End the party' : 'Leave party'}</button>`
      : `<div class="empty">You're on your own. Bring up to ${PARTY_MAX - 1} friends: give them your party code or invite link, or invite a joyjoy.gg friend below.</div>`;
    const rows = players.map((x) => {
      const inMine = p.members.some((m) => m.key === x.key);
      const [stTxt, stC] = x.pl && x.ps > 1 && !inMine ? [`In a party (${x.ps})`, ''] : ST[x.st];
      const sent = p.sent.has(x.key);
      const ok = p.canInvite(x.key) && !sent && !inMine;
      const label = inMine ? 'In party' : sent ? 'Invited…' : x.st === 'raid' ? 'Busy' : 'Invite';
      return `<div class="row"><div class="nm"><span data-noi18n>${esc(x.n)}</span><span class="st ${stC}">${stTxt}</span></div><span class="lv">Lv ${x.lv}</span>`
        + `<button class="b" data-pa="inv" data-k="${esc(x.key)}" ${ok ? '' : 'disabled'}>${label}</button></div>`;
    }).join('');
    const typed = (this.el.querySelector('#ppCode') as HTMLInputElement | null)?.value ?? '';
    const inv = lead && !full
      ? `<h3>Invite friends</h3><div class="code"><span class="c" data-noi18n>${p.code}</span><button class="b w" data-pa="copy">🔗 Copy invite link</button></div>`
        + `<p class="note">Your party code. A friend types it below on their screen (or opens your link) and joins your party.</p>` : '';
    const joinBox = !p.inParty
      ? `<h3>Join a friend's party</h3><div class="join"><input id="ppCode" maxlength="5" autocomplete="off" spellcheck="false" placeholder="CODE" value="${esc(typed)}"><button class="b" data-pa="join">Join</button></div>`
        + (p.knocking ? `<p class="note">Looking for party ${p.knocking}…</p>` : '') : '';
    this.el.innerHTML = `<div class="pp"><div class="ph"><h2>👥 Party ${Math.max(1, p.members.length)}/${PARTY_MAX}</h2><button class="x" data-pa="close" aria-label="Close">✕</button></div><div class="pb">`
      + `<h3>Your party</h3>${memRows}` + inv + joinBox
      + `<h3>Friends online (${players.length})</h3>`
      + (!p.connected ? `<div class="empty">Connecting…</div>` : !this.account ? `<div class="empty">Log in to joyjoy.gg to see your friends here. You can still play together with a party code.</div>`
        : rows || `<div class="empty">None of your joyjoy.gg friends are in the camp right now. Add friends in Settings → Profile, or share your party code.</div>`)
      + (!lead ? `<p class="note">Only the party leader can invite players.</p>` : full ? `<p class="note">Your party is full.</p>` : '')
      + `<p class="note">The leader presses START RAID — everyone in the party goes together. Friendly fire is off: you can't hurt each other.</p></div></div>`;
    const ip = this.el.querySelector('#ppCode') as HTMLInputElement | null;
    if (ip && typed) { ip.focus(); ip.setSelectionRange(typed.length, typed.length); }
  }
}
