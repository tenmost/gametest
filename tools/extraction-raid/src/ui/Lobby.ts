import { LANGS, lang, setLang, type LangId } from '../i18n';
import { openAccountPage } from '../meta/account';
// Main lobby: Play (character + loadout + Enter Raid), Stash, Statistics, Settings.
// The lobby never edits the profile itself: every change goes through the ProfileService.
import type { LobbyAction, LobbyRef, Profile } from '../meta/economy';
import { RECIPES, canScrap, isCommonGear, itemCount, lget, refKeyL, scrapCount, scrapValue, stashOver } from '../meta/economy';
import { durabilityOf } from '../sim/armor';
import type { ProfileService } from '../meta/ProfileService';
import { ECONOMY, EXTRACT_TYPES, RAID } from '../sim/config';
import { EQUIP_SLOTS, QUICK_SLOTS } from '../sim/inventory';
import { CATEGORY_LABEL, type EquipSlot, ITEMS } from '../sim/items';
import { itemIcon, rarityColor, stackHtml, statBlockFor } from './icons';
import { mountPreview } from '../render/Preview';
import { NAV_ICON, SHIELD, SLOT_ICON } from './lobbyArt';
import { RECIPE_NAME, CHAPTERS, DIFF_LABEL, LINES, PACK_MAX, STASH_MAX, TASKS, type LineId, type TaskDef, activeIn, activeTask, claimable, levelInfo, lineTasks, objTarget, progressOf, rewardText, stashSizeOf, taskXp } from '../meta/tasks';
import type { Friend, Friends } from '../meta/friends';
import { isCrate } from '../meta/crates';
import { ECON } from '../meta/economy';
import { TOOLS } from '../sim/locks';
import { BOXES, boxAccepts, boxSlots, boxUsed, isBox } from '../meta/boxes';
import { RARITY_LABEL, type ItemStack, rarityOf } from '../sim/items';
import { summary } from '../sim/itemGen';
import { FS_ICON, PAD_ICON, fsUseful, isFullscreen, onFullscreen, toggleFullscreen } from './fullscreen';

const TASK_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3 H17 A3 3 0 0 1 17 9 H16 V19 A2 2 0 0 1 14 21 H5 A2 2 0 0 1 3 19 V18 H13 V6 A3 3 0 0 0 6 3 Z" fill="currentColor"/><path d="M8 8 H13 M8 11.5 H13 M8 15 H11" stroke="#3a2614" stroke-width="1.6"/></svg>';
const esc = (t: string) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

const SLOT_LABEL: Record<EquipSlot, string> = {
  helmet: 'Helmet', armor: 'Body armour', backpack: 'Backpack', primary: 'Primary weapon', secondary: 'Secondary weapon', melee: 'Melee weapon',
};
const SHORT_LABEL: Record<EquipSlot, string> = { primary: 'Primary', secondary: 'Secondary', melee: 'Melee', helmet: 'Helmet', armor: 'Armour', backpack: 'Backpack' };
type Section = 'play' | 'tasks' | 'stash' | 'stats' | 'settings';
type Sel = LobbyRef | { kind: 'q'; i: number };
const selKey = (s: Sel) => (s.kind === 'q' ? `q:${s.i}` : refKeyL(s));
function parseSel(k: string): Sel | null {
  const [a, b] = k.split(':');
  if (a === 'st' || a === 'bp' || a === 'q') return { kind: a, i: +b } as Sel;
  if (a === 'eq') return { kind: 'eq', slot: b as EquipSlot };
  if (a === 'bx') return { kind: 'bx', b: +b, i: +k.split(':')[2] };
  return null;
}

/** Bucket helmet with an eye slit, coloured by material (steel gets a crest and rivets, wood plank lines). */
function helmSvg(mat: string, col: string) {
  const extra = mat === 'steel' ? '<rect x="58" y="8" width="4" height="10" fill="#c4cad0"/><circle cx="46" cy="40" r="1.6" fill="#dde2e6"/><circle cx="74" cy="40" r="1.6" fill="#dde2e6"/>'
    : mat === 'wood' ? '<path d="M44 22 h32 M43 40 h34" stroke="#7d5631" stroke-width="1.5"/>' : '<path d="M60 12 v34" stroke="#3b2a1c" stroke-width="1.5"/>';
  return `<path d="M42 46 v-24 a18 14 0 0 1 36 0 v24 z" fill="${col}" stroke="rgba(0,0,0,.45)"/><rect x="46" y="29" width="28" height="4" rx="1" fill="#141414"/>${extra}`;
}
/** Chest armour with shoulder straps; steel adds rivets and a belly plate, wood plank lines, leather a belt. */
function chestSvg(mat: string, col: string) {
  const straps = '<rect x="46" y="49" width="6" height="12" fill="#3b2a1c"/><rect x="68" y="49" width="6" height="12" fill="#3b2a1c"/>';
  const extra = mat === 'steel' ? '<rect x="45" y="86" width="30" height="10" fill="#7b8288"/>' + [[49, 62], [71, 62], [49, 78], [71, 78]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.8" fill="#dde2e6"/>`).join('')
    : mat === 'wood' ? '<path d="M45 64 h30 M44 74 h32 M44 84 h33" stroke="#7d5631" stroke-width="1.6"/>' : '<rect x="42" y="90" width="36" height="5" fill="#3b2a1c"/>';
  return `<path d="M44 54 h32 l3 44 h-38 z" fill="${col}" stroke="rgba(0,0,0,.45)"/>${straps}${extra}`;
}

/** Character figure with simple overlays for worn gear. */
function figure(p: Profile) {
  const e = p.loadout.equip;
  return `<svg viewBox="0 0 120 200" class="lb-fig" aria-hidden="true">
    <ellipse cx="60" cy="190" rx="44" ry="7" fill="rgba(0,0,0,.35)"/>
    ${e.backpack ? '<rect x="38" y="52" width="44" height="58" rx="8" fill="#4e5a3a"/>' : ''}
    <g fill="#8d9583">
      <path d="M44 50 h32 l14 8 l10 60 l-10 3 l-9 -46 v50 l4 64 h-14 l-6 -56 l-6 56 h-14 l4 -64 v-50 l-9 46 l-10 -3 l10 -60 z"/>
    </g>
    <circle cx="60" cy="30" r="17" fill="#b5a58c"/>
    ${e.armor ? chestSvg(ITEMS[e.armor.def].material ?? 'leather', ITEMS[e.armor.def].color) : ''}
    ${e.helmet ? helmSvg(ITEMS[e.helmet.def].material ?? 'leather', ITEMS[e.helmet.def].color) : ''}
  </svg>`;
}

export class Lobby {
  el: HTMLDivElement;
  private section: Section = 'play';
  private confirmDiscard = '';
  private confirmScrap = '';
  private confirmCommon = false;
  private selected: Sel | null = null;
  private placing = false;
  /** Stash slot of the storage box whose contents are shown (v1.193.0). */
  private openBox: number | null = null;
  /** v1.196.0: which task line the Tasks page shows. */
  private tkLine: LineId = 'story';
  private drag: { ref: Sel; x: number; y: number; id: number; ghost: HTMLDivElement | null } | null = null;
  private toastT = 0;
  private confirmReset = false;
  /** Settings category (PC: list on the left, phone: tab row on top). */
  setTab: 'lang' | 'audio' | 'video' | 'controls' | 'story' | 'profile' = 'audio';
  private friendList: Friend[] | null = null;
  private friendBusy = false;
  private friendMsg = '';
  private lastPointer = 'mouse';
  onEnterRaid: () => void = () => {};
  onSettings: (s: Profile['settings']) => void = () => {};
  onCustomizeHud: () => void = () => {};
  onIntro: () => void = () => {};
  onOnline: () => void = () => {};
  onCancelOnline: () => void = () => {};
  /** v1.200.0: party buttons in the start box (👥 Party, Leave party). */
  onParty: (act: string) => void = () => {};
  /** v1.222.0: ☰ back to the main menu */
  onMenu: (view?: 'settings') => void = () => {};
  /** The FIND MATCH ONLINE + ENTER RAID buttons at the bottom of the menu (state comes from the matchmaker). */
  mmHtml: () => string = () => '<button class="lb-go start" data-act="enter">▶ Start raid</button>';
  /** Update only the match buttons (the rest of the lobby, e.g. a drag in the stash, is left alone). */
  refreshMM() {
    const el = this.el.querySelector('.lb-mm');
    if (!el) return;
    const t = document.createElement('div'); t.innerHTML = this.mmHtml();
    const a = [...el.children], b = [...t.children];
    // Same buttons: patch their text only (replacing a button between press and release would lose the click).
    if (a.length === b.length && a.every((x, i) => x.className === b[i].className && (x as HTMLElement).dataset.act === (b[i] as HTMLElement).dataset.act)) {
      a.forEach((x, i) => { if (x.innerHTML !== b[i].innerHTML) x.innerHTML = b[i].innerHTML; });
    } else el.innerHTML = t.innerHTML;
  }

  private ownerName() {
    const o = (this.svc as any).owner as { name: string } | null;
    return o ? o.name.replace(/[&<>"']/g, '') : 'Guest';
  }
  /** Where the profile is saved: the joyjoy.gg account (cloud), the account on this device, or guest (this device). */
  private saveBadge() {
    const o = (this.svc as any).owner as { name: string; cloud: boolean } | null;
    if (!o) return '<button class="lb-save guest" data-act="login" title="Log in on joyjoy.gg to keep your stash in your account">LOG IN to save your progress</button>';
    return o.cloud ? '<span class="lb-save" title="Your stash and progress are saved to your joyjoy.gg account">☁ Saved to your account</span>'
      : '<span class="lb-save" title="Linked to your joyjoy.gg account on this device">✓ joyjoy.gg account</span>';
  }

  constructor(private svc: ProfileService, private friends: Friends | null = null) {
    this.el = document.createElement('div');
    this.el.id = 'lobby';
    document.body.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.moveDrag(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    // Double-click shortcut is for mice only: on touch screens two quick taps on different things are not a double-click.
    this.el.addEventListener('pointerdown', (e) => { this.lastPointer = e.pointerType; }, true);
    this.el.addEventListener('dblclick', (e) => { if (this.lastPointer !== 'mouse') return; const r = this.selAt(e.target as HTMLElement); if (r) this.quick(r); });
    this.el.addEventListener('click', (e) => this.click(e));
    onFullscreen(() => { const b = this.el.querySelector('.lb-fs'); if (b) b.innerHTML = FS_ICON(isFullscreen()); });
    this.el.addEventListener('input', (e) => this.input(e));
    this.el.addEventListener('keydown', (e) => { const t = e.target as HTMLElement; if (t.dataset?.fr) { e.stopPropagation(); if (e.key === 'Enter') this.friendAct('fr-add', t); } });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', () => this.fitLogo());
  }

  get visible() { return this.el.classList.contains('show'); }
  /** Open a lobby section (v1.161.0: after extraction the player lands on the stash). */
  open(sec: Section) { this.section = sec; this.selected = null; this.placing = false; if (this.visible) this.render(); }
  show(notice?: string) {
    this.el.classList.add('show');
    document.body.classList.add('in-lobby');
    this.selected = null; this.placing = false;
    this.render();
    if (notice) this.toast(notice, 5000);
  }
  hide() { this.el.classList.remove('show'); document.body.classList.remove('in-lobby'); }

  private p() { return this.svc.get(); }
  private act(a: LobbyAction) {
    const r = this.svc.lobby(a);
    if (!r.ok && r.error) this.toast(r.error);
    this.render();
    return r.ok;
  }
  toast(t: string, ms = 2200) {
    const el = this.el.querySelector('.lb-toast') as HTMLElement | null;
    if (!el) return;
    el.textContent = t; el.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = window.setTimeout(() => el.classList.remove('show'), ms);
  }

  // ---------------------------------------------------------------- rendering
  /** v1.222.1: the header logo hides when it would run into the buttons (it covered "☰ Menu" on mid-size screens) */
  private fitLogo() {
    const lg = this.el.querySelector('.lb-logo') as HTMLElement | null, tr = this.el.querySelector('.lb-tr') as HTMLElement | null;
    if (!lg || !tr) return;
    lg.style.visibility = '';
    if (!(lg as HTMLImageElement).complete) { lg.addEventListener('load', () => this.fitLogo(), { once: true }); return; }
    const a = lg.getBoundingClientRect();
    if (!a.width) return;
    const hit = [tr, this.el.querySelector('.lb-prof') as HTMLElement | null].some((e) => { if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && a.right > b.left - 10 && a.left < b.right + 10; });
    if (hit) lg.style.visibility = 'hidden';
  }

  render() {
    requestAnimationFrame(() => this.fitLogo());
    const p = this.p();
    const L = levelInfo(p.tasks), guest = this.isGuest();
    const nClaim = this.isGuest() ? 0 : claimable(p.tasks).length;
    const nav = (s: Section, t: string) => `<button class="lb-nav-b${s === 'play' ? ' play' : ''}${this.section === s ? ' on' : ''}" data-sec="${s}"><i>${s === 'tasks' ? TASK_ICON : NAV_ICON[s]}</i><span>${t}</span>${s === 'tasks' && nClaim ? `<em class="lb-badge" title="Rewards to claim">${nClaim}</em>` : ''}</button>`;
    this.el.innerHTML = `
      <div class="lb-bg"></div>
      <div class="lb-frame">
        <header class="lb-head">
          <div class="lb-prof"><i class="lb-shield">${SHIELD}</i><div class="lb-pinfo"><b${guest ? '' : ' data-noi18n'}>${this.ownerName()}</b><span class="lb-lvl">${guest ? 'Not logged in' : `Level ${L.level}`}</span>
            ${guest ? '' : `<div class="lb-xp"><i style="width:${L.max ? 100 : Math.round((L.into / L.need) * 100)}%"></i></div><small>${L.max ? 'Max level' : `${L.into} / ${L.need} XP to level ${L.level + 1}`}</small>`}</div></div>
          <img class="lb-logo" src="logo-s.webp?v=3" alt="Fallscar">
          <div class="lb-tr"><button class="lb-ico lb-menu" data-act="menu" title="Main menu">☰<b>Menu</b></button>${this.saveBadge()}<button class="lb-ico lb-pad" data-act="hud" title="Change the touch button layout">${PAD_ICON}<b>Buttons</b></button>${fsUseful() ? `<button class="lb-ico lb-fs" data-act="fs" title="Full screen">${FS_ICON(isFullscreen())}</button>` : ''}<button class="lb-ico" data-act="account" title="Your joyjoy.gg account">${NAV_ICON.account}</button><button class="lb-ico" data-act="menu" data-view="settings" title="Settings">${NAV_ICON.settings}</button></div>
        </header>
        <div class="lb-body">
          <nav class="lb-nav">${nav('play', 'Camp')}${nav('tasks', 'Tasks')}${nav('stats', 'Statistics')}${nav('settings', 'Settings')}<div class="lb-mm">${this.mmHtml()}</div></nav>
          <main class="lb-main lb-s-${this.section}">${this.renderSection(p)}</main>
        </div>
        <div class="lb-toast"></div>
      </div>`;
    if (this.section === 'stash') this.positionCtx();
    const e = p.loadout.equip;
    mountPreview(this.el.querySelector('.lb-char, .figure'), { helmet: e.helmet, armor: e.armor, weapon: e.primary ?? e.secondary ?? e.melee });
  }

  private renderSection(p: Profile) {
    switch (this.section) {
      case 'play': return this.renderPlay(p);
      case 'tasks': return this.renderTasks(p);
      case 'stash': return this.renderStash(p);
      case 'stats': return this.renderStats(p);
      default: return this.renderSettings(p);
    }
  }

  private renderPlay(p: Profile) {
    const e = p.loadout.equip;
    // v1.170.4: gear as 6 picture tiles (click = open the stash) instead of six "EMPTY" rows
    const SHORT: Record<EquipSlot, string> = { helmet: 'Helmet', armor: 'Armour', backpack: 'Backpack', primary: 'Primary', secondary: 'Secondary', melee: 'Melee' };
    const bp = p.loadout.backpack.filter(Boolean);
    const tiles = (['helmet', 'armor', 'backpack', 'primary', 'secondary', 'melee'] as EquipSlot[]).map((s) => {
      const st = e[s];
      return `<button class="lb-gt${st ? ' has' : ''}" title=""${st ? esc(ITEMS[st.def].name) : SLOT_LABEL[s] + ': empty'}"${st ? ` style="--rc:${rarityColor(st)}"` : ''}><i>${st ? itemIcon(st.def) : SLOT_ICON[s]}</i><span>${s === 'backpack' && st ? `Bag ${bp.length}/${p.loadout.backpack.length}` : st ? esc(ITEMS[st.def].name) : SHORT[s]}</span></button>`;
    }).join('');
    // v1.175.0 / v1.219.0: permanent tools (never lost): Ice Pick, crowbar, metal cutter
    const un = p.unlocks ?? [];
    const toolRow = (id: string, name: string, have: string, lock: string, wear?: [number, number]) => {
      const on = un.includes(id);
      return `<div class="lb-util${on ? ' has' : ''}"><i>${on ? itemIcon(id) : '🔒'}</i><span><b>${on ? name : name}</b><small>${on ? (wear ? `Permanent · ${wear[0]}/${wear[1]} · ${have}` : `Permanent · ${have}`) : lock}</small></span></div>`;
    };
    const util = [
      toolRow('crowbar', 'Crowbar', 'opens Warehouse 1, builds bricks', 'Learn it in the story, make it at a workbench', un.includes('crowbar') ? [Math.round(p.toolDur?.crowbar ?? TOOLS.crowbar.dur), TOOLS.crowbar.dur] : undefined),
      toolRow('metal_cutter', 'Metal Cutter', 'opens the garage, builds metal', 'Learn it in the story, make it at a workbench', un.includes('metal_cutter') ? [Math.round(p.toolDur?.metal_cutter ?? TOOLS.metal_cutter.dur), TOOLS.metal_cutter.dur] : undefined),
      toolRow('ice_pick', 'Ice Pick', 'Mountain climb exit unlocked', 'Locked · found in the Abandoned Freezer'),
    ].join('');
    // v1.220.0: what you carry + SUPPLIES (old stash items and reward crates — tap one to take it into your bag)
    const carry = p.loadout.backpack.map((x) => `<i class="lb-bpi${x ? ' has' : ''}"${x ? ` title="${esc(ITEMS[x.def].name)}${x.qty > 1 ? ' ×' + x.qty : ''}" style="--rc:${rarityColor(x)}"` : ''}>${x ? itemIcon(x.def) + (x.qty > 1 ? `<em>${x.qty}</em>` : '') : ''}</i>`).join('');
    const sup = p.stash.map((x, i) => [x, i] as const).filter(([x]) => !!x) as [ItemStack, number][];
    const supplies = sup.length ? `<div class="lb-sup"><h4>🎁 Supplies <small>not in your raid until you tap one: weapons and armour go on you, the rest into your backpack</small></h4><div class="lb-supl">${sup.slice(0, 24).map(([x, i]) => `<button class="lb-bpi has" data-act="supply" data-i="${i}" title="${esc(ITEMS[x.def].name)}${x.qty > 1 ? ' ×' + x.qty : ''}" style="--rc:${rarityColor(x)}">${itemIcon(x.def)}${x.qty > 1 ? `<em>${x.qty}</em>` : ''}</button>`).join('')}${sup.length > 24 ? `<span class="lb-more">+${sup.length - 24}</span>` : ''}</div></div>` : '';
    const noWeapon = !e.primary && !e.secondary && !e.melee;
    const st = EXTRACT_TYPES.standard, bu = EXTRACT_TYPES.bunker;
    const info = (ic: string, t: string, cls = '') => `<li class="${cls}"><b>${ic}</b><span>${t}</span></li>`;
    return `
      <section class="lb-play">
        <div class="lb-char">${this.campNotes(p)}<i class="lb-glow"></i><i class="lb-shade"></i>${figure(p)}<i class="lb-mist"></i><i class="lb-motes"></i></div>
        <div class="lb-lo lb-panel"><h3>Your gear</h3><div class="lb-gear">${tiles}</div><h4 class="lb-bph">Backpack</h4><div class="lb-bp">${carry}</div>${supplies}${util}
          <ul class="lb-info">
            ${noWeapon ? info('🪓', `No weapon: you get a free ${ITEMS[ECONOMY.freeMelee].name.toLowerCase()} for this raid.`, 'good') : ''}
          </ul>
          <details class="lb-rules"><summary>ⓘ Raid rules</summary><ul class="lb-info">
            ${info('⏱', 'No time limit · build, loot and survive as long as you like.')}
            ${info('⛺', 'Back to camp (pause menu) keeps your gear — only out of a fight.')}
            ${info('⚠', 'Everything you carry in is lost if you die.', 'warn')}
          </ul></details>
        </div>
      </section>`;
  }

  private slot(p: Profile, ref: Sel, label = '') {
    const st = ref.kind === 'q' ? null : lget(p, ref);
    const k = selKey(ref);
    let inner = '';
    if (ref.kind === 'q') {
      const def = p.loadout.quick[ref.i];
      const n = def ? (p.loadout.backpack.reduce((a, s) => a + (s && s.def === def ? s.qty : 0), 0)) : 0;
      inner = def ? `<span class="ic">${itemIcon(def)}</span><span class="qty">${n}</span>` : '';
      inner += `<span class="sl">${4 + ref.i}</span>`;
    } else {
      inner = st ? stackHtml(st) : '';
      if (st && isBox(st.def)) inner += `<span class="bxn">${boxUsed(st)}/${BOXES[st.def].slots}</span>`;
      if (label) inner += `<span class="sl">${label}</span>`;
    }
    const cls = ['slot', ref.kind === 'eq' ? 'eq' : '', ref.kind === 'q' ? 'qs' : '', st || (ref.kind === 'q' && p.loadout.quick[ref.i]) ? 'filled' : '',
      this.selected && selKey(this.selected) === k ? 'sel' : '', this.placing ? 'target' : '', ref.kind === 'st' && ref.i >= stashSizeOf(p.tasks) ? 'over' : '',
      ref.kind === 'st' && ref.i === this.openBox ? 'boxopen' : ''].filter(Boolean).join(' ');
    const rc = st ? `--rc:${rarityColor(st)};` : ref.kind === 'q' && p.loadout.quick[ref.i] ? `--rc:${rarityColor(p.loadout.quick[ref.i]!)};` : '';
    const style = ref.kind === 'eq' ? ` style="grid-area:${ref.slot};${rc}"` : rc ? ` style="${rc}"` : '';
    return `<div class="${cls}" data-ref="${k}"${style}>${inner}</div>`;
  }

  private renderStash(p: Profile) {
    const used = p.stash.filter(Boolean).length, bpUsed = p.loadout.backpack.filter(Boolean).length;
    const eq = (['helmet', 'armor', 'backpack', 'melee', 'primary', 'secondary'] as EquipSlot[]).map((s) => this.slot(p, { kind: 'eq', slot: s }, SHORT_LABEL[s])).join('');
    return `
      <section class="lb-stash">
        <div class="card lb-loadout">
          <h3>Loadout</h3>
          <div class="eq-grid lb-eq">${eq}<div class="figure">${figure(p)}</div></div>
          <h3 class="lb-sub">Backpack <span class="cap">${bpUsed} / ${p.loadout.backpack.length}</span></h3>
          <div class="lb-grid bp">${p.loadout.backpack.map((_, i) => this.slot(p, { kind: 'bp', i })).join('')}${'<div class="slot locked" title="Locked: finish story tasks to open more backpack slots">🔒</div>'.repeat(Math.max(0, PACK_MAX - p.loadout.backpack.length))}</div>
          <h3 class="lb-sub">Hotbar <span class="cap">keys 4–7</span></h3>
          <div class="lb-grid q">${Array.from({ length: QUICK_SLOTS }, (_, i) => this.slot(p, { kind: 'q', i })).join('')}</div>
        </div>
        <div class="card lb-stashcard">
          <h3>Stash <span class="cap">${used} / ${stashSizeOf(p.tasks)} slots${p.stash.length < STASH_MAX ? ` · story tasks open more (up to ${STASH_MAX})` : ''}</span><button class="ib st-sort" data-act="sort" title="Join stacks and sort by type and rarity">⇅ Sort</button></h3>
          ${this.overWarn(p)}
          ${this.boxPanel(p)}
          <div class="lb-grid st">${p.stash.map((_, i) => this.slot(p, { kind: 'st', i })).join('')}</div>
          ${this.workbench(p)}
          <p class="lb-hint">${matchMedia('(pointer: coarse)').matches ? 'Tap an item for options. Move, then tap a slot to place it.' : 'Drag items between stash, backpack and equipment. Double-click to equip or unequip. Drop consumables on the hotbar.'}</p>
        </div>
        ${this.renderCtx(p)}
      </section>`;
  }

  /** v1.193.0: the open storage box — its own small grid above the stash. */
  private boxPanel(p: Profile) {
    const b = this.openBox, st = b === null ? null : p.stash[b];
    if (b === null || !st || !isBox(st.def)) { this.openBox = null; return ''; }
    const slots = boxSlots(st);
    return `<div class="bxp" style="--bc:${ITEMS[st.def].color}"><div class="bxp-h"><i>${itemIcon(st.def)}</i><b>${esc(ITEMS[st.def].name)}</b><span>${boxUsed(st)} / ${slots.length} · only ${BOXES[st.def].holds}</span><button class="ib" data-act="closebox">✕ Close</button></div>
      <div class="lb-grid bx">${slots.map((_, i) => this.slot(p, { kind: 'bx', b, i })).join('')}</div></div>`;
  }

  /** v1.172.0: spend scrap parts on supplies. */
  private workbench(p: Profile) {
    const n = scrapCount(p);
    const rec = RECIPES.map((r) => `<button class="ib wb-r" data-act="craft" data-recipe="${r.id}"${n < r.cost ? ' disabled' : ''}><i>${itemIcon(r.out)}</i><span>${r.label}</span><b>${r.cost} ⚙</b></button>`).join('');
    return `<div class="wb"><div class="wb-h"><i>${itemIcon('scrap')}</i><b>Workbench</b><span>${n} scrap part${n === 1 ? '' : 's'}</span></div>
      <div class="wb-rs">${rec}</div><p class="wb-n">Scrap weapons and armour you don't need (select an item → ♻ Scrap). Common gives 1 part, Uncommon 2, Rare 4, Epic 7, Legendary 12.</p></div>`;
  }

  /** v1.171.0: an old save can hold more items than the stash has room for — say so and offer a quick clean-up. */
  private overWarn(p: Profile) {
    const over = stashOver(p), size = stashSizeOf(p.tasks), common = p.stash.filter((x) => x && isCommonGear(x)).length;
    if (!over) return '';
    return `<div class="st-over"><b>⚠ Your stash is over its limit: ${over} item${over > 1 ? 's' : ''} too many</b><span>Your stash has room for ${size}. Scrap or throw away items you don't need (select an item → ♻ Scrap) until it fits. Loot you bring home can't go in while it's full.</span>
      ${common ? `<button class="ib ok" data-act="scrap-common">${this.confirmCommon ? `Tap again: scrap ${common} Common item${common > 1 ? 's' : ''} into parts` : `♻ Scrap all Common weapons & armour (${common})`}</button>` : ''}</div>`;
  }

  private renderCtx(p: Profile) {
    const sel = this.selected;
    if (!sel) return '<div class="ctx"></div>';
    let def: string | null = null, qty = 0;
    if (sel.kind === 'q') { def = p.loadout.quick[sel.i]; qty = 0; } else { const st = lget(p, sel); if (st) { def = st.def; qty = st.qty; } }
    if (!def) return '<div class="ctx"></div>';
    const d = ITEMS[def];
    const b = (act: string, label: string, show: boolean, cls = '') => (show ? `<button class="ib ${cls}" data-act="${act}">${label}</button>` : '');
    const onBar = p.loadout.quick.includes(def);
    const k = sel.kind;
    return `<div class="ctx show">
      <div class="cx-top"><span class="cx-icon">${itemIcon(def)}</span><div><div class="cx-name" style="color:${rarityColor(sel.kind === 'q' ? def : lget(p, sel)!)}">${d.name}${qty > 1 ? ` ×${qty}` : ''}</div>
      <div class="cx-meta">${d.equipment ? '' : CATEGORY_LABEL[d.category]}</div></div></div>
      <div class="cx-desc">${sel.kind === 'q' ? '' : statBlockFor(lget(p, sel)!, p.loadout.equip, sel.kind === 'eq')}<div class="cx-text">${d.description}</div></div>
      <div class="cx-btns">
        ${b('open', '🎁 Open crate', k === 'st' && isCrate(def), 'on')}
        ${b('openbox', this.openBox !== null && sel.kind === 'st' && sel.i === this.openBox ? '📦 Close box' : '📦 Open box', k === 'st' && isBox(def), 'on')}
        ${b('equip', 'Equip', k !== 'eq' && k !== 'q' && !!d.equip)}
        ${b('unequip', 'Unequip', k === 'eq' && !d.fixed)}
        ${b('pack', 'To backpack', (k === 'st' || k === 'bx') && !isCrate(def) && !isBox(def))}
        ${b('store', 'To stash', k === 'bp' || k === 'bx')}
        ${b('boxin', '📦 Into box', (k === 'st' || k === 'bp') && p.stash.some((x) => x && boxAccepts(x.def, def!)))}
        ${b('quick', 'Add to hotbar', k !== 'q' && !!d.quick && !onBar)}
        ${b('unquick', 'Remove from hotbar', k === 'q' || (!!d.quick && onBar && k === 'bp'))}
        ${b('move', this.placing ? 'Tap where…' : 'Move', k !== 'q' && !d.fixed, this.placing ? 'on' : '')}
        ${(() => { const it = k !== 'q' ? lget(p, sel) : null, du = it ? durabilityOf(it) : null, kits = itemCount(p, 'repair_kit');
          return b('repair', kits ? `🔧 Repair (${kits} kit${kits > 1 ? 's' : ''})` : '🔧 Repair (no kit)', !!du && du.cur < du.max && kits > 0 && k !== 'q', 'ok'); })()}
        ${b('scrap', this.confirmScrap === selKey(sel) ? `♻ Tap again: scrap for ${k !== 'q' && lget(p, sel) ? scrapValue(lget(p, sel)!) : 0} parts` : `♻ Scrap (+${k !== 'q' && lget(p, sel) ? scrapValue(lget(p, sel)!) : 0} parts)`, (k === 'st' || k === 'bp' || k === 'bx') && !!lget(p, sel) && canScrap(lget(p, sel)!), 'ok')}
        ${b('discard', this.confirmDiscard === selKey(sel) ? '🗑 Tap again: gone for good' : '🗑 Throw away', (k === 'st' || k === 'bp' || k === 'bx') && !d.fixed && !(isBox(def) && boxUsed(lget(p, sel)!) > 0), 'warn')}
      </div></div>`;
  }

  /** Update selection highlight + context card without rebuilding the grids. */
  private refreshSel() {
    const k = this.selected ? selKey(this.selected) : '';
    this.el.querySelectorAll<HTMLElement>('.lb-stash .slot[data-ref]').forEach((el) => {
      el.classList.toggle('sel', el.dataset.ref === k);
      el.classList.toggle('target', this.placing);
    });
    const old = this.el.querySelector('.lb-stash .ctx');
    if (old) { old.outerHTML = this.renderCtx(this.p()); this.positionCtx(); }
  }

  private positionCtx() {
    const c = this.el.querySelector('.ctx.show') as HTMLElement | null;
    if (!c || !this.selected) return;
    const host = this.el.querySelector('.lb-stash') as HTMLElement;
    const a = this.el.querySelector(`[data-ref="${selKey(this.selected)}"]`) as HTMLElement | null;
    if (!a) return;
    const hr = host.getBoundingClientRect(), ar = a.getBoundingClientRect(), cw = c.offsetWidth, ch = c.offsetHeight;
    const sr = (this.el.querySelector('.lb-stashcard') as HTMLElement).getBoundingClientRect();
    const lr = (this.el.querySelector('.lb-loadout') as HTMLElement).getBoundingClientRect();
    const main = (this.el.querySelector('.lb-main') as HTMLElement).getBoundingClientRect();
    let x: number, y: number;
    if (main.bottom - sr.bottom > ch + 12) {
      // Room under the stash grid (desktop/tablet): show the card there, covering nothing.
      x = sr.left - hr.left; y = sr.bottom - hr.top + 10;
    } else if (this.selected.kind === 'st') {
      // Item in the stash → card over the loadout panel.
      x = lr.left - hr.left + 6; y = Math.min(ar.top - hr.top, main.bottom - hr.top - ch - 6);
    } else {
      // Item in the loadout → card over the stash panel.
      x = sr.left - hr.left + 8; y = Math.min(ar.top - hr.top, main.bottom - hr.top - ch - 6);
    }
    x = Math.max(4, Math.min(x, hr.width - cw - 4));
    y = Math.max(4, y);
    c.style.left = `${x}px`; c.style.top = `${y}px`;
  }

  /** v1.170.5: notes pinned on the Camp page — reward ready (green, glowing), current task (paper), last raid. */
  private campNotes(p: Profile) {
    const out: string[] = [];
    if (!this.isGuest()) {
      const c = claimable(p.tasks);
      if (c.length) out.push(`<button class="cn-ready" data-sec="tasks"><b>🎁 Reward ready!</b><small>${esc(c[0].title)}${c.length > 1 ? ` + ${c.length - 1} more` : ''} — tap to claim</small></button>`);
      const t = activeTask(p.tasks);
      if (t) {
        const objs = t.objectives.map((o) => { const n = objTarget(o), v = Math.min(n, progressOf(p.tasks, t, o)); return `<li class="${v >= n ? 'ok' : ''}"><i>${v >= n ? '✓' : ''}</i><span>${esc(o.text)}</span>${n > 1 ? `<em>${v}/${n}</em>` : ''}</li>`; }).join('');
        out.push(`<button class="cn-note" data-sec="tasks"><em class="cn-k">Task ${TASKS.indexOf(t) + 1}</em><b>${esc(t.title)}</b><ul>${objs}</ul></button>`);
      }
    }
    const L = p.lastRaid;
    if (L) {
      const ago = Math.max(0, Date.now() - L.at), m = Math.round(ago / 60000), when = m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`;
      const ok = L.outcome === 'extracted', t = `${Math.floor(L.time / 60)}:${String(L.time % 60).padStart(2, '0')}`;
      out.push(`<div class="cn-last ${ok ? 'ok' : 'bad'}"><b>${ok ? '✅ Back at camp' : L.outcome === 'dead' ? '💀 Died' : '❓ Missing'}</b><small>Last raid · ${when} · ${t}${ok ? ` · brought back ${L.kept} item${L.kept === 1 ? '' : 's'}` : L.lost ? ` · lost ${L.lost} item${L.lost === 1 ? '' : 's'}` : ''}</small></div>`);
    }
    return out.length ? `<div class="cn-col">${out.join('')}</div>` : '';
  }

  /** One line about the active task on the Play page. */
  private isGuest() { return !(this.svc as any).owner; }
  private taskInfo(p: Profile, info: (ic: string, t: string, cls?: string) => string) {
    if (this.isGuest()) return info('📜', 'Log in to unlock story tasks, rewards and stash upgrades.');
    const c = claimable(p.tasks).length;
    if (c) return info('🎁', `${c} task reward${c > 1 ? 's' : ''} ready — open Tasks to claim.`, 'good');
    const t = activeTask(p.tasks);
    if (!t) return info('📜', 'Every story task is complete. More story is coming.', 'good');
    const done = t.objectives.filter((o) => progressOf(p.tasks, t, o) >= objTarget(o)).length;
    return info('📜', `Task: ${esc(t.title)} (${done}/${t.objectives.length}) · progress counts when you get back to camp.`);
  }

  private renderTasks(p: Profile) {
    if (this.isGuest()) return `<section class="lb-tasks tk-guest"><div class="card tk-active">
      <div class="tk-ch">${esc(CHAPTERS[0].title)}</div><h3>Log in to play the story</h3>
      <p class="tk-story">Tasks, recipes and rewards are saved to your joyjoy.gg account, so you need to log in first. It's free.</p>
      <button class="ib on tk-login" data-act="login">Log in / create account</button>
      <p class="lb-note">${TASKS.length} tasks are waiting, with recipes for tools and defences, bigger backpacks and reward crates.</p></div></section>`;
    const s = p.tasks, act = activeTask(s), claim = claimable(s);
    const chips = (t: TaskDef) => `<div class="tk-rw">${(t.reward.stash && !ECON.noStash ? [`<span class="tk-chip sp"><i class="tk-ri">▦</i><span><b>+${t.reward.stash}</b> stash slots</span></span>`] : [])
      .concat(t.reward.recipes?.length ? t.reward.recipes.map((r) => `<span class="tk-chip sp"><i class="tk-ri">📜</i><span>Recipe: <b>${esc(RECIPE_NAME[r] ?? r)}</b></span></span>`) : [])
      .concat(t.reward.pack && !ECON.noStash ? [`<span class="tk-chip sp"><i class="tk-ri">🎒</i><span><b>+${t.reward.pack}</b> backpack slots</span></span>`] : [])
      .concat([...new Set(t.reward.crates ?? [])].map((c) => [c, (t.reward.crates ?? []).filter((x) => x === c).length] as const).map(([c, k]) => `<span class="tk-chip crate"><i>${itemIcon(c)}</i><span>${k > 1 ? `${k}× ` : ''}${ITEMS[c].name}</span></span>`)).join('')}</div>`;
    const claims = claim.filter((t) => t.line === this.tkLine).map((t) => `<div class="tk-claim"><div class="tk-cl-t"><b>★ ${esc(t.title)}</b><span>Task complete — your reward:</span>${chips(t)}</div><button class="ib ok" data-act="claim" data-task="${t.id}">Claim reward</button></div>`).join('');
    const objs = (t: TaskDef) => t.objectives.map((o) => {
      const n = objTarget(o), v = progressOf(s, t, o), ok = v >= n;
      return `<li class="${ok ? 'ok' : ''}"><i>${ok ? '✓' : ''}</i><span>${esc(o.text)}</span>${n > 1 || o.kind === 'collect' ? `<em>${v}/${n}</em>` : ''}</li>`;
    }).join('');
    const line = this.tkLine, L = LINES.find((x) => x.id === line)!, list = lineTasks(line), cur = activeIn(s, line);
    const tabs = LINES.map((l) => {
      const lt = lineTasks(l.id), nd = lt.filter((t) => s.done.includes(t.id)).length, star = lt.some((t) => claim.includes(t));
      return `<button class="tk-ln${l.id === line ? ' on' : ''}${nd === lt.length ? ' all' : ''}" data-act="tkline" data-line="${l.id}"><i>${l.icon}</i><span>${esc(l.title)}</span><b>${nd}/${lt.length}</b>${star ? '<em>★</em>' : ''}</button>`;
    }).join('');
    const head = (t: TaskDef) => t.line === 'story'
      ? `${esc(CHAPTERS.find((c) => c.n === t.chapter)?.title ?? '')} · Task ${list.indexOf(t) + 1}`
      : `${esc(L.title)} · Task ${list.indexOf(t) + 1} / ${list.length} · ${DIFF_LABEL[t.diff]} · +${taskXp(t)} XP`;
    const note = cur ? `<article class="tk-paper">
        <div class="tk-ch">${head(cur)}</div>
        <h3>${esc(cur.title)}</h3><p class="tk-story">${esc(cur.story || L.blurb)}</p>
        <div class="tk-rh">To do</div><ul class="tk-obj">${objs(cur)}</ul>
        <div class="tk-rh">Reward</div>${chips(cur)}
        <p class="tk-rule">${cur.objectives.every((o) => o.kind === 'live') ? 'Building steps count the moment you finish them.' : 'Progress only counts when you <b>get back to camp alive</b>.'}${ECON.noStash ? ' Rewards are given out by themselves.' : ''}${cur.line === 'courier' ? ' Task items only appear in raids while this task is active.' : ''}</p>
      </article>`
      : line === 'story' ? '<article class="tk-paper"><div class="tk-ch">Story complete</div><h3>The truth is out there</h3><p class="tk-story">You have finished every story task so far. Classified documents, alien research and more hidden dungeons are coming.</p></article>'
      : `<article class="tk-paper"><div class="tk-ch">${esc(L.title)}</div><h3>Line complete!</h3><p class="tk-story">You have finished every ${esc(L.title)} task. More are coming.</p></article>`;
    const dots = list.map((t, i) => { const done = s.done.includes(t.id), on = cur?.id === t.id;
      const st = done ? (s.claimed.includes(t.id) ? 'done' : 'claim') : on ? 'cur' : 'lock';
      return `<i class="tk-dot ${st}" title="${i + 1}. ${esc(t.title)}${st === 'lock' ? ' (locked)' : ''}">${st === 'done' ? '✓' : st === 'claim' ? '★' : i + 1}</i>`; }).join('');
    const nd = list.filter((t) => s.done.includes(t.id)).length;
    const ci = cur ? list.indexOf(cur) : list.length;
    const next = list.slice(ci + 1, ci + 3).map((t) => `<div class="tk-next"><i>🔒</i><div><b>${list.indexOf(t) + 1}. ${esc(t.title)}</b><small>${esc(rewardText(t.reward))}</small></div></div>`).join('');
    const bar = (lbl: string, v: number, mx: number) => `<div class="tk-bar"><span>${lbl}</span><div><i style="width:${Math.round((v / mx) * 100)}%"></i></div><b>${v} / ${mx}</b></div>`;
    const Lv = levelInfo(s);
    return `<section class="lb-tasks">
      <div class="tk-board"><div class="tk-lines">${tabs}</div>${claim.length > 1 ? `<button class="ib ok tk-all" data-act="claimall">🎁 Claim all rewards (${claim.length})</button>` : ''}${claims ? `<div class="tk-claims">${claims}</div>` : ''}${note}</div>
      <div class="card tk-side"><h3>${L.icon} ${esc(L.title)}</h3>
        <div class="tk-cp"><div class="tk-cph"><span>Tasks done</span><b>${nd} / ${list.length}</b></div><div class="tk-dots">${dots}</div></div>
        ${next ? `<div class="tk-sh">Next up</div>${next}` : ''}
        <div class="tk-sh">Your level</div>${bar(`Level ${Lv.level}`, Lv.into, Lv.need)}
        ${ECON.noStash ? '' : `<div class="tk-sh">Your space</div>${bar('Stash', p.stash.length, STASH_MAX)}${bar('Backpack', p.loadout.backpack.length, PACK_MAX)}`}
        <p class="tk-foot">Every line runs at the same time: one raid can move many tasks.</p></div>
    </section>`;
  }

  /** Crate opening: shake, burst, then the items one by one. */
  private reveal(crate: string, items: ItemStack[]) {
    const ov = document.createElement('div');
    ov.className = 'lb-reveal';
    const card = (it: ItemStack, i: number) => `<div class="rv-item" style="--rc:${rarityColor(it)};animation-delay:${1.15 + i * 0.35}s"><i>${itemIcon(it.def)}</i><b style="color:${rarityColor(it)}">${ITEMS[it.def].name}</b><span style="color:${rarityColor(it)}">${RARITY_LABEL[rarityOf(it)]}</span><small>${summary(it)}</small></div>`;
    ov.innerHTML = `<div class="rv-box"><h3>${ITEMS[crate].name}</h3><div class="rv-crate">${itemIcon(crate)}</div><div class="rv-items">${items.map(card).join('')}</div>
      <button class="ib on rv-ok" style="animation-delay:${1.3 + items.length * 0.35}s">Collect — it's in your stash</button></div>`;
    this.el.appendChild(ov);
    const close = () => ov.remove();
    ov.querySelector('.rv-ok')!.addEventListener('click', close);
    ov.addEventListener('click', (e) => { if (e.target === ov) close(); });
  }

  private renderStats(p: Profile) {
    const s = p.stats, rate = s.raids ? Math.round((s.extracted / s.raids) * 100) : 0;
    const tile = (ic: string, v: string, l: string, c: string) => `<div class="card lb-stat" style="--tc:${c}"><i>${ic}</i><div><b>${v}</b><span>${l}</span></div></div>`;
    return `<section class="lb-stats">
      ${tile('🗺', String(s.raids), 'Raids', '#4fb0ff')}${tile('🏁', String(s.extracted), 'Made it home', '#5fd35a')}${tile('💀', String(s.died), 'Killed', '#ff6b5a')}${tile('❓', String(s.mia), 'Missing / left', '#ffb43a')}
      ${tile('❤', `${rate}%`, 'Survival rate', '#ff7aa8')}
    </section>`;
  }

  private renderSettings(p: Profile) {
    const tabs = [['lang', '🌐', 'Language'], ['audio', '🔊', 'Audio'], ['video', '🖥', 'Video'], ['controls', '🎮', 'Controls'], ['story', '📜', 'Story'], ['profile', '👤', 'Profile']] as const;
    const list = tabs.map(([k, ic, t]) => `<button class="lb-stab${this.setTab === k ? ' on' : ''}" data-stab="${k}"><i>${ic}</i><span>${t}</span></button>`).join('');
    return `<section class="lb-settings card"><nav class="lb-stabs">${list}</nav><div class="lb-spane">${this.paneHtml(p)}</div></section>`;
  }

  // v1.222.1: the main menu shows the same panes in its own side panel
  /** Called after the settings pane's content changed by itself (friends loaded, reset asked…). */
  onPane: (() => void) | null = null;
  settingsPane(tab: Lobby['setTab']) { if (this.setTab !== tab) { this.setTab = tab; this.confirmReset = false; if (tab === 'profile') this.friendList = null; } return this.paneHtml(this.p()); }
  settingsClick(e: MouseEvent) { this.click(e); this.onPane?.(); }
  settingsInput(e: Event) { this.input(e); }
  settingsKey(e: KeyboardEvent) { const t = e.target as HTMLElement; if (t.dataset?.fr) { e.stopPropagation(); if (e.key === 'Enter') this.friendAct('fr-add', t); } }

  private paneHtml(p: Profile) {
    const st = p.settings;
    let pane = '';
    if (this.setTab === 'lang') pane = `
      <h3>Language</h3>
      <div class="lb-langs">${LANGS.map((l) => `<button class="lb-lang${lang() === l.id ? ' on' : ''}" data-act="lang" data-lang="${l.id}" data-noi18n><i>${l.flag}</i><span>${l.name}</span></button>`).join('')}</div>
      <span class="lb-note">The whole game switches at once. The website keeps its own language.</span>`;
    else if (this.setTab === 'audio') pane = `
      <h3>Audio</h3>
      <label class="lb-set"><span>🎵 Music <b>${Math.round((st.music ?? 0.8) * 100)}%</b></span><input type="range" min="0" max="1" step="0.05" value="${st.music ?? 0.8}" data-set="music"></label>
      <label class="lb-set"><span>🔊 Sound effects <b>${Math.round((st.volume ?? 0.8) * 100)}%</b></span><input type="range" min="0" max="1" step="0.05" value="${st.volume ?? 0.8}" data-set="volume"></label>
      <label class="lb-set lb-check"><input type="checkbox" ${st.voices !== false ? 'checked' : ''} data-set="voices"><span>Monster sounds (boss growls and the odd enemy laugh)</span></label>`;
    else if (this.setTab === 'video') pane = `
      <h3>Video</h3>
      <label class="lb-set"><span>Graphics</span><select data-set="graphics">${(['auto', 'low', 'medium', 'high'] as const).map((g) => `<option value="${g}"${(st.graphics ?? 'auto') === g ? ' selected' : ''}>${{ auto: 'Auto (recommended)', low: 'Low — fastest', medium: 'Medium', high: 'High — sharpest textures' }[g]}</option>`).join('')}</select><span class="lb-note">Used from the next raid.</span></label>
      <label class="lb-set lb-check"><input type="checkbox" ${st.showFps ? 'checked' : ''} data-set="showFps"><span>Show FPS counter</span></label>`;
    else if (this.setTab === 'controls') pane = `
      <h3>Controls</h3>
      <label class="lb-set"><span>Look sensitivity <b>${st.sensitivity.toFixed(2)}×</b></span><input type="range" min="0.3" max="2.5" step="0.05" value="${st.sensitivity}" data-set="sensitivity"></label>
      <div class="lb-set"><span>Touch controls</span><button class="ib" data-act="hud">Customize controls…</button><span class="lb-note">Move, resize and fade the on-screen buttons and the minimap. ${st.hudLayout && Object.keys(st.hudLayout).length ? 'Custom layout in use.' : 'Default layout.'}</span></div>
      <div class="lb-set"><span>Keyboard</span><span class="lb-note">WASD move · Mouse look · Click attack · Shift sprint · Space jump · C crouch · R reload · E use · Tab bag · 1–4 hotbar</span></div>`;
    else if (this.setTab === 'story') pane = `
      <h3>Story</h3>
      <div class="lb-set"><span>Intro</span><button class="ib" data-act="intro">▶ Watch the story intro</button></div>
      <div class="lb-set"><span>Tasks</span><button class="ib" data-sec="tasks">📜 Open the task list</button></div>`;
    else pane = this.renderProfilePane(p);
    return pane;
  }

  private renderProfilePane(p: Profile) {
    const guest = this.isGuest(), L = levelInfo(p.tasks);
    const who = guest
      ? `<div class="lb-set"><span>Player</span><b>Guest</b><span class="lb-note">Log in on joyjoy.gg to save your stash in your account, level up through the story and add friends.</span><button class="ib on" data-act="login">Log in / create account</button></div>`
      : `<div class="lb-set lb-pcard"><i class="lb-shield">${SHIELD}</i><div><b data-noi18n>${this.ownerName()}</b><span>Level ${L.level}</span><div class="lb-xp"><i style="width:${L.max ? 100 : Math.round((L.into / L.need) * 100)}%"></i></div><small>${L.into} / ${L.need} XP · XP comes from tasks and raids</small></div><button class="ib" data-act="account">Account page</button></div>`;
    let fr = '';
    if (guest || !this.friends) fr = `<div class="lb-set"><span>Friends</span><span class="lb-note">${guest ? 'Log in to add friends.' : 'Friends are not available right now.'}</span></div>`;
    else {
      if (this.friendList === null && !this.friendBusy) this.loadFriends();
      const fl = this.friendList ?? [];
      const inc = fl.filter((f) => f.status === 'pending' && f.incoming), out = fl.filter((f) => f.status === 'pending' && !f.incoming), ok = fl.filter((f) => f.status === 'accepted');
      const row = (f: Friend, btns: string) => `<div class="lb-fr" data-fid="${f.id}"><i>👤</i><b data-noi18n>${esc(f.name)}</b>${btns}</div>`;
      fr = `<div class="lb-set"><span>Friends <small class="lb-note">(the same list as on joyjoy.gg)</small></span>
        <div class="lb-fadd"><input type="text" maxlength="24" placeholder="Player name" data-fr="name"><button class="ib on" data-act="fr-add">➕ Add</button></div>
        ${this.friendMsg ? `<span class="lb-note lb-fmsg">${esc(this.friendMsg)}</span>` : ''}
        ${this.friendList === null ? '<span class="lb-note">Loading…</span>' : ''}
        ${inc.length ? `<div class="lb-fh">Friend requests</div>${inc.map((f) => row(f, '<button class="ib on" data-act="fr-yes">✓</button><button class="ib" data-act="fr-no">✕</button>')).join('')}` : ''}
        ${ok.length ? `<div class="lb-fh">Friends (${ok.length})</div>${ok.map((f) => row(f, '<button class="ib" data-act="fr-del" title="Remove friend">Remove</button>')).join('')}` : this.friendList ? '<span class="lb-note">No friends yet. Add a player by name, or tap ➕ Add friend on the card of a player who knocked you out.</span>' : ''}
        ${out.length ? `<div class="lb-fh">Sent requests</div>${out.map((f) => row(f, '<button class="ib" data-act="fr-del">Cancel</button>')).join('')}` : ''}
      </div>`;
    }
    return `<h3>Profile</h3>${who}${fr}
      <div class="lb-set"><span>Reset</span>
        ${this.confirmReset
          ? '<div class="lb-row"><button class="ib warn" data-act="reset-yes">Yes, erase everything</button><button class="ib" data-act="reset-no">Cancel</button></div><p class="lb-note">Stash, loadout and statistics will be reset to a new player.</p>'
          : '<button class="ib warn" data-act="reset">Reset profile…</button>'}
      </div>`;
  }

  private async loadFriends() {
    if (!this.friends) return;
    this.friendBusy = true;
    try { this.friendList = await this.friends.list(); } catch (e: any) { this.friendList = []; this.friendMsg = e?.message || 'Could not load friends'; }
    this.friendBusy = false;
    if (this.visible && this.section === 'settings' && this.setTab === 'profile') this.render();
    this.onPane?.();
  }

  private async friendAct(act: string, t: HTMLElement) {
    if (!this.friends || this.friendBusy) return;
    const id = (t.closest('[data-fid]') as HTMLElement | null)?.dataset.fid;
    this.friendBusy = true; this.friendMsg = '';
    try {
      if (act === 'fr-add') {
        const n = ((t.closest('.lb-spane, #mainMenu') ?? this.el).querySelector('[data-fr="name"]') as HTMLInputElement | null)?.value ?? '';
        this.friendMsg = (await this.friends.request(n)) === 'accepted' ? `✓ You and ${n.trim()} are friends now` : `✓ Friend request sent to ${n.trim()}`;
      } else if (id && (act === 'fr-yes' || act === 'fr-no')) await this.friends.respond(id, act === 'fr-yes');
      else if (id && act === 'fr-del') await this.friends.remove(id);
      this.friendList = await this.friends.list();
    } catch (e: any) { this.friendMsg = e?.message || 'Something went wrong'; }
    this.friendBusy = false;
    this.render();
    this.onPane?.();
  }

  // ---------------------------------------------------------------- interaction
  private click(e: MouseEvent) {
    const t = e.target as HTMLElement;
    const sec = t.closest('[data-sec]') as HTMLElement | null;
    const stab = t.closest('[data-stab]') as HTMLElement | null;
    if (stab) { this.setTab = stab.dataset.stab as typeof this.setTab; this.confirmReset = false; if (this.setTab === 'profile') this.friendList = null; this.render(); return; }
    // v1.222.1: settings live in the main menu (list on the left, the chosen pane beside it)
    if (sec?.dataset.sec === 'settings') { this.onMenu('settings'); return; }
    if (sec) { if (sec.dataset.sec === 'settings' && this.section !== 'settings') this.friendList = null; this.section = sec.dataset.sec as Section; this.selected = null; this.placing = false; this.confirmReset = false; this.render(); return; }
    const act = (t.closest('[data-act]') as HTMLElement | null)?.dataset.act;
    if (!act) return;
    if (act === 'mode') { const md = (t.closest('[data-mode]') as HTMLElement).dataset.mode; try { localStorage.setItem('ext_mode', md === 'online' ? 'online' : 'solo'); } catch { /* */ } this.refreshMM(); return; }
    if (act === 'scrap-common') {
      if (!this.confirmCommon) { this.confirmCommon = true; this.render(); return; }
      this.confirmCommon = false; this.selected = null;
      this.act({ type: 'scrapCommon' } as LobbyAction);
      return;
    }
    if (act === 'sort') { this.selected = null; this.placing = false; this.openBox = null; this.act({ type: 'sortStash' } as LobbyAction); return; }
    if (act === 'craft') { this.act({ type: 'craft', recipe: (t.closest('[data-recipe]') as HTMLElement).dataset.recipe! } as LobbyAction); return; }
    if (act === 'discard-common') {
      if (!this.confirmCommon) { this.confirmCommon = true; this.render(); return; }
      this.confirmCommon = false; this.selected = null;
      this.act({ type: 'discardCommon' } as LobbyAction);
      return;
    }
    if (act === 'lang') { setLang((t.closest('[data-lang]') as HTMLElement).dataset.lang as LangId); this.render(); return; }
    if (act === 'enter') { this.onEnterRaid(); return; }
    if (act === 'online') { this.onOnline(); return; }
    if (act === 'cancel-online') { this.onCancelOnline(); return; }
    if (act === 'party' || act === 'party-leave' || act === 'party-raid') { this.onParty(act); return; }
    if (act === 'login' || act === 'account') { openAccountPage('login'); return; }
    if (act === 'hud') { this.onCustomizeHud(); return; }
    if (act === 'menu') { this.onMenu((t.closest('[data-view]') as HTMLElement | null)?.dataset.view === 'settings' ? 'settings' : undefined); return; }
    if (act === 'fs') { toggleFullscreen((m) => this.toast(m, 7000)); return; }
    if (act === 'intro') { this.onIntro(); return; }
    if (act.startsWith('fr-')) { this.friendAct(act, t); return; }
    if (act === 'claim') {
      const tid = (t.closest('[data-task]') as HTMLElement).dataset.task!;
      const task = TASKS.find((x) => x.id === tid);
      const r = this.svc.claimTask(tid);
      this.render();
      this.toast(r.ok ? `Reward claimed: ${task ? rewardText(task.reward) : ''}${task?.reward.crates?.length ? ' — open crates in your stash' : ''}` : r.error ?? 'Could not claim', r.ok ? 4000 : 3500);
      return;
    }
    if (act === 'claimall') {
      let n = 0, err = '';
      for (const t of claimable(this.p().tasks)) { const r = this.svc.claimTask(t.id); if (r.ok) n++; else { err = r.error ?? ''; break; } }
      this.render();
      this.toast(n ? `${n} rewards claimed — open crates and boxes in your stash${err ? `. ${err}` : ''}` : err || 'Could not claim', 4500);
      return;
    }
    if (act === 'tkline') { this.tkLine = (t.closest('[data-line]') as HTMLElement).dataset.line as LineId; this.render(); return; }
    if (act === 'closebox') { this.openBox = null; this.selected = null; this.render(); return; }
    if (act === 'reset') { this.confirmReset = true; this.render(); return; }
    if (act === 'supply') {
      const i = +((t.closest('[data-i]') as HTMLElement).dataset.i ?? -1), def = this.p().stash[i]?.def;
      const r = this.svc.takeSupply(i);
      if (!r.ok) { this.toast(r.error ?? 'Could not take it', 3500); return; }
      this.render();
      if (def && isCrate(def) && r.items) this.reveal(def, r.items); else if (def) this.toast(`${ITEMS[def].name} → backpack`, 2000);
      return;
    }
    if (act === 'reset-no') { this.confirmReset = false; this.render(); return; }
    if (act === 'reset-yes') { this.svc.reset(); this.confirmReset = false; this.render(); this.toast('Profile reset'); return; }
    const sel = this.selected;
    if (!sel) return;
    if (act === 'move') { this.placing = !this.placing; this.refreshSel(); return; }
    if (act === 'openbox' && sel.kind === 'st') { this.openBox = this.openBox === sel.i ? null : sel.i; this.selected = null; this.render(); return; }
    if (act === 'boxin' && sel.kind !== 'q') { this.selected = null; if (!this.act({ type: 'boxIn', from: sel } as LobbyAction)) this.render(); return; }
    if (act === 'open' && sel.kind === 'st') {
      const crate = lget(this.p(), sel)?.def;
      const r = this.svc.openCrate(sel.i);
      if (!r.ok) { this.toast(r.error ?? 'Could not open', 3500); return; }
      this.selected = null; this.render();
      if (crate && r.items) this.reveal(crate, r.items);
      return;
    }
    if (sel.kind === 'q') { if (act === 'unquick') { this.act({ type: 'assignQuick', index: sel.i, def: null }); this.selected = null; this.render(); } return; }
    const st = lget(this.p(), sel);
    if (act === 'quick' && st) {
      const q = this.p().loadout.quick, free = q.indexOf(null);
      this.act({ type: 'assignQuick', index: free >= 0 ? free : q.length - 1, def: st.def });
      return;
    }
    if (act === 'unquick' && st) { const i = this.p().loadout.quick.indexOf(st.def); if (i >= 0) this.act({ type: 'assignQuick', index: i, def: null }); return; }
    if (act === 'repair' && st) { this.act({ type: 'repair', from: sel } as LobbyAction); return; }
    if (act === 'scrap' && st) {
      const key = selKey(sel);
      if (this.confirmScrap !== key) { this.confirmScrap = key; this.refreshSel(); return; }
      this.confirmScrap = ''; this.selected = null;
      this.act({ type: 'scrap', from: sel } as LobbyAction);
      return;
    }
    if (act === 'discard' && st) {
      const key = selKey(sel);
      if (this.confirmDiscard !== key) { this.confirmDiscard = key; this.refreshSel(); return; }
      this.confirmDiscard = ''; this.selected = null;
      this.act({ type: 'discard', from: sel } as LobbyAction);
      return;
    }
    if (act === 'equip' || act === 'unequip' || act === 'store' || act === 'pack') {
      this.selected = null;
      this.act({ type: act, from: sel } as LobbyAction);
    }
  }

  private input(e: Event) {
    const t = e.target as HTMLInputElement;
    const k = t.dataset.set;
    if (!k) return;
    const s = { ...this.p().settings };
    if (k === 'sensitivity') s.sensitivity = +t.value;
    if (k === 'showFps') s.showFps = t.checked;
    if (k === 'graphics') s.graphics = t.value as typeof s.graphics;
    if (k === 'volume') s.volume = +t.value;
    if (k === 'music') s.music = +t.value;
    if (k === 'voices') s.voices = t.checked;
    this.svc.saveSettings(s);
    this.onSettings(s);
    if (k === 'sensitivity') { const b = t.parentElement?.querySelector('b'); if (b) b.textContent = `${s.sensitivity.toFixed(2)}×`; }
    if (k === 'volume' || k === 'music') { const b = t.parentElement?.querySelector('b'); if (b) b.textContent = `${Math.round(s[k]! * 100)}%`; }
  }

  private selAt(el: HTMLElement | null): Sel | null {
    const s = el?.closest?.('.slot[data-ref]') as HTMLElement | null;
    return s && this.el.contains(s) ? parseSel(s.dataset.ref!) : null;
  }

  private place(from: Sel, to: Sel) {
    if (from.kind === 'q') return false;
    const st = lget(this.p(), from);
    if (!st) return false;
    if (to.kind === 'q') return this.act({ type: 'assignQuick', index: to.i, def: st.def });
    // v1.193.0: dropped on a storage box in the stash → into that box
    const tgt = to.kind === 'st' ? this.p().stash[to.i] : null;
    if (tgt && isBox(tgt.def) && !isBox(st.def) && from.kind !== 'bx' && from.kind !== 'eq') return this.act({ type: 'boxIn', from, box: (to as { i: number }).i } as LobbyAction);
    // the open box follows its own move inside the stash
    const ob = this.openBox;
    const ok = this.act({ type: 'move', from, to });
    if (ok && ob !== null && from.kind === 'st' && to.kind === 'st') { if (from.i === ob) this.openBox = to.i; else if (to.i === ob) this.openBox = from.i; this.render(); }
    return ok;
  }

  private down(e: PointerEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('button, input, label')) return;
    if (this.section !== 'stash') return;
    const ref = this.selAt(t);
    if (!ref) { if (!t.closest('.ctx')) { this.selected = null; this.placing = false; this.refreshSel(); } return; }
    e.preventDefault();
    if (this.placing && this.selected) { const from = this.selected; this.placing = false; this.selected = null; if (!this.place(from, ref)) this.render(); return; }
    this.selected = ref;
    const has = ref.kind === 'q' ? !!this.p().loadout.quick[ref.i] : !!lget(this.p(), ref);
    if (!has) this.selected = null;
    this.refreshSel(); // update in place (no full re-render, so double-click and drag keep their target)
    if (has && ref.kind !== 'q') this.drag = { ref, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null };
  }

  private moveDrag(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
      const st = d.ref.kind === 'q' ? null : lget(this.p(), d.ref);
      if (!st) { this.drag = null; return; }
      d.ghost = document.createElement('div');
      d.ghost.className = 'slot ghost';
      d.ghost.innerHTML = `<span class="ic">${itemIcon(st.def)}</span>${st.qty > 1 ? `<span class="qty">${st.qty}</span>` : ''}`;
      document.body.appendChild(d.ghost);
      this.el.querySelector('.ctx')?.classList.remove('show');
    }
    if (d.ghost) { d.ghost.style.left = `${e.clientX}px`; d.ghost.style.top = `${e.clientY}px`; }
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.ghost) return;
    d.ghost.remove();
    const to = this.selAt(document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null);
    this.selected = null;
    if (!to || !this.place(d.ref, to)) this.render();
  }

  private quick(ref: Sel) {
    if (ref.kind === 'q') return;
    const st = lget(this.p(), ref);
    if (!st) return;
    this.selected = null;
    if (ref.kind === 'st' && isBox(st.def)) { this.openBox = this.openBox === ref.i ? null : ref.i; this.render(); return; }
    if (ref.kind === 'eq') this.act({ type: 'unequip', from: ref });
    else if (ref.kind === 'bx' && !ITEMS[st.def].equip) this.act({ type: 'pack', from: ref });
    else if (ITEMS[st.def].equip) this.act({ type: 'equip', from: ref });
    else this.act({ type: ref.kind === 'st' ? 'pack' : 'store', from: ref });
  }
}

export { EQUIP_SLOTS };
