// Quick-access bar: 1 Primary, 2 Secondary, 3 Melee, 4–7 assigned consumables.
// Rendered on the gameplay HUD (tap/click to use) and inside the inventory (drop target for assigning).
import { QUICK_SLOTS, WEAPON_SLOTS } from '../sim/inventory';
import { ITEMS } from '../sim/items';
import type { PlayerState } from '../sim/World';
import { itemIcon } from './icons';

const WEAPON_LABEL = ['Primary', 'Secondary', 'Melee'];
export const HOTBAR_SIZE = WEAPON_SLOTS.length + QUICK_SLOTS;

export class Hotbar {
  el: HTMLDivElement;
  private last = '';

  constructor(parent: HTMLElement, cls: string, private onPress: (index: number) => void) {
    this.el = document.createElement('div');
    this.el.className = `hotbar ${cls}`;
    this.el.innerHTML = Array.from({ length: HOTBAR_SIZE }, (_, i) =>
      `<button class="hb" data-ref="hb:${i}"><span class="hk">${i + 1}</span><span class="hi"></span><span class="hl"></span><span class="hq"></span></button>`).join('');
    parent.appendChild(this.el);
    this.el.addEventListener('pointerdown', (e) => {
      const b = (e.target as HTMLElement).closest('.hb') as HTMLElement | null;
      if (!b) return;
      e.preventDefault(); e.stopPropagation();
      this.onPress(+b.dataset.ref!.split(':')[1]);
    });
  }

  update(p: PlayerState, count: (def: string) => number) {
    const key = JSON.stringify([p.inv.equip.primary, p.inv.equip.secondary, p.inv.equip.melee, p.inv.quick, p.active,
      p.inv.quick.map((d) => (d ? count(d) : 0)), p.useT >= 0]);
    if (key === this.last) return;
    this.last = key;
    const btns = this.el.querySelectorAll<HTMLElement>('.hb');
    btns.forEach((b, i) => {
      let def: string | null = null, label = '', qty = '', empty = false, active = false;
      if (i < WEAPON_SLOTS.length) {
        const st = p.inv.equip[WEAPON_SLOTS[i]];
        def = st?.def ?? null;
        label = def ? ITEMS[def].name : WEAPON_LABEL[i];
        empty = !def; active = !!def && p.active === i;
      } else {
        def = p.inv.quick[i - WEAPON_SLOTS.length];
        label = def ? ITEMS[def].name : 'Empty';
        const n = def ? count(def) : 0;
        qty = def ? String(n) : '';
        empty = !def || n === 0;
        active = def === 'bandage' && p.useT >= 0;
      }
      b.querySelector('.hi')!.innerHTML = def ? itemIcon(def) : '';
      b.querySelector('.hl')!.textContent = label;
      b.querySelector('.hq')!.textContent = qty;
      b.classList.toggle('empty', empty);
      b.classList.toggle('active', active);
    });
  }
}
