// Temporary developer-only tools. Kept apart from the player UI so they can be removed in one place.
import type { World } from '../sim/World';

export class DevTools {
  private panel: HTMLDivElement;
  /** Profile-level dev commands are handled by the game (they go through the profile service). */
  onLobbyCmd: (cmd: string) => void = () => {};
  constructor(private world: () => World | null, private id: number) {
    const btn = document.createElement('button');
    btn.id = 'devToggle'; btn.textContent = 'DEV';
    const panel = (this.panel = document.createElement('div'));
    panel.id = 'devPanel';
    panel.innerHTML = `<div class="dv-title">Developer tools <small>(testing only)</small></div>
      <button data-d="dmg">−20 HP <kbd>K</kbd></button>
      <button data-d="kill">Kill me</button>
      <button data-d="kit">Give test kit <kbd>G</kbd></button>
      <button data-d="key">Give bunker key</button>
      <button data-d="skip">Raid clock +5 min <kbd>T</kbd></button>
      <button data-d="tp">Teleport to my exits <kbd>Y</kbd></button>
      <button data-d="fill">Fill backpack</button>
      <button data-d="money">+$5,000</button>
      <button data-d="reset">Reset profile</button>
      <div class="dv-note">\` toggles this panel</div>`;
    document.body.append(btn, panel);
    const stop = (e: Event) => e.stopPropagation();
    btn.addEventListener('pointerdown', (e) => { stop(e); this.toggle(); });
    panel.addEventListener('pointerdown', stop);
    panel.querySelectorAll<HTMLButtonElement>('[data-d]').forEach((b) => b.addEventListener('click', () => this.run(b.dataset.d!)));
  }
  private tpIndex = 0;
  toggle() { this.panel.classList.toggle('show'); }
  run(cmd: string) {
    if (cmd === 'reset' || cmd === 'money') { this.onLobbyCmd(cmd); return; }
    const w = this.world();
    const p = w?.players.get(this.id);
    if (!w || !p) return;
    if (cmd === 'dmg') w.devDamage(this.id, 20);
    if (cmd === 'kill') w.devKill(this.id);
    if (cmd === 'kit') { w.addItem(p, 'bow', 1); w.addItem(p, 'arrows', 30); w.addItem(p, 'bandage', 3); w.addItem(p, 'water', 1); w.addItem(p, 'food', 2); }
    if (cmd === 'key') w.addItem(p, 'bunker_key', 1);
    if (cmd === 'skip') w.devSkipTime(300);
    if (cmd === 'tp') {
      // Cycle through this player's own exits, landing just outside each zone's entrance side.
      const ex = w.allowedExtracts(p)[this.tpIndex++ % 2];
      const c = { x: (ex.min.x + ex.max.x) / 2, z: (ex.min.z + ex.max.z) / 2 };
      p.pos = { x: c.x, y: 0, z: c.z }; p.prevPos = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 };
    }
    if (cmd === 'fill') w.addItem(p, 'watch', 20);
    if (cmd === 'reset' || cmd === 'money') this.onLobbyCmd(cmd);
  }
  key(code: string) {
    if (code === 'KeyK') this.run('dmg');
    else if (code === 'KeyG') this.run('kit');
    else if (code === 'KeyT') this.run('skip');
    else if (code === 'KeyY') this.run('tp');
    else if (code === 'Backquote') this.toggle();
  }
}
