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
      <button data-d="skip">Raid clock +5 min <kbd>T</kbd></button>
      <button data-d="tp">Teleport to dungeon entrances <kbd>Y</kbd></button>
      <button data-d="fill">Fill backpack</button>
      <button data-d="gear">Test gear → stash</button>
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
    if (cmd === 'reset' || cmd === 'gear') { this.onLobbyCmd(cmd); return; }
    const w = this.world();
    const p = w?.players.get(this.id);
    if (!w || !p) return;
    if (cmd === 'dmg') w.devDamage(this.id, 20);
    if (cmd === 'kill') w.devKill(this.id);
    if (cmd === 'kit') { w.addItem(p, 'akr47', 1); w.addItem(p, 'rounds_hp', 60); w.addItem(p, 'bandage', 3); w.addItem(p, 'water', 1); w.addItem(p, 'food', 2); }
    if (cmd === 'skip') w.devSkipTime(300);
    if (cmd === 'tp') {
      // v1.221.0: cycle through the hidden dungeon entrances (there are no exits any more)
      const all = w.map.entrances ?? [];
      if (!all.length) return;
      const ex = all[this.tpIndex++ % all.length];
      const c = { x: (ex.min.x + ex.max.x) / 2, z: (ex.min.z + ex.max.z) / 2 };
      p.pos = { x: c.x, y: ex.max.y - 1.5, z: c.z }; p.prevPos = { ...p.pos }; p.vel = { x: 0, y: 0, z: 0 };
    }
    if (cmd === 'fill') w.addItem(p, 'bandage', 20);
  }
  key(code: string) {
    if (code === 'KeyK') this.run('dmg');
    else if (code === 'KeyG') this.run('kit');
    else if (code === 'KeyT') this.run('skip');
    else if (code === 'KeyY') this.run('tp');
    else if (code === 'Backquote') this.toggle();
  }
}
