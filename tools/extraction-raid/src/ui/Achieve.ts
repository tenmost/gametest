// Achievement pop-ups, share panel and history (v1.228.0, Dainis). Always on — there is no setting to turn them off.
// The pop-up never pauses the game or takes input: only its own Share button can be tapped (PC: P shares the newest).
import type { Ach } from '../meta/achievements';
import { t as tr } from '../i18n';

const CSS = `
#achToast { position: fixed; top: max(112px, calc(env(safe-area-inset-top) + 104px)); left: 50%; transform: translate(-50%, -14px) scale(.96); z-index: 31;
  pointer-events: none; display: flex; align-items: center; gap: 12px; width: min(430px, 90vw); padding: 9px 10px 9px 9px; border-radius: 14px;
  background: linear-gradient(#3a2614, #22160b); border: 2px solid #e6b660; color: #fbf0d8; box-shadow: 0 4px 0 #140d07, 0 12px 26px rgba(0,0,0,.45);
  font: 600 13px/1.25 system-ui, sans-serif; opacity: 0; transition: opacity .3s, transform .3s; }
#achToast.show { opacity: 1; transform: translate(-50%, 0) scale(1); }
#achToast .ai { flex: none; width: 50px; height: 50px; border-radius: 50%; display: grid; place-items: center; font-size: 26px;
  background: radial-gradient(circle at 35% 30%, #ffe39a, #e6a43a 55%, #a5661c); border: 2px solid #fff3cf; box-shadow: 0 0 16px rgba(255,200,90,.55); }
#achToast .ab { flex: 1; min-width: 0; }
#achToast .ah { font: 700 10px system-ui, sans-serif; letter-spacing: .12em; text-transform: uppercase; color: #e6b660; }
#achToast .at { font: 400 18px/1.1 'Lilita One', system-ui, sans-serif; color: #fff; margin: 1px 0 2px; }
#achToast .ad { color: #e9dcc2; font-size: 12.5px; }
#achToast .as { pointer-events: auto; flex: none; align-self: stretch; border: 0; border-radius: 10px; padding: 0 12px; min-width: 64px; cursor: pointer;
  background: linear-gradient(#ffb43a, #ff7a1a); color: #2a1500; font: 400 15px 'Lilita One', system-ui, sans-serif; box-shadow: 0 3px 0 #9c4a0c; }
#achToast .as small { display: block; font: 700 10px system-ui, sans-serif; opacity: .75; }
#achToast .aq { position: absolute; right: 8px; top: -9px; background: #e6b660; color: #2a1500; border-radius: 99px; padding: 0 7px; font: 800 11px system-ui, sans-serif; }
body.in-lobby #achToast { display: none; }
@media (max-height: 520px) { #achToast { top: max(74px, calc(env(safe-area-inset-top) + 66px)); width: min(360px, 70vw); padding: 6px 7px; gap: 9px; }
  #achToast .ai { width: 38px; height: 38px; font-size: 20px; } #achToast .at { font-size: 15px; } #achToast .ad { font-size: 11px; } }

#achShare, #achHist { position: fixed; inset: 0; z-index: 450; display: none; align-items: center; justify-content: center; background: rgba(10,6,3,.72);
  font: 600 14px/1.3 system-ui, sans-serif; color: #fbf0d8; padding: max(10px, env(safe-area-inset-top)) 10px 10px; }
#achShare.on, #achHist.on { display: flex; }
.achBox { width: min(560px, 96vw); max-height: 94vh; overflow: auto; background: linear-gradient(#3a2614, #22160b); border: 2px solid #b98c4c; border-radius: 16px;
  box-shadow: 0 6px 0 #140d07, 0 20px 40px rgba(0,0,0,.5); padding: 14px; }
.achBox h3 { margin: 0 0 10px; font: 400 22px 'Lilita One', system-ui, sans-serif; color: #e6b660; display: flex; align-items: center; gap: 8px; }
.achBox h3 button { margin-left: auto; }
.achBox img.card { display: block; width: 100%; aspect-ratio: 1; border-radius: 10px; background: #140d07; object-fit: cover; }
.achBtns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
.achBtns button, .achBox h3 button, .achRow button { border: 1px solid #b98c4c; border-radius: 10px; padding: 9px 12px; cursor: pointer; background: #4a3220; color: #fbf0d8; font: 700 14px system-ui, sans-serif; }
.achBtns button.main { background: linear-gradient(#ffb43a, #ff7a1a); color: #2a1500; border-color: #ffd58a; font: 400 17px 'Lilita One', system-ui, sans-serif; flex: 1 1 100%; padding: 11px; }
.achBtns a { border-radius: 10px; padding: 9px 12px; color: #fff; text-decoration: none; font: 700 14px system-ui, sans-serif; }
.achGrid > div { min-width: 0; }
@media (max-height: 560px) and (min-width: 560px) { .achBox { width: min(780px, 96vw); padding: 10px 12px; } .achBox h3 { font-size: 19px; margin-bottom: 8px; }
  .achGrid { display: grid; grid-template-columns: min(calc(100vh - 110px), 340px) 1fr; gap: 12px; align-items: start; } .achBtns { margin-top: 0; } .achBtns button.main { padding: 9px; } }
.achNote { margin-top: 8px; font-size: 12.5px; color: #d9c7a5; min-height: 1.2em; }
.achList { display: flex; flex-direction: column; gap: 7px; }
.achRow { display: flex; align-items: center; gap: 10px; background: rgba(0,0,0,.28); border: 1px solid #6b4f2f; border-radius: 10px; padding: 7px 8px; }
.achRow i { flex: none; width: 38px; height: 38px; border-radius: 50%; display: grid; place-items: center; font-style: normal; font-size: 20px; background: radial-gradient(circle at 35% 30%, #ffe39a, #e6a43a 55%, #a5661c); }
.achRow div { flex: 1; min-width: 0; } .achRow b { display: block; font: 400 16px 'Lilita One', system-ui, sans-serif; color: #fff; }
.achRow small { display: block; color: #d9c7a5; font-size: 12px; }
.achEmpty { color: #d9c7a5; padding: 16px 4px; text-align: center; }
.achSum { color: #d9c7a5; font-size: 13px; margin: -4px 0 10px; }
`;

export interface AchShareCtx {
  /** player name on the card ('' = guest) */
  name: () => string;
  /** my game link (with my friend invite code when logged in) */
  url: () => Promise<string>;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
const FREE_LINE = 'FREE · NO PAY-TO-WIN · NO DOWNLOAD';

const imgs: Record<string, Promise<HTMLImageElement | null>> = {};
const loadImg = (src: string) => (imgs[src] ??= new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; }));

/** the square share card (1080²): picture, logo, trophy, title, player, stat, joyjoy.gg + "free" line */
export async function achCard(a: Ach, player: string): Promise<Blob | null> {
  const W = 1080, c = document.createElement('canvas'); c.width = c.height = W;
  const g = c.getContext('2d'); if (!g) return null;
  try { await (document as any).fonts?.load?.('80px "Lilita One"'); } catch { /* system font */ }
  const [bg, logo] = await Promise.all([loadImg('lobby-bg.jpg'), loadImg('logo.webp?v=3')]);
  g.fillStyle = '#22160b'; g.fillRect(0, 0, W, W);
  if (bg) { const s = W / bg.height; g.drawImage(bg, (W - bg.width * s) / 2, 0, bg.width * s, W); }
  const sh = g.createLinearGradient(0, 0, 0, W); sh.addColorStop(0, 'rgba(15,9,4,.55)'); sh.addColorStop(.45, 'rgba(15,9,4,.35)'); sh.addColorStop(1, 'rgba(15,9,4,.92)');
  g.fillStyle = sh; g.fillRect(0, 0, W, W);
  if (logo) { const w = 560, h = w * logo.height / logo.width; g.drawImage(logo, (W - w) / 2, 34, w, h); }
  const F = (sz: number, b = false) => `${b ? '700 ' : ''}${sz}px "Lilita One", system-ui, sans-serif`;
  const fit = (txt: string, max: number, sz: number) => { let s = sz; g.font = F(s); while (s > 26 && g.measureText(txt).width > max) { s -= 3; g.font = F(s); } return s; };
  g.textAlign = 'center'; g.textBaseline = 'middle';
  // trophy medal
  const cy = 470;
  const glow = g.createRadialGradient(W / 2, cy, 40, W / 2, cy, 250); glow.addColorStop(0, 'rgba(255,205,100,.55)'); glow.addColorStop(1, 'rgba(255,205,100,0)');
  g.fillStyle = glow; g.fillRect(0, cy - 260, W, 520);
  const med = g.createRadialGradient(W / 2 - 40, cy - 45, 20, W / 2, cy, 130); med.addColorStop(0, '#ffe9a8'); med.addColorStop(.55, '#e6a43a'); med.addColorStop(1, '#8d5516');
  g.beginPath(); g.arc(W / 2, cy, 125, 0, Math.PI * 2); g.fillStyle = med; g.fill(); g.lineWidth = 10; g.strokeStyle = '#fff3cf'; g.stroke();
  g.font = '130px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; g.fillText(a.icon, W / 2, cy + 8);
  // text
  g.fillStyle = '#e6b660'; g.font = F(40); g.fillText(tr('ACHIEVEMENT UNLOCKED'), W / 2, 650);
  const title = tr(a.title); fit(title, W - 120, 92); g.fillStyle = '#ffffff';
  g.lineWidth = 10; g.strokeStyle = 'rgba(0,0,0,.55)'; g.strokeText(title, W / 2, 735); g.fillText(title, W / 2, 735);
  g.fillStyle = '#f2e4c8'; g.font = '600 36px system-ui, sans-serif';
  let d = tr(a.desc); while (g.measureText(d).width > W - 140 && d.length > 10) d = d.slice(0, -2); if (d !== tr(a.desc)) d = d.trimEnd() + '…';
  g.fillText(d, W / 2, 810);
  const who = [player ? `${tr('by')} ${player}` : '', a.stat ? tr(a.stat) : ''].filter(Boolean).join('  ·  ');
  if (who) { g.fillStyle = '#e6b660'; fit(who, W - 160, 40); g.fillText(who, W / 2, 870); }
  // bottom band
  g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(0, W - 130, W, 130);
  g.fillStyle = '#ff9a2e'; g.fillRect(0, W - 130, W, 5);
  g.font = F(50); g.textAlign = 'left';
  const x = pixLogo(g, 60, W - 60, 6);
  g.fillStyle = '#fbf0d8'; g.font = '700 30px system-ui, sans-serif'; g.fillText('/fallscar', x + 6, W - 80);
  g.textAlign = 'right'; g.fillStyle = '#ffd58a'; g.font = '800 26px system-ui, sans-serif'; g.fillText(tr('Play free in your browser'), W - 56, W - 82);
  g.textAlign = 'center'; g.fillStyle = '#d9c7a5'; g.font = '700 24px system-ui, sans-serif'; g.fillText(tr(FREE_LINE), W / 2, W - 34);
  return new Promise((ok) => c.toBlob((b) => ok(b), 'image/png'));
}

function pixLogo(g: CanvasRenderingContext2D, x: number, bottom: number, u: number): number { /* joyjoy.gg pixel logo (same 7x7 glyphs as tools/make_logo_icons.py + the site header) */
    const G7: Record<string, string[]> = { J: ['....XXX', '.....XX', '.....XX', '.....XX', 'XX...XX', 'XX...XX', '.XXXXX.'], O: ['..XXX..', '.XX.XX.', 'XX...XX', 'XX...XX', 'XX...XX', '.XX.XX.', '..XXX..'],
      Y: ['XX..XX.', 'XX..XX.', 'XX..XX.', '.XXXX..', '..XX...', '..XX...', '..XX...'], g: ['.......', '.XXXXXX', 'XX...XX', 'XX...XX', '.XXXXXX', '.....XX', '.XXXXX.'], '.': ['.......', '.......', '.......', '.......', '.......', 'XX.....', 'XX.....'] };
    function word(t: string, x0: number, s: number, col: string, sh: string): number {
      ([[sh, Math.max(1, Math.round(s * .5))], [col, 0]] as [string, number][]).forEach(function (L) {
        var cx = x0; g.fillStyle = L[0];
        for (var i = 0; i < t.length; i++) { var rows = G7[t[i]]; for (var y = 0; y < 7; y++) for (var k = 0; k < 7; k++) if (rows[y][k] === 'X') g.fillRect(cx + k * s + L[1], bottom - (7 - y) * s + L[1], s, s); cx += (t[i] === '.' ? 3 : 8) * s; }
      });
      var w = 0; for (var j = 0; j < t.length; j++) w += (t[j] === '.' ? 3 : 8) * s; return x0 + w;
    }
    var s2 = Math.max(2, Math.round(u * .6));
    var e = word('JOYJOY', x, u, '#ffd23f', '#e8405f');
    return word('.gg', e + u, s2, '#3fd2ff', '#2a2370');
  }

export class Achievements {
  private toast: HTMLDivElement;
  private share: HTMLDivElement;
  private hist: HTMLDivElement;
  private queue: Ach[] = [];
  private cur: Ach | null = null;
  private last: Ach | null = null;
  private t = 0;
  private gap = 0;
  private blobUrl = '';
  /** what the history window lists (newest first) */
  list: () => Ach[] = () => [];
  /** called when a window opens/closes (the game drops mouse lock first) */
  onOpen: () => void = () => {};
  constructor(private ctx: AchShareCtx) {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.toast = document.createElement('div'); this.toast.id = 'achToast'; document.body.appendChild(this.toast);
    this.share = document.createElement('div'); this.share.id = 'achShare'; document.body.appendChild(this.share);
    this.hist = document.createElement('div'); this.hist.id = 'achHist'; document.body.appendChild(this.hist);
    this.toast.addEventListener('pointerup', (e) => { if ((e.target as HTMLElement).closest('.as') && this.cur) { e.stopPropagation(); this.openShare(this.cur); } });
    for (const el of [this.toast, this.share, this.hist]) for (const ev of ['pointerdown', 'touchstart', 'mousedown']) el.addEventListener(ev, (e) => { if ((e.target as HTMLElement).closest('button,a,.achBox')) e.stopPropagation(); });
    this.share.addEventListener('click', (e) => this.shareClick(e));
    this.hist.addEventListener('click', (e) => {
      const tg = e.target as HTMLElement;
      if (tg === this.hist || tg.closest('[data-a="x"]')) return this.closeHist();
      const i = (tg.closest('[data-i]') as HTMLElement | null)?.dataset.i;
      if (i != null) { const a = this.list()[+i]; if (a) this.openShare(a); }
    });
    addEventListener('keydown', (e) => {
      if (e.code === 'Escape' && this.share.classList.contains('on')) { this.closeShare(); e.stopPropagation(); }
      else if (e.code === 'Escape' && this.hist.classList.contains('on')) { this.closeHist(); e.stopPropagation(); }
    }, true);
  }
  push(list: Ach[]) { this.queue.push(...list); }
  /** PC key P: share the one on screen (or the last one shown) */
  shareLast() { const a = this.cur ?? this.last; if (a) { this.openShare(a); return true; } return false; }
  get busy() { return this.share.classList.contains('on') || this.hist.classList.contains('on'); }
  clear() { this.queue = []; this.cur = null; this.t = 0; this.toast.classList.remove('show'); }
  update(dt: number) {
    if (this.cur) {
      this.t -= dt;
      if (this.t <= 0) { this.toast.classList.remove('show'); this.cur = null; this.gap = .4; }
      return;
    }
    if ((this.gap -= dt) > 0) return;
    const a = this.queue.shift(); if (!a) return;
    this.cur = this.last = a; this.t = this.queue.length ? 4.5 : 6.5;
    const touch = matchMedia('(pointer:coarse)').matches;
    this.toast.innerHTML = `<div class="ai">${a.icon}</div><div class="ab"><div class="ah">${esc(tr('Achievement unlocked'))}</div><div class="at">${esc(tr(a.title))}</div><div class="ad">${esc(tr(a.desc))}</div></div>`
      + `<button class="as">📣<small>${esc(tr(touch ? 'Share' : 'P · Share'))}</small></button>${this.queue.length ? `<span class="aq">+${this.queue.length}</span>` : ''}`;
    this.toast.classList.add('show');
  }

  // ---- share panel ----
  private sh: { a: Ach; blob: Blob | null; url: string; text: string } | null = null;
  async openShare(a: Ach) {
    this.onOpen();
    this.sh = { a, blob: null, url: '', text: '' };
    this.share.innerHTML = `<div class="achBox"><h3>📣 ${esc(tr('Share your achievement'))}<button data-a="x">✕</button></h3><div class="achGrid"><img class="card" alt=""><div><div class="achBtns">…</div><div class="achNote"></div></div></div></div>`;
    this.share.classList.add('on');
    const cur = this.sh;
    const [blob, url] = await Promise.all([achCard(a, this.ctx.name()).catch(() => null), this.ctx.url().catch(() => 'https://www.joyjoy.gg/fallscar/')]);
    if (this.sh !== cur) return;
    cur.blob = blob; cur.url = url;
    cur.text = `${tr(a.share)}\n🎮 ${tr('Free to play in your browser — no download, no pay-to-win.')}`;
    if (this.blobUrl) URL.revokeObjectURL(this.blobUrl);
    this.blobUrl = blob ? URL.createObjectURL(blob) : '';
    const img = this.share.querySelector('img.card') as HTMLImageElement;
    if (this.blobUrl) img.src = this.blobUrl; else img.style.display = 'none';
    const enc = encodeURIComponent, full = `${cur.text} ${url}`;
    this.share.querySelector('.achBtns')!.innerHTML =
      ('share' in navigator ? `<button class="main" data-a="native">📤 ${esc(tr('Share…'))}</button>` : '')
      + `<a target="_blank" rel="noopener" style="background:#1877f2" href="https://www.facebook.com/sharer/sharer.php?u=${enc(url)}">Facebook</a>`
      + `<a target="_blank" rel="noopener" style="background:#25d366" href="https://wa.me/?text=${enc(full)}">WhatsApp</a>`
      + `<a target="_blank" rel="noopener" style="background:#111" href="https://x.com/intent/post?text=${enc(cur.text)}&url=${enc(url)}">X</a>`
      + `<button data-a="text">📋 ${esc(tr('Copy text'))}</button><button data-a="link">🔗 ${esc(tr('Copy link'))}</button>`
      + (blob ? `<button data-a="save">💾 ${esc(tr('Save image'))}</button>` : '');
    this.note('For Discord and Instagram: save the image or copy the text, then post it there.');
  }
  private note(s: string) { const n = this.share.querySelector('.achNote'); if (n) n.textContent = tr(s); }
  private closeShare() { this.share.classList.remove('on'); this.sh = null; }
  private async shareClick(e: MouseEvent) {
    const tg = e.target as HTMLElement;
    if (tg === this.share || tg.closest('[data-a="x"]')) return this.closeShare();
    const act = (tg.closest('[data-a]') as HTMLElement | null)?.dataset.a, s = this.sh;
    if (!act || !s) return;
    const copy = async (txt: string, ok: string) => { try { await navigator.clipboard.writeText(txt); this.note(ok); } catch { window.prompt(tr('Copy this:'), txt); } };
    if (act === 'native') {
      const file = s.blob ? new File([s.blob], 'fallscar-achievement.png', { type: 'image/png' }) : null;
      const data: ShareData = { title: 'Fallscar', text: s.text, url: s.url };
      try {
        if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ ...data, files: [file] });
        else await navigator.share(data);
      } catch (err) { if ((err as Error)?.name !== 'AbortError') this.note('Sharing didn\'t work here — copy the text or save the image instead.'); }
    } else if (act === 'text') await copy(`${s.text} ${s.url}`, 'Text copied — paste it anywhere.');
    else if (act === 'link') await copy(s.url, 'Link copied.');
    else if (act === 'save' && this.blobUrl) {
      const a = document.createElement('a'); a.href = this.blobUrl; a.download = 'fallscar-achievement.png'; document.body.appendChild(a); a.click(); a.remove();
      this.note('Image saved — post it on Instagram, Discord or anywhere you like.');
    }
  }

  // ---- history ----
  openHist() {
    this.onOpen();
    const L = this.list();
    this.hist.innerHTML = `<div class="achBox"><h3>🏆 ${esc(tr('Achievements'))}<button data-a="x">✕</button></h3>`
      + `<div class="achSum">${esc(tr(L.length === 1 ? '1 achievement unlocked' : `${L.length} achievements unlocked`))}</div>`
      + (L.length ? `<div class="achList">${L.map((a, i) => `<div class="achRow"><i>${a.icon}</i><div><b>${esc(tr(a.title))}</b><small>${esc(tr(a.desc))} · ${new Date(a.t).toLocaleDateString()}</small></div><button data-i="${i}">📣</button></div>`).join('')}</div>`
        : `<div class="achEmpty">${esc(tr('Nothing yet. Build a base, beat a boss or finish a task — every achievement shows up here and you can share it any time.'))}</div>`)
      + '</div>';
    this.hist.classList.add('on');
  }
  closeHist() { this.hist.classList.remove('on'); }
}
