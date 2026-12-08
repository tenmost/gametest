// Dungeon clue tutorial card (v1.165.0): when you pick up a dungeon note, a small card shows a picture of the REAL
// hidden entrance with one line on where it is and how to use it (the entrance is also marked on your minimap).
// Never blocks play: it sits at the side, closes by itself after a few seconds, or with a tap on ✕.
import { DIFF_COL, DUNGEONS } from '../sim/dungeons';
import { itemIcon } from './icons';

const CSS = `
#clueCard { position: fixed; left: max(12px, env(safe-area-inset-left)); top: 50%; transform: translate(-30px, -50%); z-index: 31; width: min(300px, 46vw);
  border-radius: 14px; overflow: hidden; background: linear-gradient(#24341f, #152014); border: 3px solid #8fd16a; color: #fff;
  box-shadow: 0 5px 0 #0b140a, 0 14px 30px rgba(0,0,0,.45); opacity: 0; pointer-events: none; transition: opacity .3s, transform .3s; font: 600 12.5px/1.3 system-ui, sans-serif; }
#clueCard.fac { border-color: #f0b445; background: linear-gradient(#3a2e1c, #211a10); }
#clueCard.show { opacity: 1; transform: translate(0, -50%); pointer-events: auto; }
#clueCard .cc-pic { width: 100%; aspect-ratio: 16 / 9; background: #111 center / cover no-repeat; position: relative; }
#clueCard .cc-pic::after { content: ''; position: absolute; left: var(--px, 50%); top: var(--py, 52%); width: 22%; aspect-ratio: 1; border: 3px solid #ffe25a; border-radius: 50%;
  transform: translate(-50%, -50%); box-shadow: 0 0 0 3px rgba(0,0,0,.4), 0 0 18px #ffe25a; animation: ccPing 1.2s ease-in-out infinite; }
@keyframes ccPing { 50% { transform: translate(-50%, -50%) scale(1.18); opacity: .6; } }
#clueCard .cc-b { padding: 8px 10px 10px; display: grid; grid-template-columns: 34px 1fr; gap: 4px 8px; align-items: center; }
#clueCard .cc-ic { width: 34px; height: 34px; grid-row: span 2; }
#clueCard .cc-ic svg { width: 100%; height: 100%; }
#clueCard .cc-diff { display: inline-block; margin-left: 6px; padding: 1px 7px; border-radius: 8px; background: var(--dc); color: #fff; font-style: normal; font-size: .85em; vertical-align: 1px; }
#clueCard b { font: 400 14px 'Lilita One', system-ui, sans-serif; letter-spacing: .04em; color: #c9f59e; text-transform: uppercase; }
#clueCard.fac b { color: #ffd36b; }
#clueCard p { margin: 0; grid-column: 1 / -1; opacity: .95; }
#clueCard .cc-x { position: absolute; top: 6px; right: 6px; width: 34px; height: 34px; border-radius: 50%; border: 2px solid #fff; background: rgba(0,0,0,.6); color: #fff; font: 700 15px system-ui; cursor: pointer; z-index: 1; }
body.in-lobby #clueCard { display: none; }
@media (max-height: 520px) { #clueCard { width: min(205px, 36vw); font-size: 10px; line-height: 1.22; top: calc(50% + 8px); border-width: 2px; } #clueCard .cc-pic { aspect-ratio: 2.4 / 1; }
  #clueCard b { font-size: 11.5px; } #clueCard .cc-b { padding: 5px 8px 7px; grid-template-columns: 24px 1fr; } #clueCard .cc-ic { width: 24px; height: 24px; } #clueCard .cc-x { width: 30px; height: 30px; } }
`;

export class ClueCard {
  private el: HTMLDivElement;
  private t = 0;
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.el = document.createElement('div'); this.el.id = 'clueCard';
    this.el.innerHTML = `<button class="cc-x" aria-label="Close">✕</button><div class="cc-pic"></div><div class="cc-b"><div class="cc-ic"></div><b></b><p></p></div>`;
    document.body.appendChild(this.el);
    this.el.querySelector('.cc-x')!.addEventListener('pointerup', (e) => { e.stopPropagation(); this.hide(); });
  }
  /** Show the tutorial for this dungeon's clue (picture of the real entrance + how to use it). */
  show(dungeon: string) {
    const d = DUNGEONS[dungeon];
    if (!d) return;
    this.el.classList.toggle('fac', dungeon === 'factory');
    const pic = this.el.querySelector('.cc-pic') as HTMLElement;
    pic.style.backgroundImage = `url('loading/entrance-${dungeon}.jpg?v=1')`;
    pic.style.setProperty('--py', dungeon === 'factory' ? '40%' : dungeon === 'freezer' ? '47%' : '49%'); // where the entrance is in the picture
    this.el.querySelector('.cc-ic')!.innerHTML = itemIcon(d.clue);
    this.el.querySelector('b')!.innerHTML = `${d.name}: hidden entrance <em class="cc-diff" style="--dc:${DIFF_COL[d.diff]}">${d.diff}</em>`;
    this.el.querySelector('p')!.textContent = `${d.where} Keep the note in your backpack and stand there for ${d.transfer} seconds. It is marked on your minimap.`;
    this.el.classList.add('show'); this.t = 9;
  }
  hide() { this.el.classList.remove('show'); this.t = 0; }
  update(dt: number) { if (this.t > 0 && (this.t -= dt) <= 0) this.hide(); }
}
