// MAIN MENU (v1.222.0, Dainis's picture): FALLSCAR logo, LOOT · BUILD · SURVIVE, PLAY / SETTINGS / ABOUT and the
// language flags top-right. PLAY opens the second screen: Continue Game (only with a saved world), New Game (Solo or
// Co-op), Join Friend, Back. It sits over the camp lobby (which stays underneath for tasks, gear and supplies).
import { LANGS, lang, setLang, type LangId } from '../i18n';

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
@media (max-width:700px){
  #mainMenu .mm-in.set{flex-direction:column;align-items:stretch}
  #mainMenu .mm-col{width:100%}
  #mainMenu .mm-in.set.open .mm-col{display:none}
  #mainMenu .mm-in.set:not(.open) .mm-side,#mainMenu .mm-in.set:not(.open) .mm-hint{display:none}
  #mainMenu .mm-side{max-width:none;max-height:calc(100dvh - 40px)}
  #mainMenu .mm-side .mm-x{display:flex}
}
@media (max-height:520px) and (min-width:701px){#mainMenu .mm-col .mm-h{display:none}#mainMenu .mm-col{gap:5px}#mainMenu .mm-col .mm-b{height:clamp(34px,11.5vh,50px);font-size:clamp(15px,4.2vh,20px);border-width:2px}#mainMenu .mm-side{padding:12px 14px}}
`;

type View = 'main' | 'play' | 'new' | 'about' | 'settings';
type Tab = 'lang' | 'audio' | 'video' | 'controls' | 'story' | 'profile';
const TABS: [Tab, string, string][] = [['lang', '🌐', 'Language'], ['audio', '🔊', 'Audio'], ['video', '🖥', 'Video'], ['controls', '🎮', 'Controls'], ['story', '📜', 'Story'], ['profile', '👤', 'Profile']];
/** Flag pictures (emoji flags don't show on Windows). */
const FLAG: Record<string, string> = {
  en: '<svg viewBox="0 0 60 36" width="30" height="18"><clipPath id="mmuk"><rect width="60" height="36" rx="3"/></clipPath><g clip-path="url(#mmuk)"><rect width="60" height="36" fill="#012169"/><path d="M0 0L60 36M60 0L0 36" stroke="#fff" stroke-width="7"/><path d="M0 0L60 36M60 0L0 36" stroke="#C8102E" stroke-width="3"/><path d="M30 0V36M0 18H60" stroke="#fff" stroke-width="11"/><path d="M30 0V36M0 18H60" stroke="#C8102E" stroke-width="6"/></g></svg>',
  lv: '<svg viewBox="0 0 60 36" width="30" height="18"><clipPath id="mmlv"><rect width="60" height="36" rx="3"/></clipPath><g clip-path="url(#mmlv)"><rect width="60" height="36" fill="#9E3039"/><rect y="14.4" width="60" height="7.2" fill="#fff"/></g></svg>',
};
export interface MenuHooks {
  hasWorld: () => boolean;
  /** what the saved world is, for the Continue button's small line */
  worldInfo: () => string;
  continueGame: () => void;
  newGame: (mode: 'solo' | 'coop') => void;
  joinFriend: () => void;
  /** HTML of one settings pane (the same panes as the camp settings) */
  settingsPane: (tab: Tab) => string;
  settingsClick: (e: MouseEvent) => void;
  settingsInput: (e: Event) => void;
  settingsKey: (e: KeyboardEvent) => void;
  /** a pane button wants a camp page (e.g. the task list) */
  openCamp: (sec: string) => void;
}

export class MainMenu {
  readonly el: HTMLDivElement;
  private view: View = 'main';
  private sure = false;
  private tab: Tab | null = null;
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
      this.go(this.view === 'new' ? 'play' : 'main');
    });
  }
  get visible() { return this.el.classList.contains('show'); }
  show(view: View = 'main') { this.view = view; this.sure = false; this.el.classList.add('show'); this.render(); }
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
    if (this.view === 'main') body = head + b('play', '▶', 'PLAY', 'main') + b('settings', '⚙', 'SETTINGS') + b('about', 'ℹ', 'ABOUT');
    else if (this.view === 'play') {
      const has = this.h.hasWorld();
      body = head + (has ? b('continue', '▶', 'CONTINUE GAME', 'main', this.h.worldInfo()) : '')
        + b('new', '✚', 'NEW GAME', has ? '' : 'main') + b('join', '🤝', 'JOIN FRIEND') + b('back', '◀', 'BACK');
    } else if (this.view === 'new') {
      const has = this.h.hasWorld();
      body = `<div class="mm-h">NEW GAME</div>`
        + (has ? `<div class="mm-note">${this.sure ? '⚠ Press again to start a new world. Your saved base will be gone for good.' : 'Starting a new game removes your saved base. Your gear, tools and tasks stay.'}</div>` : '')
        + b('solo', '👤', 'SOLO', 'main', 'Just you')
        + b('coop', '👥', 'CO-OP', 'ok', 'Play with up to 3 friends — you host the world')
        + b('backplay', '◀', 'BACK');
    } else {
      body = head + `<div class="mm-about"><p><b>Fallscar</b> is a survival game set in an abandoned district after the invasion.</p>`
        + `<p>Gather planks, bricks and metal, <b>build a base</b> and hold it when the raiders come. Break into locked places to learn new tools, and find hidden notes that lead to <b>dungeons</b> full of the best weapons and armour.</p>`
        + `<p>There are no exits and no clock: go back to camp whenever you are out of a fight and you keep what you carry. Your base is saved for the next time.</p>`
        + `<p>Play alone or with up to 3 friends. Made by two brothers in Latvia for joyjoy.gg — this is a test version and things will change.</p></div>`
        + b('back', '◀', 'BACK');
    }
    this.el.innerHTML = `<div class="mm-bg"></div>${langs}<div class="mm-in">${body}</div>`;
  }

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
    if (a === 'play') return this.go('play');
    if (a === 'about') return this.go('about');
    if (a === 'back') return this.go('main');
    if (a === 'backplay') return this.go('play');
    if (a === 'new') return this.go('new');
    if (a === 'settings') return this.go('settings');
    if (a === 'tab') { this.tab = t.dataset.tab as Tab; this.render(); return; }
    if (a === 'tabs') { this.tab = null; this.render(); return; }
    if (a === 'continue') { this.hide(); this.h.continueGame(); return; }
    if (a === 'join') { this.hide(); this.h.joinFriend(); return; }
    if (a === 'solo' || a === 'coop') {
      if (this.h.hasWorld() && !this.sure) { this.sure = true; this.render(); return; }
      this.hide(); this.h.newGame(a); return;
    }
  }
}
