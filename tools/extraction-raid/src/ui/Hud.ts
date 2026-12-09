export class Hud {
  private el = (id: string) => document.getElementById(id)!;
  private fps = this.el('fps');
  private ammo = this.el('ammo');
  private draw = this.el('drawFill');
  private hit = this.el('hitmark');
  private msg = this.el('msg');
  private hpFill = this.el('hpfill');
  private hpNum = this.el('hpnum');
  private status = this.el('status');
  private timer = this.el('raidtimer');
  private lastStatus = '';
  private lastTimer = '';
  private prompt = this.el('prompt');
  private carried = this.el('carried');
  private lastCarried = '';
  private hitT = 0;
  private msgT = 0;

  /** work = milliseconds the game itself needs per frame (simulation + drawing); far below 1000/FPS = the browser/display limits FPS. */
  stats(fps: number, res: number, gl: number, work?: number) {
    this.fps.textContent = `${fps.toFixed(0)} FPS${work !== undefined ? ` · ${work.toFixed(1)} ms` : ''} · ${res}% res · WebGL${gl}`;
    this.fps.className = fps >= 55 ? 'good' : fps >= 40 ? 'ok' : 'bad';
  }
  setWeapon(name: string, arrows: number | null, label = 'Arrows', mag?: string) {
    const t = mag !== undefined ? `${name} · ${mag}` : arrows === null ? name : `${name} · ${label} ${arrows}`;
    if (this.ammo.textContent !== t) this.ammo.textContent = t;
  }
  setHp(hp: number) {
    const t = String(hp);
    if (this.hpNum.textContent === t) return;
    this.hpNum.textContent = t;
    this.hpFill.style.width = `${hp}%`;
    this.hpFill.className = hp <= 30 ? 'low' : hp <= 60 ? 'mid' : '';
  }
  /** Small status chips under the health bar, e.g. bandaging progress, crouched, sprint lock. */
  setStatus(chips: [string, string][]) {
    const key = chips.map((c) => c.join(':')).join('|');
    if (key === this.lastStatus) return;
    this.lastStatus = key;
    this.status.innerHTML = chips.map(([cls, text]) => `<span class="chip ${cls}">${text}</span>`).join('');
  }
  /** null = no clock (v1.221.0: the main map has no time limit; only dungeons count down) */
  setTimer(sec: number | null) {
    const box = this.timer.parentElement as HTMLElement | null;
    if (sec === null) { if (this.lastTimer !== 'off') { this.lastTimer = 'off'; if (box) box.style.visibility = 'hidden'; } return; }
    if (box && box.style.visibility) box.style.visibility = '';
    const s = Math.ceil(sec), t = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
    if (t === this.lastTimer) return;
    this.lastTimer = t;
    this.timer.textContent = t;
    this.timer.className = s === 0 ? 'over' : s <= 60 ? 'warn' : '';
  }
  private lootCard = this.el('lootcard');
  private lootUid = '';
  setLootCard(html: string | null, uid: string) {
    this.lootCard.style.display = html ? 'block' : 'none';
    if (html && uid !== this.lootUid) this.lootCard.innerHTML = html;
    this.lootUid = html ? uid : '';
  }
  setPrompt(t: string | null) {
    this.prompt.style.display = t ? 'block' : 'none';
    if (t && this.prompt.textContent !== t) this.prompt.textContent = t;
  }
  setCarried(lines: string[]) {
    const t = lines.join('\n');
    if (t !== this.lastCarried) { this.lastCarried = t; this.carried.textContent = t; this.carried.style.display = t ? '' : 'none'; }
  }
  setDraw(d: number) { this.draw.style.transform = `scaleX(${d})`; this.draw.parentElement!.style.opacity = d > 0 ? '1' : '0'; }
  hitMarker(head: boolean) { this.hit.className = head ? 'show head' : 'show'; this.hitT = 0.2; }
  message(t: string, secs = 1.6) { this.msg.textContent = t; this.msg.style.opacity = '1'; this.msgT = secs; }
  private bossbar = this.el('bossbar');
  private dmg = this.el('dmgflash');
  private dmgdir = this.el('dmgdir');
  private dmgT = 0;
  private lastBoss = '';
  setBoss(b: { name: string; hp: number; max: number } | null) {
    const key = b ? `${b.name}:${Math.ceil(b.hp)}` : '';
    if (key === this.lastBoss) return;
    this.lastBoss = key;
    this.bossbar.classList.toggle('show', !!b);
    if (!b) return;
    this.bossbar.querySelector('.bb-name')!.textContent = b.name;
    (this.bossbar.querySelector('.bb-fill') as HTMLElement).style.width = `${(b.hp / b.max) * 100}%`;
  }
  /** Red flash + arrow pointing to where the hit came from (angle relative to view, radians). */
  hurt(strength: number, rel: number | null) {
    this.dmg.style.transition = 'none';
    this.dmg.style.opacity = String(Math.min(1, 0.35 + strength / 40));
    void this.dmg.offsetWidth;
    this.dmg.style.transition = 'opacity .6s'; this.dmg.style.opacity = '0';
    if (rel !== null) { this.dmgdir.style.transform = `rotate(${rel}rad)`; this.dmgdir.style.opacity = '1'; this.dmgT = 1; }
  }
  private exbar = this.el('exbar');
  private lastEx = '';
  /** Extraction countdown panel (only the local player's own extraction). */
  setExtract(x: { id: string; progress: number; remaining: number; title?: string; hint?: string } | null) {
    const key = x ? `${x.id}:${x.remaining.toFixed(1)}:${x.title ?? ''}` : '';
    if (key === this.lastEx) return;
    this.lastEx = key;
    this.exbar.classList.toggle('show', !!x);
    if (!x) return;
    this.exbar.querySelector('.exb-t')!.textContent = x.title ?? `Extracting at ${x.id}`;
    this.exbar.querySelector('.exb-hint')!.textContent = x.hint ?? 'Stay inside the zone';
    this.exbar.classList.toggle('portal', !!x.title);
    this.exbar.querySelector('.exb-s')!.textContent = `${x.remaining.toFixed(1)}s`;
    (this.exbar.querySelector('.exb-fill') as HTMLElement).style.width = `${Math.min(100, x.progress * 100)}%`;
  }
  /** Dungeon objective tracker + FACTORY CLEARED banner (v1.162.0). */
  private dgTrack = this.el('dgTrack'); private dgBanner = this.el('dgBanner'); private lastDg = '';
  /** Tapped LEAVE NOW on the cleared banner (touch; on a computer the X key). */
  onLeave: (() => void) | null = null;
  touchMode = false;
  private clearAt?: number;
  setDungeon(d: { name?: string; short?: string; foes?: string; guards: number; guardsAll: number; boss: number; bossAll: number; clearT: number | null } | null) {
    const key = d ? `${d.guards}/${d.boss}/${d.clearT === null ? '' : Math.ceil(d.clearT)}/${this.touchMode}` : '';
    if (key === this.lastDg) return;
    this.lastDg = key;
    this.dgTrack.classList.toggle('show', !!d);
    this.dgBanner.classList.toggle('show', !!d && d.clearT !== null);
    if (!d) return;
    const row = (t: string, n: number, all: number) => `<div class="${n >= all ? 'done' : ''}"><i>${n >= all ? '✓' : ''}</i>${t}: <b>${n}/${all}</b></div>`;
    this.dgTrack.innerHTML = `<h4>${d.name ?? 'Abandoned Factory'}</h4>${row(d.foes === 'enemy' ? 'Enemies eliminated' : 'Guards eliminated', d.guards, d.guardsAll)}${row('Boss eliminated', d.boss, d.bossAll)}`;
    if (d.clearT !== null) {
      const n = Math.ceil(d.clearT);
      if (this.clearAt === undefined) { this.clearAt = performance.now(); setTimeout(() => { this.lastDg = ''; }, 4100); }
      this.dgBanner.classList.toggle('small', performance.now() - this.clearAt > 4000);
      this.dgBanner.innerHTML = `<b>${d.short ?? 'FACTORY'} CLEARED</b><span>${n > 0 ? `Grab the loot · leaving in ${n} s` : 'Take your time · leave when you are ready'}</span>`
        + `<button type="button" class="dgLeave">${this.touchMode ? 'LEAVE NOW' : '[X] Leave now'}</button>`;
      (this.dgBanner.querySelector('.dgLeave') as HTMLElement).onpointerup = (e) => { e.stopPropagation(); this.onLeave?.(); };
    } else this.clearAt = undefined;
  }
  update(dt: number) {
    if (this.hitT > 0 && (this.hitT -= dt) <= 0) this.hit.className = '';
    if (this.msgT > 0 && (this.msgT -= dt) <= 0) this.msg.style.opacity = '0';
    if (this.dmgT > 0 && (this.dmgT -= dt) <= 0) this.dmgdir.style.opacity = '0';
  }
}
