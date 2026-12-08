// End-of-raid results screen. Shows the settlement receipt from the profile service, so what you see
// is exactly what was paid out (once).
import type { Receipt } from '../meta/economy';
import { ITEMS } from '../sim/items';
import { itemIcon, rarityColor } from './icons';
import { LEVEL_MAX, TASK_XP } from '../meta/tasks';
import { fmtRun, type DgFinish } from '../meta/dungeonBoard';
import { RARITY_LABEL, type ItemStack, rarityOf } from '../sim/items';

const esc = (t: string) => t.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]!));
const ICON_OK = '<svg viewBox="0 0 48 48"><path d="M24 4 L40 10 V23 C40 33 33 40 24 44 C15 40 8 33 8 23 V10 Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M16 24 L22 30 L33 18" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_FAIL = '<svg viewBox="0 0 48 48"><path d="M24 4 L40 10 V23 C40 33 33 40 24 44 C15 40 8 33 8 23 V10 Z" fill="none" stroke="currentColor" stroke-width="3"/><path d="M17 17 L31 31 M31 17 L17 31" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/></svg>';

export class ResultsScreen {
  private el: HTMLDivElement;
  onContinue: () => void = () => {};
  /** Set when logged in: sends a friend request on joyjoy.gg; resolves to a message for the player. */
  addFriend: ((name: string) => Promise<string>) | null = null;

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
    let body: string;
    const gear = (st: ItemStack, right: string, cls = '') =>
      `<div class="rs-line ${cls}"><span class="rs-ic" style="color:${rarityColor(st)}">${itemIcon(st.def)}</span><span class="rs-n" style="color:${st.stats ? rarityColor(st) : 'inherit'}">${ITEMS[st.def].name}${st.qty > 1 ? ` ×${st.qty}` : ''}</span><span class="rs-v">${right}</span></div>`;
    const tag = (st: ItemStack) => st.stats ? `<span style="color:${rarityColor(st)}">${RARITY_LABEL[rarityOf(st)]}</span>` : '';
    if (ok) {
      const kept = r.kept.length ? r.kept.map((s) => gear(s, tag(s))).join('') : '<div class="rs-empty">No equipment extracted</div>';
      body = `
        <div class="rs-sub">Extracted equipment (${r.kept.length})</div>
        <div class="rs-list">${kept}</div>
        ${(r.unlocked ?? []).map((u) => `<div class="rs-unlock${u.already ? ' old' : ''}"><span class="rs-ic">${itemIcon(u.def)}</span><span>${u.already ? `${esc(ITEMS[u.def].name)}: already unlocked (nothing changes)` : `<b>${esc(ITEMS[u.def].name)} unlocked!</b> It's yours for good: it takes no space and comes along in every raid. The Mountain climb exit at the north cliff is now open to you.`}</span></div>`).join('')}
        <p class="rs-note">Equipped gear stays on you; everything in your backpack moved to the stash with its exact stats and durability. Ammo is not kept.</p>
        ${r.tasks && (r.tasks.lines.length || r.tasks.completed.length) ? `<div class="rs-sub">📜 Task progress saved</div><div class="rs-tasks">${r.tasks.lines.map((l) => `<div>${esc(l)}</div>`).join('')}${r.tasks.completed.map((t) => `<div class="done">★ Task complete: ${esc(t)} — claim the reward in the lobby (Tasks)</div>`).join('')}</div>` : ''}
        ${r.overflow.length ? `<p class="rs-warn">Stash full: ${r.overflow.map((s) => ITEMS[s.def].name).join(', ')} stayed in your backpack.</p>` : ''}`;
    } else {
      const lost = r.lost.length ? r.lost.map((s) => gear(s, 'Lost', 'lost')).join('') : '<div class="rs-empty">You carried nothing of value</div>';
      body = `
        <div class="rs-list">${lost}</div>
        <p class="rs-note">${r.outcome === 'abandoned' ? 'The game closed or you left during the raid, so the gear you brought was lost. ' : ''}Everything you carried is gone. Items in your stash are safe.</p>
        <p class="rs-note">Task progress from this raid was not saved: progress only counts when you extract. Earlier progress is kept.</p>`;
    }
    const k = (r as any).killer as { name: string; lv: number; acc: boolean } | null;
    const killerCard = k ? `
      <div class="rs-killer">
        <div class="rs-kshield"><svg viewBox="0 0 48 48"><path d="M24 3 L41 9 V23 C41 34 33 41 24 45 C15 41 7 34 7 23 V9 Z" fill="#2a5fa8" stroke="#f3c04a" stroke-width="3"/></svg><b>${k.lv}</b></div>
        <div class="rs-kinfo"><span>Killed by</span><strong data-noi18n>${esc(k.name)}</strong><em>Level ${k.lv}</em></div>
        ${k.acc && this.addFriend ? '<button class="rs-kadd">➕ Add friend</button>' : k.acc ? '<span class="rs-kmsg">Log in to add friends</span>' : '<span class="rs-kmsg">Guest player</span>'}
      </div>` : '';
    const xp = r.tasks?.xp;
    const lvLine = xp && xp[1] > xp[0] ? (() => {
      const a = Math.min(LEVEL_MAX, 1 + Math.floor(xp[0] / TASK_XP)), b = Math.min(LEVEL_MAX, 1 + Math.floor(xp[1] / TASK_XP));
      return `<div class="rs-lv">${b > a ? `⬆ LEVEL UP! You are now level ${b}` : `+${xp[1] - xp[0]} XP · level ${b}`}</div>`;
    })() : '';
    const dg = (r as any).dgRun as (DgFinish & { name: string }) | null | undefined;
    const dgLine = dg ? (dg.ok ? `<div class="rs-dg">⏱ <b>${esc(dg.name)}</b> cleared in <b>${fmtRun(dg.ms)}</b>${dg.prevBest == null ? ' · first record!' : dg.ms < dg.prevBest ? ` · NEW PERSONAL BEST (was ${fmtRun(dg.prevBest)})` : ` · your best ${fmtRun(dg.prevBest)}`}${dg.weekRank && dg.weekRank <= 3 ? ` · #${dg.weekRank} this week 🏆` : dg.weekRank ? ` · #${dg.weekRank} this week` : ''}<span>See the record board in the Mega Market car park.</span></div>`
      : `<div class="rs-dg">⏱ ${esc(dg.name)} cleared in ${fmtRun(dg.ms)} — too fast or too slow to count for the record board.</div>`) : '';
    this.el.innerHTML = `
      <div class="rs-card ${ok ? 'ok' : 'fail'}">
        <div class="rs-icon">${ok ? ICON_OK : ICON_FAIL}</div>
        <h1>${title}</h1>
        <div class="rs-time">Time survived: ${mmss}${r.extract ? ` · exit ${r.extract}` : ''}</div>
        ${killerCard}${lvLine}${dgLine}
        ${body}
        <button class="rs-go">Continue to lobby</button>
      </div>`;
    const add = this.el.querySelector<HTMLButtonElement>('.rs-kadd');
    if (add && k && this.addFriend) add.addEventListener('click', async () => {
      add.disabled = true; add.textContent = 'Sending…';
      try { add.textContent = await this.addFriend!(k.name); } catch (e: any) { add.textContent = e?.message || 'Could not send'; add.disabled = false; }
    });
    this.el.querySelector('.rs-go')!.addEventListener('click', () => this.onContinue());
    this.el.classList.add('show');
  }
}
