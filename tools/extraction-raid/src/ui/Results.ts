// End-of-raid results screen. Shows the settlement receipt from the profile service, so what you see
// is exactly what was paid out (once).
import type { Receipt } from '../meta/economy';
import { ITEMS, formatMoney } from '../sim/items';
import { itemIcon, rarityColor } from './icons';
import { ECONOMY } from '../sim/config';
import { RARITY_LABEL, type ItemStack, rarityOf } from '../sim/items';

const ICON_OK = '<svg viewBox="0 0 48 48"><path d="M24 4 L40 10 V23 C40 33 33 40 24 44 C15 40 8 33 8 23 V10 Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M16 24 L22 30 L33 18" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_FAIL = '<svg viewBox="0 0 48 48"><path d="M24 4 L40 10 V23 C40 33 33 40 24 44 C15 40 8 33 8 23 V10 Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M17 17 L31 31 M31 17 L17 31" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>';

export class ResultsScreen {
  private el: HTMLDivElement;
  onContinue: () => void = () => {};

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'results';
    document.body.appendChild(this.el);
  }

  get visible() { return this.el.classList.contains('show'); }
  hide() { this.el.classList.remove('show'); }

  show(r: Receipt) {
    const ok = r.outcome === 'extracted';
    const title = ok ? 'Successfully extracted' : r.outcome === 'dead' ? 'Killed in action' : r.outcome === 'abandoned' ? 'Left the raid' : 'Missing in action';
    const mmss = `${String(Math.floor(r.time / 60)).padStart(2, '0')}:${String(Math.floor(r.time % 60)).padStart(2, '0')}`;
    const line = (def: string, qty: number, right: string, cls = '') =>
      `<div class="rs-line ${cls}"><span class="rs-ic">${itemIcon(def)}</span><span class="rs-n">${ITEMS[def].name}${qty > 1 ? ` ×${qty}` : ''}</span><span class="rs-v">${right}</span></div>`;
    let body: string;
    const gear = (st: ItemStack, right: string, cls = '') =>
      `<div class="rs-line ${cls}"><span class="rs-ic" style="color:${rarityColor(st)}">${itemIcon(st.def)}</span><span class="rs-n" style="color:${st.stats ? rarityColor(st) : 'inherit'}">${ITEMS[st.def].name}${st.qty > 1 ? ` ×${st.qty}` : ''}</span><span class="rs-v">${right}</span></div>`;
    const tag = (st: ItemStack) => st.stats ? `<span style="color:${rarityColor(st)}">${RARITY_LABEL[rarityOf(st)]}</span>` : '';
    if (ok) {
      const money = ECONOMY.moneyRewards
        ? `<div class="rs-list">${r.sold.length ? r.sold.map((s) => line(s.def, s.qty, formatMoney(s.total))).join('') : '<div class="rs-empty">No valuables sold this raid</div>'}</div>
           <div class="rs-total"><span>Total earnings</span><b>+${formatMoney(r.earnings)}</b></div>` : '';
      const kept = r.kept.length ? r.kept.map((s) => gear(s, tag(s))).join('') : '<div class="rs-empty">No equipment extracted</div>';
      body = `${money}
        <div class="rs-sub">Extracted equipment (${r.kept.length})</div>
        <div class="rs-list">${kept}</div>
        <p class="rs-note">Equipped gear stays on you; everything in your backpack moved to the stash with its exact stats and durability. Ammo is not kept.</p>
        ${r.overflow.length ? `<p class="rs-warn">Stash full: ${r.overflow.map((s) => ITEMS[s.def].name).join(', ')} stayed in your backpack.</p>` : ''}`;
    } else {
      const lost = r.lost.length ? r.lost.map((s) => gear(s, 'Lost', 'lost')).join('') : '<div class="rs-empty">You carried nothing of value</div>';
      body = `
        <div class="rs-list">${lost}</div>
        <p class="rs-note">${r.outcome === 'abandoned' ? 'The game closed or you left during the raid, so the gear you brought was lost. ' : ''}Everything you carried is gone. Items in your stash are safe.</p>`;
    }
    this.el.innerHTML = `
      <div class="rs-card ${ok ? 'ok' : 'fail'}">
        <div class="rs-icon">${ok ? ICON_OK : ICON_FAIL}</div>
        <h1>${title}</h1>
        <div class="rs-time">Time survived: ${mmss}${r.extract ? ` · exit ${r.extract}` : ''}</div>
        ${body}
        <button class="rs-go">Continue to lobby</button>
      </div>`;
    this.el.querySelector('.rs-go')!.addEventListener('click', () => this.onContinue());
    this.el.classList.add('show');
  }
}
