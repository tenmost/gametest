// Inventory screen. Reads player state, sends InvActions; never edits state directly.
// PC: click to select (context card), drag-and-drop to move/swap/assign, drag outside to drop, double-click to equip/use.
// Touch: tap to select, then use the context card (MOVE + tap a slot to place).
import { BACKPACK_COLS, BACKPACK_SIZE, InvAction, QUICK_SLOTS, SlotRef, WEAPON_SLOTS, get, parseRef, refKey } from '../sim/inventory';
import { CATEGORY_LABEL, EquipSlot, ITEMS } from '../sim/items';
import { BANDAGE, PLAYER } from '../sim/config';
import type { PlayerState } from '../sim/World';
import type { ItemStack } from '../sim/items';
import { BENCH_MAKE, benchRepairCost } from '../sim/building';
import { TOOLS, recipeKey, type ToolId } from '../sim/locks';
import { durabilityOf } from '../sim/armor';
const MATS3 = ['planks', 'metal_sheet', 'bricks', 'scrap'];
import { Hotbar } from './Hotbar';
import { SILHOUETTE, itemIcon, rarityColor, stackHtml, statBlockFor } from './icons';

const SLOT_LABEL: Record<EquipSlot, string> = {
  primary: 'Primary', secondary: 'Secondary', melee: 'Melee', helmet: 'Helmet', armor: 'Armour', backpack: 'Backpack',
};
type Sel = SlotRef | { kind: 'hb'; i: number };
const selKey = (s: Sel) => (s.kind === 'hb' ? `hb:${s.i}` : refKey(s));

export class InventoryUI {
  open = false;
  private root: HTMLDivElement;
  private panel: HTMLDivElement;
  private ctx: HTMLDivElement;
  private hotbar: Hotbar;
  private selected: Sel | null = null;
  private placing = false;
  private lastKey = '';
  private openedAt = 0;
  private lastPointer = 'mouse';
  private drag: { ref: SlotRef; x: number; y: number; id: number; ghost: HTMLDivElement | null } | null = null;
  onToggle: (open: boolean) => void = () => {};
  /** Touch: open the HUD layout editor from inside the raid. */
  onCustomize: () => void = () => {};
  /** v1.210.0 base storage open next to the backpack: tap a backpack item = into the box, tap a box item = back out. */
  private box: number | null = null;
  boxSrc: (id: number) => { name: string; items: (ItemStack | null)[]; accepts: (def: string) => boolean; near: boolean } | null = () => null;
  openBox(id: number) { this.toggle(true); this.box = id; this.lastKey = ''; this.root.classList.add('boxmode'); }
  /** v1.213.0 workbench window: repair worn gear, make arrows / stones / bolas / repair kits. */
  private bench: number | null = null;
  benchSrc: (id: number) => { near: boolean; have: (item: string) => number } | null = () => null;
  openBench(id: number) { this.toggle(true); this.bench = id; this.lastKey = ''; this.root.classList.add('benchmode'); }

  constructor(private player: () => PlayerState, private send: (a: InvAction) => boolean,
              private count: (def: string) => number, private selectWeapon: (i: number) => void) {
    const r = (this.root = document.createElement('div'));
    r.id = 'inv';
    const eq = (s: EquipSlot) => `<div class="slot eq eq-${s}" data-ref="eq:${s}" style="grid-area:${s}"><span class="sl">${SLOT_LABEL[s]}</span></div>`;
    r.innerHTML = `
      <div class="inv-panel">
        <div class="inv-head"><b>Inventory</b><span class="inv-hint"></span><button class="ib inv-hud" data-act="hud">⚙ Controls</button><button class="ib close" data-act="close" aria-label="Close">✕</button></div>
        <div class="inv-main">
          <section class="card eq-card"><h3>Character equipment</h3>
            <div class="eq-grid">
              ${eq('helmet')}${eq('armor')}${eq('backpack')}${eq('melee')}${eq('primary')}${eq('secondary')}
              <div class="figure">${SILHOUETTE}</div>
            </div>
          </section>
          <section class="card box-card"><h3><span class="bxn"></span> <span class="bxc"></span></h3><div class="box-grid"></div><p class="bxh">Tap an item in your backpack to put it in · tap one here to take it out</p></section>
          <section class="card bench-card"><h3>Workbench</h3><div class="bnHave"></div><h4>Tools</h4><div class="bnTool"></div><h4>Repair</h4><div class="bnRep"></div><h4>Make</h4><div class="bnMake"></div></section>
          <section class="card bp-card"><h3>Backpack <span class="cap"></span></h3>
            <div class="inv-grid"></div>
          </section>
        </div>
        <div class="inv-foot">
          <div class="hpwrap"><div class="hplabel">Health</div><div class="hpbar"><div class="hpfill"></div></div>
            <div class="hptext"></div><div class="usebar"><div class="usefill"></div></div></div>
          <div class="hbhost"></div>
        </div>
        <div class="ctx">
          <div class="cx-top"><span class="cx-icon"></span><div><div class="cx-name"></div><div class="cx-meta"></div></div></div>
          <div class="cx-desc"></div>
          <div class="cx-btns">
            <button class="ib" data-act="equip">Equip</button>
            <button class="ib" data-act="unequip">Unequip</button>
            <button class="ib" data-act="use">Use</button>
            <button class="ib" data-act="quick">Add to hotbar</button>
            <button class="ib" data-act="unquick">Remove from hotbar</button>
            <button class="ib" data-act="move">Move</button>
            <button class="ib warn" data-act="drop">Drop</button>
          </div>
        </div>
      </div>`;
    document.body.appendChild(r);
    this.panel = r.querySelector('.inv-panel')!;
    this.ctx = r.querySelector('.ctx')!;
    this.hotbar = new Hotbar(r.querySelector('.hbhost')!, 'in-inv', (i) => this.hotbarPress(i));
    const touch = matchMedia('(pointer: coarse)').matches;
    r.querySelector('.inv-hint')!.textContent = touch
      ? 'Tap an item for options'
      : 'Drag to move, swap or put consumables on the hotbar · drag outside to drop · double-click to equip/use · TAB closes';

    r.addEventListener('pointerdown', (e) => this.down(e));
    window.addEventListener('pointermove', (e) => this.moveDrag(e));
    window.addEventListener('pointerup', (e) => this.up(e));
    r.addEventListener('pointerdown', (e) => { this.lastPointer = e.pointerType; }, true);
    r.addEventListener('dblclick', (e) => { if (this.lastPointer !== 'mouse') return; const ref = this.refAt(e.target as HTMLElement); if (ref) this.quick(ref); });
    r.addEventListener('contextmenu', (e) => e.preventDefault());
    r.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) =>
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        // Ignore the browser's delayed 'click' from the tap that opened the panel (BAG may sit under ✕ / ⚙ — it can be moved).
        if ((b.dataset.act === 'close' || b.dataset.act === 'hud') && performance.now() - this.openedAt < 400) return;
        this.action(b.dataset.act!);
      }));
    // Hotbar inside the panel must also accept drags (its own pointerdown stops propagation).
  }

  toggle(v = !this.open) {
    this.open = v;
    if (v) this.openedAt = performance.now();
    this.root.classList.toggle('show', v);
    document.body.classList.toggle('inv-open', v);
    this.placing = false; this.selected = null; this.endDrag();
    this.lastKey = '';
    if (!v) { this.box = null; this.bench = null; this.root.classList.remove('boxmode', 'benchmode'); }
    this.onToggle(v);
  }

  private refAt(el: HTMLElement | null): SlotRef | null {
    const s = el?.closest?.('.slot') as HTMLElement | null;
    return s && s.dataset.ref ? parseRef(s.dataset.ref) : null;
  }
  private hbAt(el: HTMLElement | null): number | null {
    const b = el?.closest?.('.hb') as HTMLElement | null;
    return b && this.root.contains(b) ? +b.dataset.ref!.split(':')[1] : null;
  }

  /** Put the item at `from` onto hotbar slot i (weapons → weapon slot, consumables → quick slot). */
  private toHotbar(from: SlotRef, i: number) {
    const st = get(this.player().inv, from);
    if (!st) return false;
    if (i < WEAPON_SLOTS.length) return this.send({ type: 'move', from, to: { kind: 'eq', slot: WEAPON_SLOTS[i] } });
    return this.send({ type: 'assignQuick', index: i - WEAPON_SLOTS.length, def: st.def });
  }

  private hotbarPress(i: number) {
    if (this.placing && this.selected && this.selected.kind !== 'hb') {
      this.toHotbar(this.selected, i); this.placing = false; this.selected = null; this.lastKey = '';
      return;
    }
    if (i < WEAPON_SLOTS.length) { this.selectWeapon(i); this.selected = { kind: 'eq', slot: WEAPON_SLOTS[i] }; }
    else this.selected = { kind: 'hb', i };
    this.lastKey = '';
  }

  private down(e: PointerEvent) {
    const t = e.target as HTMLElement;
    if (t.closest('button')) return;
    if (this.bench !== null) {
      const bb = t.closest('[data-bn]') as HTMLElement | null;
      if (bb && !bb.classList.contains('off')) {
        e.preventDefault();
        const [kind, arg] = bb.dataset.bn!.split('|');
        if (kind === 'make') this.send({ type: 'benchMake', bench: this.bench, recipe: arg });
        else if (kind === 'tool') this.send({ type: 'benchTool', bench: this.bench, tool: arg });
        else { const ref = parseRef(arg); if (ref) this.send({ type: 'benchRepair', bench: this.bench, from: ref }); }
        this.lastKey = ''; return;
      }
    }
    if (this.box !== null) {
      const bs = t.closest('.slot[data-box]') as HTMLElement | null;
      if (bs) { e.preventDefault(); this.send({ type: 'boxTake', box: this.box, i: +bs.dataset.box! }); this.lastKey = ''; return; }
      const r0 = this.refAt(t);
      if (r0 && r0.kind === 'bp' && get(this.player().inv, r0)) { e.preventDefault(); this.send({ type: 'boxPut', box: this.box, from: r0 }); this.lastKey = ''; return; }
    }
    const ref = this.refAt(t);
    if (!ref) {
      if (!t.closest('.inv-panel')) this.toggle(false);
      else if (!t.closest('.ctx')) { this.selected = null; this.placing = false; this.lastKey = ''; }
      return;
    }
    e.preventDefault();
    if (this.placing && this.selected && this.selected.kind !== 'hb') {
      if (this.send({ type: 'move', from: this.selected, to: ref })) this.selected = ref;
      this.placing = false; this.lastKey = '';
      return;
    }
    // Tapping the selected slot again closes the card.
    if (this.selected && selKey(this.selected) === refKey(ref) && !get(this.player().inv, ref)) this.selected = null;
    else this.selected = ref;
    this.lastKey = '';
    if (get(this.player().inv, ref)) this.drag = { ref, x: e.clientX, y: e.clientY, id: e.pointerId, ghost: null };
  }

  private moveDrag(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (!d.ghost && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) {
      const st = get(this.player().inv, d.ref);
      if (!st) { this.drag = null; return; }
      d.ghost = document.createElement('div');
      d.ghost.className = 'slot ghost';
      d.ghost.innerHTML = stackHtml(st);
      document.body.appendChild(d.ghost);
      this.ctx.classList.remove('show');
    }
    if (d.ghost) { d.ghost.style.left = `${e.clientX}px`; d.ghost.style.top = `${e.clientY}px`; }
  }

  private up(e: PointerEvent) {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    if (d.ghost) {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const to = this.refAt(el), hb = this.hbAt(el);
      if (to) { if (this.send({ type: 'move', from: d.ref, to })) this.selected = to; }
      else if (hb !== null) { this.toHotbar(d.ref, hb); this.selected = null; }
      else if (!el?.closest('.inv-panel')) { this.send({ type: 'drop', from: d.ref }); this.selected = null; }
      this.lastKey = '';
    }
    this.endDrag();
  }

  private endDrag() { this.drag?.ghost?.remove(); this.drag = null; }

  private quick(ref: SlotRef) {
    const st = get(this.player().inv, ref);
    if (!st) return;
    const d = ITEMS[st.def];
    if (ref.kind === 'eq') this.send({ type: 'unequip', from: ref });
    else if (d.equip) this.send({ type: 'equip', from: ref });
    else this.send({ type: 'use', from: ref });
    this.lastKey = '';
  }

  private action(act: string) {
    if (act === 'close') return this.toggle(false);
    if (act === 'hud') { this.toggle(false); this.onCustomize(); return; }
    const sel = this.selected;
    if (!sel) return;
    this.lastKey = '';
    if (sel.kind === 'hb') {
      const qi = sel.i - WEAPON_SLOTS.length;
      if (act === 'unquick') { this.send({ type: 'assignQuick', index: qi, def: null }); this.selected = null; }
      if (act === 'use') this.send({ type: 'useQuick', index: qi });
      return;
    }
    const st = get(this.player().inv, sel);
    if (act === 'move') { this.placing = !this.placing; return; }
    if (act === 'quick' && st) {
      const p = this.player();
      const free = p.inv.quick.indexOf(null);
      this.send({ type: 'assignQuick', index: free >= 0 ? free : QUICK_SLOTS - 1, def: st.def });
      return;
    }
    if (act === 'unquick' && st) {
      const qi = this.player().inv.quick.indexOf(st.def);
      if (qi >= 0) this.send({ type: 'assignQuick', index: qi, def: null });
      return;
    }
    if (act === 'equip' || act === 'unequip' || act === 'use' || act === 'drop') {
      this.send({ type: act, from: sel } as InvAction);
      this.placing = false;
      if (act === 'drop' || act === 'unequip' || act === 'equip') this.selected = null;
    }
  }

  private icon(def: string, qty: number) {
    return `<span class="ic">${itemIcon(def)}</span>${qty > 1 ? `<span class="qty">${qty}</span>` : ''}`;
  }

  /** Re-render only when something visible changed. */
  update() {
    if (!this.open) return;
    const p = this.player();
    this.hotbar.update(p, this.count);
    const bn = this.bench !== null ? this.benchSrc(this.bench) : null;
    if (this.bench !== null && (!bn || !bn.near)) { this.toggle(false); return; }
    const bx = this.box !== null ? this.boxSrc(this.box) : null;
    if (this.box !== null && (!bx || !bx.near)) { this.toggle(false); return; } // walked away / it was smashed
    const key = JSON.stringify([p.inv, p.hp, p.active, p.tools, p.perma?.length, Math.round(p.useT * 10), this.selected && selKey(this.selected), this.placing, bx?.items, bn ? MATS3.map((m) => bn.have(m)) : 0]);
    if (key === this.lastKey) return;
    this.lastKey = key;
    const r = this.root;
    const sk = this.selected ? selKey(this.selected) : '';
    // Backpack size grows with the story tasks (10 → 20): open slots + locked ones up to the full 20.
    const grid = r.querySelector('.inv-grid') as HTMLElement;
    const nOpen = p.inv.backpack.length;
    if (grid.dataset.n !== String(nOpen)) {
      grid.dataset.n = String(nOpen);
      grid.innerHTML = Array.from({ length: Math.max(nOpen, BACKPACK_SIZE) }, (_, i) => i < nOpen
        ? `<div class="slot" data-ref="bp:${i}"></div>`
        : '<div class="slot locked" title="Locked: finish story tasks to open more backpack slots">🔒</div>').join('');
    }

    r.querySelectorAll<HTMLElement>('.slot[data-ref]').forEach((el) => {
      const ref = parseRef(el.dataset.ref!)!;
      const st = get(p.inv, ref);
      const label = ref.kind === 'eq' ? `<span class="sl">${SLOT_LABEL[ref.slot]}</span>` : '';
      el.innerHTML = (st ? stackHtml(st) : '') + label;
      el.classList.toggle('filled', !!st);
      el.style.setProperty('--rc', st ? rarityColor(st) : 'transparent');
      el.classList.toggle('sel', sk === el.dataset.ref);
      el.classList.toggle('inhand', ref.kind === 'eq' && WEAPON_SLOTS[p.active] === ref.slot && !!st);
      el.classList.toggle('target', this.placing);
    });
    r.querySelectorAll<HTMLElement>('.in-inv .hb').forEach((b) => {
      b.classList.toggle('sel', sk === b.dataset.ref);
      b.classList.toggle('target', this.placing);
    });

    if (bn) {
      const have = (it: string) => bn.have(it), can = (c: [string, number][]) => c.every(([it, n]) => have(it) >= n);
      const costTxt = (c: [string, number][]) => c.map(([it, n]) => `${n} ${ITEMS[it].name.toLowerCase()}`).join(' + ');
      r.querySelector('.bnHave')!.textContent = `${ITEMS.planks.name}: ${have('planks')} · ${ITEMS.bricks.name}: ${have('bricks')} · ${ITEMS.metal_sheet.name}: ${have('metal_sheet')} · ${ITEMS.scrap.name}: ${have('scrap')}`;
      const worn: string[] = [];
      for (const [ref, st] of [...Object.entries(p.inv.equip).map(([k, v]) => [`eq:${k}`, v] as const), ...p.inv.backpack.map((v, i) => [`bp:${i}`, v] as const)]) {
        const du = st ? durabilityOf(st) : null;
        if (!st || !du || du.cur >= du.max) continue;
        const c = benchRepairCost(Math.max(0, ['common', 'uncommon', 'rare', 'epic', 'legendary'].indexOf(st.rarity ?? 'common')));
        worn.push(`<div class="bnRow"><span class="ic">${itemIcon(st.def)}</span><span class="bnN">${ITEMS[st.def].name}<small>${du.cur}/${du.max} · ${costTxt(c)}</small></span><button class="ib${can(c) ? ' ok' : ' off'}" data-bn="rep|${ref}">Repair</button></div>`);
      }
      r.querySelector('.bnRep')!.innerHTML = worn.join('') || '<p class="bnEmpty">Nothing you carry is worn.</p>';
      // v1.219.0 permanent tools: make one from a learnt recipe, or repair its wear
      const perma = p.perma ?? [];
      r.querySelector('.bnTool')!.innerHTML = (Object.keys(TOOLS) as ToolId[]).map((t) => {
        const T = TOOLS[t], owned = perma.includes(t), known = perma.includes(recipeKey(t));
        if (owned) {
          const wear = Math.round(p.tools?.[t] ?? T.dur), full = wear >= T.dur;
          return `<div class="bnRow"><span class="ic">${t === 'crowbar' ? '🪝' : '✂️'}</span><span class="bnN">${T.name}<small>${wear}/${T.dur}${full ? '' : ' · ' + costTxt(T.repair)}</small></span><button class="ib${!full && can(T.repair) ? ' ok' : ' off'}" data-bn="tool|${t}">Repair</button></div>`;
        }
        if (!known) return `<div class="bnRow locked"><span class="ic">🔒</span><span class="bnN">${T.name}<small>Learn the recipe in the story</small></span></div>`;
        return `<div class="bnRow"><span class="ic">${t === 'crowbar' ? '🪝' : '✂️'}</span><span class="bnN">${T.name}<small>${costTxt(T.recipe)} · never lost</small></span><button class="ib${can(T.recipe) ? ' ok' : ' off'}" data-bn="make|${t}">Make</button></div>`;
      }).join('');
      r.querySelector('.bnMake')!.innerHTML = BENCH_MAKE.map((m) => `<div class="bnRow"><span class="ic">${itemIcon(m.give[0])}</span><span class="bnN">${m.name}<small>${costTxt(m.cost)}</small></span><button class="ib${can(m.cost) ? ' ok' : ' off'}" data-bn="make|${m.id}">Make</button></div>`).join('');
    }
    if (bx) {
      r.querySelector('.bxn')!.textContent = bx.name;
      r.querySelector('.bxc')!.textContent = `${bx.items.filter(Boolean).length} / ${bx.items.length}`;
      r.querySelector('.box-grid')!.innerHTML = bx.items.map((st, i) => `<div class="slot${st ? ' filled' : ''}" data-box="${i}" style="--rc:${st ? rarityColor(st) : 'transparent'}">${st ? stackHtml(st) : ''}</div>`).join('');
      r.querySelectorAll<HTMLElement>('.inv-grid .slot[data-ref]').forEach((el) => { const st = get(p.inv, parseRef(el.dataset.ref!)!); el.classList.toggle('nofit', !!st && !bx.accepts(st.def)); });
    } else r.querySelectorAll<HTMLElement>('.inv-grid .slot.nofit').forEach((el) => el.classList.remove('nofit'));
    const used = p.inv.backpack.filter(Boolean).length;
    r.querySelector('.cap')!.textContent = `${used} / ${p.inv.backpack.length} slots`;
    (r.querySelector('.hpfill') as HTMLElement).style.width = `${(p.hp / PLAYER.maxHp) * 100}%`;
    r.querySelector('.hptext')!.textContent = `${p.hp} / ${PLAYER.maxHp} HP`;
    (r.querySelector('.usebar') as HTMLElement).style.visibility = p.useT >= 0 ? 'visible' : 'hidden';
    (r.querySelector('.usefill') as HTMLElement).style.width = `${Math.min(1, Math.max(0, p.useT) / BANDAGE.duration) * 100}%`;

    this.renderCtx(p);
  }

  private renderCtx(p: PlayerState) {
    const sel = this.selected, c = this.ctx;
    let def: string | null = null, qty = 0;
    if (sel?.kind === 'hb') { def = p.inv.quick[sel.i - WEAPON_SLOTS.length]; qty = def ? this.count(def) : 0; }
    else if (sel) { const st = get(p.inv, sel); if (st) { def = st.def; qty = st.qty; } }
    if (!sel || !def) { c.classList.remove('show'); return; }

    const d = ITEMS[def];
    c.querySelector('.cx-icon')!.innerHTML = itemIcon(def);
    const item = sel.kind === 'hb' ? { def, qty } : get(p.inv, sel as SlotRef)!;
    const nm = c.querySelector('.cx-name') as HTMLElement;
    nm.textContent = `${d.name}${qty > 1 ? ` ×${qty}` : ''}`;
    nm.style.color = rarityColor(item);
    c.querySelector('.cx-meta')!.textContent = item.stats ? '' : `${CATEGORY_LABEL[d.category]}`;
    c.querySelector('.cx-desc')!.innerHTML = `${statBlockFor(item, p.inv.equip, sel.kind === 'eq')}<div class="cx-text">${d.description.replace(/</g, '&lt;')}</div>`;
    const show = (a: string, v: boolean) => ((c.querySelector(`[data-act=${a}]`) as HTMLElement).style.display = v ? '' : 'none');
    const inBp = sel.kind === 'bp', isHb = sel.kind === 'hb', onBar = p.inv.quick.includes(def);
    show('equip', inBp && !!d.equip);
    show('unequip', sel.kind === 'eq' && !d.fixed);
    show('use', (inBp || isHb) && !!d.use);
    show('quick', inBp && !!d.quick && !onBar);
    show('unquick', (inBp && onBar) || isHb);
    show('move', !isHb && !d.fixed);
    show('drop', !isHb && !d.fixed);
    const mv = c.querySelector('[data-act=move]') as HTMLElement;
    mv.classList.toggle('on', this.placing);
    mv.textContent = this.placing ? 'Tap where…' : 'Move';

    // Position the card where it never hides the slots you are working with:
    // backpack items → over the equipment side; equipment → over the silhouette; hotbar → above it.
    c.classList.add('show');
    const anchor = this.root.querySelector(`[data-ref="${selKey(sel)}"]`) as HTMLElement | null;
    if (!anchor) return;
    const pr = this.panel.getBoundingClientRect(), ar = anchor.getBoundingClientRect();
    c.style.maxHeight = `${Math.max(120, pr.height - 12)}px`; // long stat lists scroll inside the card
    c.style.overflowY = 'auto';
    const st = this.panel.scrollTop, cw = c.offsetWidth, ch = c.offsetHeight;
    let x: number, y: number;
    if (sel.kind === 'bp') {
      // Measure the actual grid columns (first row, first and last cell), not the grid's container width.
      const g0 = this.root.querySelector('[data-ref="bp:0"]')!.getBoundingClientRect();
      const gl = this.root.querySelector(`[data-ref="bp:${BACKPACK_COLS - 1}"]`)!.getBoundingClientRect();
      const gr = { left: g0.left, right: gl.right };
      const card = this.root.querySelector('.bp-card')!.getBoundingClientRect();
      y = ar.top - pr.top + st;
      // Wide screens: free space right of the grid. Otherwise: over the equipment side.
      x = gr.right + cw + 10 <= card.right ? gr.right - pr.left + 10 : gr.left - pr.left - cw - 12;
      if (x < 6) { x = ar.left - pr.left; y = ar.bottom - pr.top + st + 6; } // narrow layouts: below the slot
    } else if (sel.kind === 'eq') {
      const fr = this.root.querySelector('.figure')!.getBoundingClientRect();
      x = ar.left + ar.width / 2 < fr.left + fr.width / 2 ? ar.right - pr.left + 8 : ar.left - pr.left - cw - 8;
      y = ar.top - pr.top + st;
    } else {
      x = ar.left - pr.left; y = ar.top - pr.top + st - ch - 8;
    }
    x = Math.max(6, Math.min(x, pr.width - cw - 6));
    y = Math.max(st + 6, Math.min(y, st + pr.height - ch - 6)); // keep the card in the visible part of the panel
    c.style.left = `${x}px`; c.style.top = `${y}px`;
  }
}
