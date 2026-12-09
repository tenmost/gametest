// MAIN MENU (v1.222.0, Dainis's picture): FALLSCAR logo, LOOT · BUILD · SURVIVE, PLAY / SETTINGS / ABOUT and the
// language flags top-right. PLAY opens the second screen: Continue Game (only with a saved world), New Game (Solo or
// Co-op), Join Friend, Back. It sits over the camp lobby (which stays underneath for tasks, gear and supplies).
import { LANGS, lang, setLang, type LangId } from '../i18n';
import { ago, daysLeft, type WorldList } from '../meta/worlds';

const CSS = `
#mainMenu{position:fixed;inset:0;z-index:58;display:none;align-items:center;justify-content:center;font-family:'Lilita One',system-ui,sans-serif;color:#fbf0d8;overflow:auto}
#mainMenu.show{display:flex}
#mainMenu .mm-bg{position:absolute;inset:0;background:#1d2a14 url(lobby-bg.jpg) center 62%/cover no-repeat}
#mainMenu .mm-bg::after{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 50% 45%,rgba(0,0,0,.05),rgba(0,0,0,.5) 75%)}
@media (max-width:1000px),(max-height:560px){#mainMenu .mm-bg{background-image:url(lobby-bg-s.jpg)}}
#mainMenu .mm-in{position:relative;display:flex;flex-direction:column;align-items:center;gap:clamp(8px,1.6vh,16px);padding:16px;width:min(560px,92vw)}
#mainMenu .mm-logo{width:min(520px,78vw);max-height:30vh;object-fit:contain;filter:drop-shadow(0 6px 14px rgba(0,0,0,.6))}
#mainMenu .mm-tag{font:800 clamp(14px,2.4vh,22px)/1 system-ui,sans-serif;letter-spacing:.35em;color:#fff;text-shadow:0 2px 6px rgba(0,0,0,.8);margin:-2px 0 clamp(6px,2vh,18px);text-align:center}
#mainMenu .mm-b{width:100%;display:flex;align-items:center;justify-content:center;gap:16px;border-radius:16px;cursor:pointer;font:inherit;letter-spacing:.03em;
  height:clamp(48px,8.5vh,78px);font-size:clamp(20px,3.6vh,34px);color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.45);
  background:linear-gradient(#4a3524,#2a1d13);border:3px solid #d9a85a;box-shadow:0 5px 0 #140d07,0 8px 18px rgba(0,0,0,.5),inset 0 2px 0 rgba(255,220,160,.25);transition:transform .08s,filter .12s}
#mainMenu .mm-b:hover{filter:brightness(1.12)}
#mainMenu .mm-b:active{transform:translateY(3px);box-shadow:0 2px 0 #140d07,0 4px 10px rgba(0,0,0,.5)}
#mainMenu .mm-b.main{height:clamp(56px,10.5vh,96px);font-size:clamp(26px,5vh,46px);background:linear-gradient(#ffb03a,#f07a12 55%,#d85e08);border-color:#ffe08a;box-shadow:0 6px 0 #8a3a06,0 10px 22px rgba(0,0,0,.5),0 0 22px rgba(255,170,40,.45),inset 0 3px 0 rgba(255,240,200,.5)}
#mainMenu .mm-b.ok{background:linear-gradient(#5fbf4a,#2f8a2c);border-color:#bff19a;box-shadow:0 5px 0 #1d4f1a,0 8px 18px rgba(0,0,0,.5),inset 0 2px 0 rgba(220,255,200,.4)}
#mainMenu .mm-b i{font-style:normal;font-size:.9em;width:1.2em;text-align:center}
#mainMenu .mm-b small{display:block;font:600 clamp(11px,1.6vh,14px)/1.2 system-ui,sans-serif;color:#ffe9c2;text-shadow:none;letter-spacing:0}
#mainMenu .mm-b .t{display:flex;flex-direction:column;align-items:flex-start}
#mainMenu .mm-b.main .t{align-items:center}
#mainMenu .mm-h{font-size:clamp(22px,4vh,36px);color:#e6b660;text-shadow:0 2px 0 #140d07,0 3px 8px rgba(0,0,0,.6);margin:0 0 4px}
#mainMenu .mm-row{display:flex;gap:12px;width:100%}
#mainMenu .mm-row .mm-b{flex:1}
#mainMenu .mm-note{font:600 clamp(12px,1.7vh,15px)/1.4 system-ui,sans-serif;color:#fbf0d8;text-align:center;background:rgba(20,13,7,.72);border:1px solid #b98c4c;border-radius:10px;padding:8px 12px}
#mainMenu .mm-about{font:500 clamp(13px,1.8vh,16px)/1.5 system-ui,sans-serif;background:linear-gradient(rgba(42,29,19,.95),rgba(26,18,11,.95));border:3px solid #d9a85a;border-radius:16px;padding:16px 20px;max-height:46vh;overflow:auto}
#mainMenu .mm-about b{color:#e6b660}
#mainMenu .mm-about p{margin:0 0 8px}
#mainMenu .mm-lang{position:absolute;top:14px;right:14px;display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:14px;background:rgba(26,18,11,.86);border:2px solid #b98c4c;z-index:1}
#mainMenu .mm-lang .g{font-size:22px;padding:0 4px}
#mainMenu .mm-lang button{display:flex;align-items:center;gap:6px;font:inherit;font-size:16px;color:#fbf0d8;background:transparent;border:2px solid transparent;border-radius:10px;padding:5px 10px;cursor:pointer}
#mainMenu .mm-lang button.on{border-color:#ffd36b;background:rgba(255,200,90,.12)}
#mainMenu .mm-lang button i{font-style:normal;font-size:20px;display:flex}#mainMenu .mm-lang button svg{display:block;border-radius:3px;box-shadow:0 0 0 1px rgba(0,0,0,.4)}
@media (max-height:520px){#mainMenu .mm-in{gap:6px;padding:8px}#mainMenu .mm-logo{max-height:24vh}#mainMenu .mm-tag{margin:0 0 4px}#mainMenu .mm-lang{top:6px;right:6px}#mainMenu .mm-lang button span{display:none}}
@media (max-width:560px){#mainMenu .mm-lang button span{display:none}}
#mainMenu{--or1:#ffb43a;--or2:#ff7a1a;--orS:#b9530c;--nvB:#b98c4c;--nvS:#140d07;--pg:linear-gradient(rgba(60,45,31,.95),rgba(33,24,16,.96));--cream:#fbf0d8;--brass:#e6b660;--fh:'Lilita One',system-ui,sans-serif}
#mainMenu .mm-in.set{width:min(1060px,96vw);flex-direction:row;align-items:stretch;justify-content:center;gap:clamp(12px,2vw,24px);max-height:calc(100vh - 20px);max-height:calc(100dvh - 20px)}
#mainMenu .mm-col{flex:none;width:clamp(230px,28vw,330px);display:flex;flex-direction:column;gap:clamp(6px,1.3vh,12px);justify-content:center}
#mainMenu .mm-col .mm-h{text-align:center}
#mainMenu .mm-col .mm-b{height:clamp(42px,7.2vh,64px);font-size:clamp(17px,2.8vh,26px);justify-content:flex-start;padding:0 16px}
#mainMenu .mm-col .mm-b.on{background:linear-gradient(#ffb03a,#f07a12 55%,#d85e08);border-color:#ffe08a;box-shadow:0 5px 0 #8a3a06,0 0 18px rgba(255,170,40,.4),inset 0 2px 0 rgba(255,240,200,.45)}
#mainMenu .mm-side{flex:1;min-width:0;max-width:640px;display:flex;flex-direction:column;gap:14px;overflow:auto;padding:18px 20px;border-radius:18px;border:3px solid #d9a85a;background:linear-gradient(rgba(52,38,25,.97),rgba(28,20,13,.97));box-shadow:0 6px 0 #140d07,0 14px 30px rgba(0,0,0,.55);font:600 14px/1.4 system-ui,sans-serif;animation:mmSlide .22s ease-out}
@keyframes mmSlide{from{opacity:0;transform:translateX(-18px)}to{opacity:1;transform:none}}
#mainMenu .mm-side .lb-spane h3{display:block}
#mainMenu .mm-side .mm-x{display:none}
#mainMenu .mm-hint{flex:1;max-width:640px;display:flex;align-items:center;justify-content:center;text-align:center;font:600 16px system-ui,sans-serif;color:#e9dcc2;border:3px dashed rgba(217,168,90,.5);border-radius:18px;background:rgba(20,13,7,.45);padding:20px}
#mainMenu .ib{min-height:38px;padding:0 14px;color:#fff;font:700 14px system-ui,sans-serif;cursor:pointer;background:linear-gradient(#7a5532,#4f3520);border:2px solid var(--nvB);border-radius:9px;box-shadow:0 3px 0 var(--nvS)}
#mainMenu .ib:hover{filter:brightness(1.12)}
#mainMenu .ib.on{background:linear-gradient(var(--or1),var(--or2));border-color:#ffe08a;box-shadow:0 3px 0 var(--orS)}
#mainMenu .ib.warn{background:linear-gradient(#e2574a,#a8302a);border-color:#ff9b8a;box-shadow:0 3px 0 #5e1612}
#mainMenu .mm-side .lb-set>.ib,#mainMenu .mm-side .mm-x{align-self:flex-start}
#mainMenu .mm-side .lb-row{display:flex;gap:8px;flex-wrap:wrap}
#mainMenu .mm-fr{position:absolute;left:14px;bottom:14px;width:min(270px,40vw);display:flex;flex-direction:column;gap:7px;padding:12px 14px;border-radius:16px;border:3px solid #d9a85a;background:linear-gradient(rgba(52,38,25,.95),rgba(28,20,13,.95));box-shadow:0 5px 0 #140d07,0 10px 24px rgba(0,0,0,.5);font:600 13px/1.35 system-ui,sans-serif;z-index:1;max-height:46vh;overflow:auto}
#mainMenu .mm-fr:empty{display:none}
#mainMenu .mm-fr .fh{font:400 19px/1 'Lilita One',system-ui,sans-serif;color:#e6b660;display:flex;justify-content:space-between;align-items:baseline}
#mainMenu .mm-fr .fh small{font:700 12px system-ui,sans-serif;color:#9be07a}
#mainMenu .mm-fr p{margin:0;color:#e9dcc2}#mainMenu .mm-fr>.ib{width:100%;font-size:13px;min-height:34px;padding:2px 8px}#mainMenu .mm-fp{min-height:28px;padding:0 10px}
#mainMenu .mm-err{color:#ffb4a8!important}
#mainMenu .mm-fi{display:flex;align-items:center;gap:8px;padding:3px 0}
#mainMenu .mm-fi b{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#fbf0d8}
#mainMenu .mm-fi small{color:#d9c7a5;font-size:12px}
#mainMenu .dot{width:10px;height:10px;border-radius:50%;background:#6b5a46;flex:none}#mainMenu .dot.on{background:#5fe06a;box-shadow:0 0 8px #5fe06a}
#mainMenu .mm-inv .mm-fi{border-bottom:1px solid rgba(217,168,90,.25)}
#mainMenu .mm-coop{width:100%;display:flex;flex-direction:column;gap:6px;padding:12px 14px;border-radius:16px;border:3px solid #d9a85a;background:linear-gradient(rgba(52,38,25,.95),rgba(28,20,13,.95));font:600 14px/1.35 system-ui,sans-serif;max-height:34vh;overflow:auto}
#mainMenu .mm-coop .fh{font:400 20px/1 'Lilita One',system-ui,sans-serif;color:#e6b660;display:flex;justify-content:space-between}
#mainMenu .mm-coop .fh small{font:700 13px system-ui,sans-serif;color:#9be07a}
#mainMenu .mm-coop p{margin:0;color:#e9dcc2}#mainMenu .mm-coop .ib:disabled{opacity:.45;cursor:default}
#mainMenu .mm-share{height:auto!important;padding:8px 14px;font-size:clamp(17px,2.6vh,24px)!important;margin-top:4px}
#mainMenu .mm-ok{color:#9be07a!important}
#mainMenu .mm-pop{position:fixed;inset:0;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.45);z-index:3}
#mainMenu .mm-pop.on{display:flex}
#mainMenu .mm-popin{width:min(420px,90vw);padding:20px 22px;border-radius:18px;border:3px solid #ffe08a;background:linear-gradient(rgba(60,45,31,.98),rgba(33,24,16,.98));box-shadow:0 8px 0 #140d07,0 0 30px rgba(255,190,80,.35);font:700 16px/1.45 system-ui,sans-serif;text-align:center;animation:mmSlide .22s ease-out}
#mainMenu .mm-popin p{margin:0 0 14px}#mainMenu .mm-popin .lb-row{justify-content:center}
@media (max-width:900px),(max-height:620px){#mainMenu .mm-fr{position:static;width:min(560px,92vw);margin:0 auto 12px;max-height:none}#mainMenu{flex-direction:column;justify-content:flex-start}#mainMenu .mm-in{margin-top:auto}#mainMenu .mm-fr{margin-bottom:auto}}
@media (max-width:700px){
  #mainMenu .mm-in.set{flex-direction:column;align-items:stretch}
  #mainMenu .mm-col{width:100%}
  #mainMenu .mm-in.set.open .mm-col{display:none}
  #mainMenu .mm-in.set:not(.open) .mm-side,#mainMenu .mm-in.set:not(.open) .mm-hint{display:none}
  #mainMenu .mm-side{max-width:none;max-height:calc(100dvh - 40px)}
  #mainMenu .mm-side .mm-x{display:flex}
}
@media (max-height:520px) and (min-width:701px){#mainMenu .mm-col .mm-h{display:none}#mainMenu .mm-col{gap:5px}#mainMenu .mm-col .mm-b{height:clamp(34px,11.5vh,50px);font-size:clamp(15px,4.2vh,20px);border-width:2px}#mainMenu .mm-side{padding:12px 14px}}
#mainMenu .mm-b.off{filter:grayscale(.8) brightness(.75);cursor:default}
#mainMenu .mm-name{width:100%;box-sizing:border-box;font:700 clamp(16px,2.6vh,22px) system-ui,sans-serif;padding:12px 16px;border-radius:12px;border:3px solid #d9a85a;background:#1c140d;color:#fbf0d8;user-select:text;outline:none}
#mainMenu .mm-name:focus{border-color:#ffe08a}
#mainMenu .mm-col .mm-w{height:auto;min-height:clamp(46px,7.6vh,66px);padding:6px 14px}
#mainMenu .mm-col .mm-w .t>span{font-size:clamp(16px,2.5vh,22px);line-height:1.1;text-align:left}
#mainMenu .mm-col{overflow:auto;max-height:100%}
#mainMenu .mm-side .mm-b.main{height:clamp(50px,8vh,70px);font-size:clamp(22px,3.6vh,32px);margin-top:4px}
#mainMenu .mm-del{align-self:flex-start}
#mainMenu .mm-bar{position:fixed;left:50%;top:12px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:6px;width:min(720px,94vw);z-index:2;pointer-events:none}
#mainMenu .mm-bar>*{pointer-events:auto}
#mainMenu .mm-party{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:center;font:600 14px system-ui,sans-serif;background:rgba(26,18,11,.92);border:2px solid #b98c4c;border-radius:14px;padding:6px 10px}
#mainMenu .mm-party b{color:#ffe08a}
#mainMenu .mm-mini{font:700 13px system-ui,sans-serif;color:#fff;background:linear-gradient(#7a5532,#4f3520);border:2px solid #b98c4c;border-radius:9px;padding:6px 12px;cursor:pointer}
#mainMenu .mm-mini.ok{background:linear-gradient(#6fd34a,#2fa83a);border-color:#c4f5a6}
#mainMenu .mm-msg{font:700 14px/1.35 system-ui,sans-serif;background:rgba(20,13,7,.92);border:2px solid #e6b660;color:#fbf0d8;border-radius:12px;padding:8px 14px;text-align:center}
`;

type View = 'main' | 'play' | 'new' | 'about' | 'settings' | 'worlds' | 'coop';
type Tab = 'lang' | 'audio' | 'video' | 'controls' | 'story' | 'profile';
const TABS: [Tab, string, string][] = [['lang', '🌐', 'Language'], ['audio', '🔊', 'Audio'], ['video', '🖥', 'Video'], ['controls', '🎮', 'Controls'], ['story', '📜', 'Story'], ['profile', '👤', 'Profile']];
/** Flag pictures (emoji flags don't show on Windows). */
const FLAG: Record<string, string> = {
  en: '<svg viewBox="0 0 60 36" width="30" height="18"><clipPath id="mmuk"><rect width="60" height="36" rx="3"/></clipPath><g clip-path="url(#mmuk)"><rect width="60" height="36" fill="#012169"/><path d="M0 0L60 36M60 0L0 36" stroke="#fff" stroke-width="7"/><path d="M0 0L60 36M60 0L0 36" stroke="#C8102E" stroke-width="3"/><path d="M30 0V36M0 18H60" stroke="#fff" stroke-width="11"/><path d="M30 0V36M0 18H60" stroke="#C8102E" stroke-width="6"/></g></svg>',
  lv: '<svg viewBox="0 0 60 36" width="30" height="18"><clipPath id="mmlv"><rect width="60" height="36" rx="3"/></clipPath><g clip-path="url(#mmlv)"><rect width="60" height="36" fill="#9E3039"/><rect y="14.4" width="60" height="7.2" fill="#fff"/></g></svg>',
};
export interface MenuHooks {
  /** v1.223.0 saved worlds (null = not logged in: nothing is saved) */
  listWorlds: () => Promise<WorldList | null>;
  playWorld: (id: string, friends: boolean) => void;
  deleteWorld: (id: string) => Promise<string | null>;
  newGame: (mode: 'solo' | 'coop', name: string) => Promise<string | null>;
  /** v1.226.0 friends box: my joyjoy.gg friends, who is in Fallscar now */
  friends: () => { acc: boolean; online: { n: string; st: string }[]; all: string[]; err?: string };
  /** share the game with my invite link (a friend who opens it becomes my friend) */
  share: () => void;
  /** put a friend into one of my worlds */
  inviteWorld: (id: string, friend: string) => Promise<string | null>;
  login: () => void;
  /** v1.226.0 CO-OP screen: share "come play in my world" (the world is made first if needed) */
  shareWorld: (name: string) => Promise<string | null>;
  /** make (or use the shared) co-op world, put the picked friends in it and start hosting it */
  startCoop: (name: string, invite: string[]) => Promise<string | null>;
  /** party line under the menu: who is with you; the leader may start */
  party: () => { names: string[]; leader: boolean; wait: string; canStart: boolean } | null;
  partyStart: () => void;
  partyOpen: () => void;
  partyLeave: () => void;
  /** HTML of one settings pane (the same panes as the camp settings) */
  settingsPane: (tab: Tab) => string;
  settingsClick: (e: MouseEvent) => void;
  settingsInput: (e: Event) => void;
  settingsKey: (e: KeyboardEvent) => void;
  /** v1.228.0 achievement history (share any of them again) */
  achievements: () => void;
  /** a pane button wants a camp page (e.g. the task list) */
  openCamp: (sec: string) => void;
}

export class MainMenu {
  readonly el: HTMLDivElement;
  private view: View = 'main';
  private sure = false;
  private tab: Tab | null = null;
  private list: WorldList | null | undefined = undefined; // undefined = loading
  private pick: string | null = null;
  private busy = false;
  private msg = '';
  private noteT = 0;
  constructor(private h: MenuHooks) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'mainMenu';
    document.body.appendChild(this.el);
    this.el.addEventListener('click', (e) => this.click(e));
    this.el.addEventListener('input', (e) => { if ((e.target as HTMLElement).closest('.mm-side')) this.h.settingsInput(e); });
    this.el.addEventListener('change', (e) => { const t = e.target as HTMLElement; if (t.tagName === 'SELECT' && t.closest('.mm-side')) this.h.settingsInput(e); });
    this.el.addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest('.mm-side')) this.h.settingsKey(e); });
    window.addEventListener('keydown', (e) => {
      if (!this.visible || e.code !== 'Escape' || this.view === 'main') return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      e.preventDefault();
      if (this.view === 'settings' && this.tab && innerWidth <= 700) { this.tab = null; this.render(); return; }
      this.go(this.view === 'coop' ? 'new' : this.view === 'new' ? 'play' : 'main');
    });
  }
  get visible() { return this.el.classList.contains('show'); }
  show(view: View = 'main') { this.view = view; this.sure = false; this.el.classList.add('show'); this.render(); if (view === 'play' || view === 'worlds' || view === 'new' || view === 'coop') this.reload(); }
  /** a short message at the bottom of the menu (what just happened) */
  note(t: string, ms = 6000) {
    this.msg = t; clearTimeout(this.noteT); this.paintBar();
    this.noteT = window.setTimeout(() => { this.msg = ''; this.paintBar(); }, ms);
  }
  private async reload() {
    this.list = undefined;
    try { this.list = await this.h.listWorlds(); } catch (e) { this.list = null; this.note(e instanceof Error ? e.message : 'Could not load your worlds'); }
    if (this.list && this.pick && !this.list.worlds.some((w) => w.id === this.pick)) this.pick = null;
    if (this.visible && (this.view === 'play' || this.view === 'worlds' || this.view === 'new')) this.render();
  }
  /** party line + message (repainted every half second from main.ts) */
  paintBar() {
    const bar = this.el.querySelector('.mm-bar') as HTMLElement | null;
    if (!bar) return;
    const p = this.h.party();
    let h = '';
    if (p) h += `<div class="mm-party"><span>👥 <b data-noi18n>${p.names.map(escH).join(', ')}</b>${p.wait ? ` · ${escH(p.wait)}` : ''}</span>`
      + (p.canStart ? '<button class="mm-mini ok" data-mm="pstart">▶ START</button>' : '')
      + '<button class="mm-mini" data-mm="popen">Party</button><button class="mm-mini" data-mm="pleave">Leave</button></div>';
    if (this.msg) h += `<div class="mm-msg">${escH(this.msg)}</div>`;
    if (bar.innerHTML !== h) bar.innerHTML = h;
  }
  hide() { this.el.classList.remove('show'); }
  private go(v: View) { this.view = v; this.sure = false; if (v === 'settings') this.tab = innerWidth > 700 ? 'audio' : null; this.render(); }
  openSettings() { this.go('settings'); }
  /** the side panel's content changed by itself (friends loaded…) */
  refreshPane() {
    if (!this.visible || this.view !== 'settings' || !this.tab) return;
    const side = this.el.querySelector('.mm-side .mm-pane');
    if (!side || side.contains(document.activeElement) && (document.activeElement as HTMLElement).tagName === 'INPUT') return;
    side.innerHTML = this.h.settingsPane(this.tab);
  }

  /** v1.226.0: world panel — invite one of my friends into this world */
  private inviting = false; private invMsg = ''; private invBusy = '';
  private inviteHtml(w: { id: string; members: string[] }) {
    const f = this.h.friends();
    if (!f.acc) return '';
    if (!this.inviting) return `<button class="mm-b ok" data-mm="winv"><i>👥</i><span class="t">INVITE A FRIEND<small>${w.members.length >= 4 ? 'This world is full (4 players)' : 'They can join this world any time'}</small></span></button>`;
    const on = new Set(f.online.map((x) => x.n.toLowerCase())), have = new Set(w.members.map((m) => m.toLowerCase()));
    const list = f.all.filter((n) => !have.has(n.toLowerCase())).sort((a, b) => (on.has(b.toLowerCase()) ? 1 : 0) - (on.has(a.toLowerCase()) ? 1 : 0));
    const rows = list.map((n) => `<div class="mm-fi"><span class="dot${on.has(n.toLowerCase()) ? ' on' : ''}"></span><b data-noi18n>${escH(n)}</b><button class="ib on" data-mm="winvf" data-id="${w.id}" data-f="${escH(n)}">${this.invBusy === n ? '…' : 'Invite'}</button></div>`).join('');
    return `<div class="lb-set mm-inv"><span>Invite a friend</span>${w.members.length >= 4 ? '<span class="lb-note">This world is full (4 players).</span>' : rows || '<span class="lb-note">No friends to invite yet. Share the game — whoever joins with your link becomes your friend.</span>'}
      ${this.invMsg ? `<span class="lb-note mm-ok">${escH(this.invMsg)}</span>` : ''}
      <div class="lb-row"><button class="ib" data-mm="share">📣 Share the game</button><button class="ib" data-mm="addf">➕ Add by name</button><button class="ib" data-mm="winvx">Close</button></div></div>`;
  }
  /** friends box (left side of the menu) */
  paintFriends() {
    const box = this.el.querySelector('.mm-fr') as HTMLElement | null;
    if (!box) return;
    const f = this.h.friends();
    let h = '';
    if (this.view === 'coop' || this.view === 'about') h = '';
    else if (!f.acc) h = `<div class="fh">👥 FRIENDS</div><p>Log in on joyjoy.gg to play with friends and keep your worlds.</p><button class="ib on" data-mm="login">LOG IN</button><button class="ib" data-mm="share">📣 Share the game</button>`;
    else {
      const rows = f.online.map((x) => `<div class="mm-fi"><span class="dot on"></span><b data-noi18n>${escH(x.n)}</b><small>${x.st === 'raid' ? 'playing' : 'in the menu'}</small><button class="ib on mm-fp" data-mm="fplay" data-f="${escH(x.n)}">Play</button></div>`).join('');
      h = `<div class="fh">👥 FRIENDS <small>${f.online.length ? `${f.online.length} online` : `${f.all.length} total`}</small></div>`
        + (rows || `<p>${f.all.length ? 'None of your friends is online right now.' : 'No friends yet — share the game and play together!'}</p>`)
        + (f.err ? `<p class="mm-err">${escH(f.err)}</p>` : '')
        + `<button class="ib on" data-mm="share">📣 Invite friends to Fallscar</button><button class="ib" data-mm="addf">➕ Add a friend by name</button>`;
    }
    if (box.innerHTML !== h) box.innerHTML = h;
  }
  /** a friend added me to a world / invited me with a link */
  private popup: { text: string; id?: string; login?: boolean } | null = null;
  invitePop(text: string, id?: string, login = false) { this.popup = { text, id, login }; this.paintPop(); }
  private paintPop() {
    const el = this.el.querySelector('.mm-pop') as HTMLElement | null;
    if (!el) return;
    const p = this.popup;
    el.innerHTML = p ? `<div class="mm-popin"><p>${escH(p.text)}</p><div class="lb-row">${p.id ? `<button class="ib on" data-mm="popplay" data-id="${p.id}">▶ PLAY</button>` : ''}${p.login ? '<button class="ib on" data-mm="login">LOG IN / SIGN UP</button>' : ''}<button class="ib" data-mm="popx">${p.id || p.login ? 'Later' : 'OK'}</button></div></div>` : '';
    el.classList.toggle('on', !!p);
  }

  private render() {
    const L = lang();
    const langs = `<div class="mm-lang"><span class="g">🌐</span>${LANGS.map((l) => `<button class="${L === l.id ? 'on' : ''}" data-mm="lang" data-lang="${l.id}" data-noi18n><i>${FLAG[l.id] ?? l.flag}</i><span>${l.name}</span></button>`).join('')}</div>`;
    const head = `<img class="mm-logo" src="logo.webp?v=3" alt="Fallscar"><div class="mm-tag">LOOT · BUILD · SURVIVE</div>`;
    const b = (act: string, icon: string, text: string, cls = '', sub = '') => `<button class="mm-b ${cls}" data-mm="${act}"><i>${icon}</i><span class="t">${text}${sub ? `<small>${sub}</small>` : ''}</span></button>`;
    let body = '';
    if (this.view === 'settings') {
      const col = `<div class="mm-col"><div class="mm-h">SETTINGS</div>${TABS.map(([k, ic, t]) => `<button class="mm-b${this.tab === k ? ' on' : ''}" data-mm="tab" data-tab="${k}"><i>${ic}</i><span class="t">${t}</span></button>`).join('')}${b('back', '◀', 'BACK')}</div>`;
      const side = this.tab
        ? `<div class="mm-side"><button class="ib mm-x" data-mm="tabs">◀ Settings</button><div class="lb-spane mm-pane">${this.h.settingsPane(this.tab)}</div></div>`
        : '<div class="mm-hint">Pick a setting on the left.</div>';
      this.el.innerHTML = `<div class="mm-bg"></div><div class="mm-in set${this.tab ? ' open' : ''}">${col}${side}</div>`;
      return;
    }
    if (this.view === 'main') body = head + b('play', '▶', 'PLAY', 'main') + b('settings', '⚙', 'SETTINGS') + b('ach', '🏆', 'ACHIEVEMENTS') + b('about', 'ℹ', 'ABOUT');
    else if (this.view === 'play') {
      const L = this.list, n = L ? L.worlds.length : 0;
      const sub = L === undefined ? 'Loading your saved worlds…' : L === null ? 'Log in on joyjoy.gg to save worlds' : n ? (n === 1 ? '1 saved world' : `${n} saved worlds`) : 'No saved worlds yet';
      body = head + b('continue', '▶', 'CONTINUE GAME', n ? 'main' : 'off', sub)
        + b('new', '✚', 'NEW GAME', n ? '' : 'main') + b('back', '◀', 'BACK');
    } else if (this.view === 'worlds') {
      const L = this.list;
      const rows = !L ? '' : L.worlds.map((w) => {
        const co = w.coop || w.members.length > 1;
        const who = co ? (w.members.length > 1 ? `Co-op · ${w.members.map(escH).join(', ')}` : 'Co-op · invite friends') : 'Solo';
        return `<button class="mm-b mm-w${this.pick === w.id ? ' on' : ''}" data-mm="wpick" data-id="${w.id}"><i>${co ? '👥' : '🏕'}</i><span class="t"><span data-noi18n>${escH(w.name)}</span><small>${w.live ? `🟢 ${escH(w.live.by)} is playing now` : `${who} · ${w.pieces === 1 ? '1 piece' : `${w.pieces} pieces`}`}</small></span></button>`;
      }).join('');
      const col = `<div class="mm-col"><div class="mm-h">SAVED WORLDS</div>${L === undefined ? '<div class="mm-note">Loading…</div>' : rows || '<div class="mm-note">No saved worlds yet.</div>'}${b('backplay', '◀', 'BACK')}</div>`;
      const w = L?.worlds.find((x) => x.id === this.pick);
      const dl = w ? daysLeft(w.expires_at) : 0;
      const side = w ? `<div class="mm-side"><button class="ib mm-x" data-mm="wback">◀ Worlds</button><div class="lb-spane">
          <h3 data-noi18n>${escH(w.name)}</h3>
          <div class="lb-set"><span>Players</span><b data-noi18n>${w.members.map(escH).join(', ')}</b><span class="lb-note">${w.mine ? 'You made this world.' : (w.invited_by ? `${escH(w.invited_by)} invited you.` : 'A friend\'s world.')} When one of you plays it, the others who press PLAY join that same game.</span></div>
          ${w.live ? `<div class="lb-set"><span>Now</span><b>🟢 <span data-noi18n>${escH(w.live.by)}</span> is playing</b><span class="lb-note">PLAY takes you into their game.</span></div>` : ''}
          <div class="lb-set"><span>Base</span><b>${w.pieces === 1 ? '1 piece' : `${w.pieces} pieces`}</b></div>
          <div class="lb-set"><span>Last saved</span><b>${ago(w.updated_at)}</b><span class="lb-note">${dl === 1 ? 'Deleted in 1 day if nobody plays it.' : `Deleted in ${dl} days if nobody plays it.`}</span></div>
          <button class="mm-b main" data-mm="wplay" data-id="${w.id}"><i>▶</i><span class="t">${w.live ? 'JOIN THE GAME' : 'PLAY'}</span></button>
          ${this.inviteHtml(w)}
          <button class="ib warn mm-del" data-mm="wdel" data-id="${w.id}">${this.sure ? (w.mine ? '⚠ Press again: delete this world for good' : '⚠ Press again: leave this world') : w.mine ? '🗑 Delete world' : '🚪 Leave world'}</button>
        </div></div>` : '<div class="mm-hint">Pick a world on the left.</div>';
      this.el.innerHTML = `<div class="mm-bg"></div><div class="mm-in set${w ? ' open' : ''}">${col}${side}</div><div class="mm-pop"></div><div class="mm-bar"></div>`;
      this.paintBar(); this.paintPop();
      return;
    } else if (this.view === 'new') {
      const L = this.list, mine = L ? L.worlds.filter((w) => w.mine).length : 0, full = !!L && mine >= L.slots;
      body = `<div class="mm-h">NEW GAME</div>`
        + (L === null ? '<div class="mm-note">You are not logged in: this world will not be saved. Log in on joyjoy.gg to keep it.</div>'
          : L === undefined ? '<div class="mm-note">Checking your save slots…</div>'
          : full ? `<div class="mm-note">⚠ All ${L.slots} save slots are used. Delete a world in Continue Game first.</div>`
          : `<div class="mm-note">Save slot ${mine + 1} of ${L.slots}. Worlds nobody plays for ${L.days} days are deleted.</div>`)
        + (L ? `<input class="mm-name" maxlength="28" placeholder="World name" value="${escH(this.newName)}">` : '')
        + b('solo', '👤', 'SOLO', full ? 'off' : 'main', 'Just you')
        + b('coop', '👥', 'CO-OP', full ? 'off' : 'ok', 'Up to 4 players — invite friends from Continue Game')
        + b('backplay', '◀', 'BACK');
    } else if (this.view === 'coop') {
      const f = this.h.friends(), on = new Set(f.online.map((x) => x.n.toLowerCase()));
      const list = [...f.all].sort((a, b2) => (on.has(b2.toLowerCase()) ? 1 : 0) - (on.has(a.toLowerCase()) ? 1 : 0) || a.localeCompare(b2));
      const rows = list.map((n) => { const p = this.picked.has(n), o = on.has(n.toLowerCase());
        return `<div class="mm-fi"><span class="dot${o ? ' on' : ''}"></span><b data-noi18n>${escH(n)}</b><small>${o ? 'online' : ''}</small><button class="ib${p ? ' on' : ''}" data-mm="pick" data-f="${escH(n)}" ${!p && this.picked.size >= 3 ? 'disabled' : ''}>${p ? '✓ Invited' : 'Invite'}</button></div>`; }).join('');
      body = `<div class="mm-h">CO-OP WORLD</div>`
        + `<input class="mm-name" maxlength="28" placeholder="World name" value="${escH(this.newName)}">`
        + `<div class="mm-coop"><div class="fh">👥 PLAY WITH FRIENDS <small>${this.picked.size}/3</small></div>`
        + (rows || '<p>No friends on your list yet. Share the link below — whoever opens it comes straight into your world and becomes your friend.</p>')
        + `</div><button class="mm-b ok mm-share" data-mm="cshare"><i>📣</i><span class="t">SHARE AN INVITE<small>Discord, WhatsApp, Messenger… “Come play in my world!”</small></span></button>`
        + b('cstart', '▶', 'START', 'main', this.picked.size ? `with ${[...this.picked].join(', ')}` : 'Friends can join later too')
        + b('backnew', '◀', 'BACK');
    } else {
      body = head + `<div class="mm-about"><p><b>Fallscar</b> is a survival game set in an abandoned district after the invasion.</p>`
        + `<p>Gather planks, bricks and metal, <b>build a base</b> and hold it when the raiders come. Break into locked places to learn new tools, and find hidden notes that lead to <b>dungeons</b> full of the best weapons and armour.</p>`
        + `<p>There are no exits and no clock. Press Esc → Save &amp; exit when you are out of a fight: your base, where you stand and everything you carry wait for you in your saved world (logged-in players, 5 worlds each, kept 7 days after the last play).</p>`
        + `<p>Play alone or with up to 3 friends. Made by two brothers in Latvia for joyjoy.gg — this is a test version and things will change.</p></div>`
        + b('back', '◀', 'BACK');
    }
    this.el.innerHTML = `<div class="mm-bg"></div>${langs}<div class="mm-in">${body}</div><div class="mm-fr"></div><div class="mm-pop"></div><div class="mm-bar"></div>`;
    this.paintBar(); this.paintFriends(); this.paintPop();
  }
  private newName = '';
  private picked = new Set<string>();
  private keepName() { const i = this.el.querySelector('.mm-name') as HTMLInputElement | null; if (i) this.newName = i.value.trim(); }

  private click(e: Event) {
    const t = (e.target as HTMLElement).closest('[data-mm]') as HTMLElement | null;
    if (!t) {
      const tg = e.target as HTMLElement;
      if (!tg.closest('.mm-side')) return;
      const sec = (tg.closest('[data-sec]') as HTMLElement | null)?.dataset.sec;
      if (sec) { this.hide(); this.h.openCamp(sec); return; }
      if (!tg.closest('[data-act],[data-stab]')) return;
      this.h.settingsClick(e as MouseEvent);
      if (tg.closest('[data-act="lang"]')) { this.render(); return; }
      this.refreshPane();
      return;
    }
    const a = t.dataset.mm!;
    if (a === 'lang') { setLang(t.dataset.lang as LangId); this.render(); return; }
    if (a === 'play') { this.go('play'); this.reload(); return; }
    if (a === 'about') return this.go('about');
    if (a === 'ach') { this.h.achievements(); return; }
    if (a === 'back') return this.go('main');
    if (a === 'backplay') { this.go('play'); this.reload(); return; }
    if (a === 'new') { this.go('new'); this.reload(); return; }
    if (a === 'settings') return this.go('settings');
    if (a === 'tab') { this.tab = t.dataset.tab as Tab; this.render(); return; }
    if (a === 'tabs') { this.tab = null; this.render(); return; }
    if (a === 'continue') { if (this.list?.worlds.length) { this.view = 'worlds'; this.sure = false; this.pick = this.pick ?? (innerWidth > 700 ? this.list.worlds[0].id : null); this.render(); } else if (this.list === null) this.note('Log in on joyjoy.gg to save worlds and continue them later.'); return; }
    if (a === 'wpick') { this.pick = t.dataset.id!; this.sure = false; this.inviting = false; this.invMsg = ''; this.render(); return; }
    if (a === 'wback') { this.pick = null; this.render(); return; }
    if (a === 'wplay' || a === 'wplayf') { this.hide(); this.h.playWorld(t.dataset.id!, a === 'wplayf'); return; }
    if (a === 'wdel') {
      if (!this.sure) { this.sure = true; this.render(); return; }
      if (this.busy) return; this.busy = true;
      this.h.deleteWorld(t.dataset.id!).then((err) => { this.busy = false; this.sure = false; this.pick = null; if (err) this.note(err); this.reload(); });
      return;
    }
    if (a === 'winv') { this.inviting = true; this.invMsg = ''; this.render(); return; }
    if (a === 'winvx') { this.inviting = false; this.invMsg = ''; this.render(); return; }
    if (a === 'winvf') {
      const f = t.dataset.f!, id = t.dataset.id!;
      if (this.invBusy) return; this.invBusy = f; this.render();
      this.h.inviteWorld(id, f).then((err) => { this.invBusy = ''; this.invMsg = err ?? `${f} can now open this world from Continue Game.`; this.reload(); });
      return;
    }
    if (a === 'share') { this.h.share(); return; }
    if (a === 'pick') { const f = t.dataset.f!; if (this.picked.has(f)) this.picked.delete(f); else if (this.picked.size < 3) this.picked.add(f); this.keepName(); this.render(); return; }
    if (a === 'fplay') { this.picked.clear(); this.picked.add(t.dataset.f!); this.newName = ''; this.go('coop'); this.reload(); return; }
    if (a === 'backnew') { this.keepName(); this.go('new'); this.reload(); return; }
    if (a === 'cshare') { if (this.busy) return; this.keepName(); this.busy = true; this.h.shareWorld(this.newName || 'Co-op world').then((err) => { this.busy = false; if (err) this.note(err); }); return; }
    if (a === 'cstart') {
      if (this.busy) return; this.keepName(); this.busy = true;
      this.h.startCoop(this.newName || 'Co-op world', [...this.picked]).then((err) => { this.busy = false; if (err) { this.show('coop'); this.note(err); } else { this.newName = ''; this.picked.clear(); } });
      return;
    }
    if (a === 'addf') { this.view = 'settings'; this.tab = 'profile'; this.render(); return; }
    if (a === 'login') { this.h.login(); return; }
    if (a === 'popx') { this.popup = null; this.paintPop(); return; }
    if (a === 'popplay') { const id = t.dataset.id!; this.popup = null; this.hide(); this.h.playWorld(id, false); return; }
    if (a === 'coop' && this.view === 'new' && this.list !== null) {
      if (t.classList.contains('off')) return;
      this.newName = (this.el.querySelector('.mm-name') as HTMLInputElement | null)?.value.trim() ?? '';
      this.picked.clear(); this.go('coop'); return;
    }
    if (a === 'solo' || a === 'coop') {
      if (t.classList.contains('off') || this.busy) return;
      this.newName = (this.el.querySelector('.mm-name') as HTMLInputElement | null)?.value.trim() ?? '';
      this.busy = true;
      this.h.newGame(a, this.newName || (a === 'coop' ? 'Co-op world' : 'My world')).then((err) => { this.busy = false; if (err) { this.show('new'); this.note(err); } else this.newName = ''; });
      return;
    }
    if (a === 'pstart') { this.h.partyStart(); return; }
    if (a === 'popen') { this.h.partyOpen(); return; }
    if (a === 'pleave') { this.h.partyLeave(); this.paintBar(); return; }
  }
}

const escH = (t: string) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);
