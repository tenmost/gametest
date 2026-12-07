// PLAY ONLINE window (over the lobby): create a raid room or join one with a code / ?join=CODE link,
// see who is in, the host presses START RAID. Everyone uses their own stash and loadout.
import { MAX_ONLINE, OnlineRoom, cleanCode, newCode } from '../net/Online';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export class OnlinePanel {
  el: HTMLDivElement;
  visible = false;
  private msg = '';
  private busy = false;
  onStart: () => void = () => {};

  constructor(private room: OnlineRoom) {
    const st = document.createElement('style');
    st.textContent = `
      #onl { position: fixed; inset: 0; z-index: 60; display: none; align-items: center; justify-content: center; background: rgba(0,0,0,.55); font: 14px system-ui, sans-serif; color: #e8eee4; }
      #onl.show { display: flex; }
      #onl .box { width: min(440px, 94vw); max-height: 94vh; overflow: auto; background: #1b2120; border: 1px solid #4b5a45; border-radius: 10px; padding: 16px 18px; box-shadow: 0 10px 40px rgba(0,0,0,.6); position: relative; }
      #onl h2 { margin: 0 0 4px; font-size: 20px; letter-spacing: .04em; }
      #onl .sub { color: #9fb09a; font-size: 12.5px; margin-bottom: 12px; line-height: 1.4; }
      #onl button { border: 0; border-radius: 7px; padding: 10px 14px; font: 700 14px system-ui, sans-serif; cursor: pointer; background: #3a4640; color: #fff; }
      #onl button.go { background: #6b8150; } #onl button.go:hover { background: #7a925d; }
      #onl button:disabled { opacity: .5; cursor: default; }
      #onl .x { position: absolute; top: 8px; right: 8px; background: transparent; font-size: 18px; padding: 4px 9px; }
      #onl .row { display: flex; gap: 8px; margin: 8px 0; }
      #onl input { flex: 1; min-width: 0; padding: 10px; border-radius: 7px; border: 1px solid #4b5a45; background: #111614; color: #fff; font: 700 18px ui-monospace, monospace; letter-spacing: .25em; text-transform: uppercase; }
      #onl .code { font: 800 30px ui-monospace, monospace; letter-spacing: .3em; color: #ffd36b; margin: 4px 0; }
      #onl ul { list-style: none; padding: 0; margin: 8px 0; }
      #onl li { padding: 7px 10px; background: #232b29; border-radius: 6px; margin-bottom: 5px; display: flex; justify-content: space-between; }
      #onl li em { font-style: normal; color: #9fb09a; font-size: 12px; }
      #onl .msg { color: #ffb36b; min-height: 18px; margin: 6px 0; font-size: 13px; }
      .lb-online { grid-column: 1 / -1; min-height: 44px; border: 1px solid #6b8150; border-radius: 8px; background: rgba(107,129,80,.15); color: #d6e9c0; font: 800 15px system-ui, sans-serif; letter-spacing: .06em; text-transform: uppercase; cursor: pointer; }
      .lb-online:hover { background: rgba(107,129,80,.32); }
      #onl .big { width: 100%; padding: 13px; font-size: 16px; letter-spacing: .06em; text-transform: uppercase; }`;
    document.head.appendChild(st);
    this.el = document.createElement('div');
    this.el.id = 'onl';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') this.joinTyped(); });
    room.onChange = () => { if (this.visible) this.render(); };
  }

  show(msg = '') { this.msg = msg; this.visible = true; this.el.classList.add('show'); this.render(); }
  hide() { this.visible = false; this.el.classList.remove('show'); }
  note(m: string) { this.msg = m; if (this.visible) this.render(); }

  link() { return `${location.origin}${location.pathname.replace(/game\.html$/, '')}?join=${this.room.code}`; }

  async join(code: string, host: boolean) {
    this.busy = true; this.msg = host ? 'Creating the raid…' : 'Joining…'; this.render();
    const err = await this.room.join(code, host);
    this.busy = false; this.msg = err ?? ''; this.render();
  }

  private joinTyped() {
    const v = cleanCode((this.el.querySelector('input') as HTMLInputElement)?.value ?? '');
    if (v.length !== 5) { this.note('Type the 5-letter code from your friend'); return; }
    this.join(v, false);
  }

  private render() {
    const r = this.room;
    let body: string;
    if (!r.connected) {
      body = `
        <h2>Play online</h2>
        <div class="sub">Test version: raid together with friends (up to ${MAX_ONLINE}). Everyone brings their own loadout and keeps only what they extract with.</div>
        <button class="go big" data-a="create" ${this.busy ? 'disabled' : ''}>Create a raid</button>
        <div class="sub" style="margin:14px 0 2px">…or join a friend's raid:</div>
        <div class="row"><input maxlength="5" placeholder="CODE" autocomplete="off" spellcheck="false"><button data-a="join" ${this.busy ? 'disabled' : ''}>Join</button></div>`;
    } else {
      const host = r.members.find((m) => m.host);
      const list = r.members.map((m) => `<li><span>${m.host ? '👑 ' : ''}${esc(m.name)}${m.key === r.key ? ' (you)' : ''}</span><em>${m.busy ? 'in a raid' : 'ready'}</em></li>`).join('');
      const others = r.members.filter((m) => m.key !== r.key).length;
      const inRaid = r.members.some((m) => m.busy && m.key !== r.key);
      body = `
        <h2>Raid room</h2>
        <div class="sub">Send the code or the link to your friend:</div>
        <div class="code">${r.code}</div>
        <div class="row"><button data-a="copy">🔗 Copy invite link</button></div>
        <ul>${list}</ul>
        ${r.host
          ? `<button class="go big" data-a="start" ${r.members.length > MAX_ONLINE || inRaid ? 'disabled' : ''}>Start raid${others ? ` (${others + 1} players)` : ' alone'}</button>
             <div class="sub" style="margin-top:8px">You are the host: the raid runs in your browser. Keep the game open until your friends are out, or the raid ends for them too.</div>`
          : `<div class="sub">${host ? `Waiting for ${esc(host.name)} to start the raid…` : 'The host left the room.'}</div>`}
        <div class="row"><button data-a="leave">Leave room</button></div>`;
    }
    this.el.innerHTML = `<div class="box"><button class="x" data-a="close" title="Close">✕</button>${body}<div class="msg">${esc(this.msg)}</div></div>`;
  }

  private click(e: MouseEvent) {
    const a = (e.target as HTMLElement).closest('[data-a]') as HTMLElement | null;
    if (e.target === this.el) { this.hide(); return; }
    if (!a) return;
    const act = a.dataset.a;
    if (act === 'close') this.hide();
    else if (act === 'create') this.join(newCode(), true);
    else if (act === 'join') this.joinTyped();
    else if (act === 'leave') { this.msg = ''; this.room.leave(); }
    else if (act === 'start') this.onStart();
    else if (act === 'copy') {
      const t = this.link();
      navigator.clipboard?.writeText(t).then(() => this.note('Link copied — send it to your friend'), () => this.note(t));
    }
  }
}
