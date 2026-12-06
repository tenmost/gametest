// PUBG-Mobile-style touch controls (landscape).
// Left: fixed analogue joystick; push it past the ring (forward) to sprint, release there to lock sprint.
// Right: swipe anywhere free to look; FIRE (drag it to aim while firing), AIM, JUMP, CROUCH, RELOAD,
// and a contextual loot/interact button. Every finger is tracked by pointer id, so moving, looking
// and attacking work together. Fingers that start on a button never rotate the camera
// (except FIRE, which is meant to aim while held).
import type { InputState } from './InputState';

const LOOK_SENS = 0.0048;

type Role =
  | { kind: 'joy'; ox: number; oy: number }
  | { kind: 'look'; lx: number; ly: number }
  | { kind: 'fire'; lx: number; ly: number }
  | { kind: 'btn' };

export class TouchControls {
  root: HTMLDivElement;
  enabled = true;
  sprintLocked = false;
  onBag: () => void = () => {};
  private roles = new Map<number, Role>();
  private joyBase: HTMLDivElement;
  private joyKnob: HTMLDivElement;
  private joyLock: HTMLDivElement;
  private useBtn: HTMLButtonElement;
  private joyZone: HTMLDivElement;
  private inSprintZone = false;
  /** Custom resting place of the joystick (HUD layout), '' = default CSS position. */
  private joyHome = { left: '', top: '' };

  constructor(private input: InputState) {
    const root = (this.root = document.createElement('div'));
    root.id = 'touch';
    root.innerHTML = `
      <div class="joy-zone"></div>
      <div class="joy-base"><div class="joy-lock">⇡ SPRINT</div><div class="joy-knob"></div></div>
      <button data-b="use" class="tb use"><span class="use-k">USE</span><span class="use-l"></span></button>
      <button data-b="reload" class="tb reload">RELOAD</button>
      <button data-b="jump" class="tb jump">JUMP</button>
      <button data-b="aim" class="tb aim">AIM</button>
      <button data-b="crouch" class="tb crouch">CROUCH</button>
      <button data-b="fire" class="tb fire">ATTACK</button>`;
    document.body.appendChild(root);
    this.joyBase = root.querySelector('.joy-base')!;
    this.joyKnob = root.querySelector('.joy-knob')!;
    this.joyLock = root.querySelector('.joy-lock')!;
    this.useBtn = root.querySelector('[data-b=use]')!;
    this.joyZone = root.querySelector('.joy-zone')!;

    root.addEventListener('pointerdown', (e) => this.down(e), { passive: false });
    window.addEventListener('pointermove', (e) => this.move(e), { passive: false });
    window.addEventListener('pointerup', (e) => this.up(e));
    window.addEventListener('pointercancel', (e) => this.up(e));
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  show(v: boolean) { this.root.style.display = v ? 'block' : 'none'; }

  /** Release every finger and stop movement (used when the inventory opens). */
  releaseAll() {
    this.roles.clear();
    this.resetJoystick();
    this.cancelSprintLock();
    this.input.moveX = this.input.moveZ = 0;
    this.input.fire = false;
    this.mark('fire', false);
  }

  setFireLabel(t: string) { const b = this.root.querySelector('[data-b=fire]')!; if (b.textContent !== t) b.textContent = t; }
  setUse(label: string | null) {
    this.useBtn.classList.toggle('show', !!label);
    const l = this.useBtn.querySelector('.use-l')!;
    if (label && l.textContent !== label) l.textContent = label;
  }
  setReload(visible: boolean) { this.root.querySelector('[data-b=reload]')!.classList.toggle('show', visible); }
  setAimAvailable(v: boolean) {
    this.root.querySelector('[data-b=aim]')!.classList.toggle('dim', !v);
    if (!v && this.input.aim) { this.input.aim = false; this.mark('aim', false); }
  }
  syncToggles() { this.mark('crouch', this.input.crouch); this.mark('aim', this.input.aim); }

  /** HUD layout: move the joystick's resting place (centre, screen fractions); its touch area follows it. */
  setJoyHome(x: number | null, y: number | null, s: number) {
    const z = this.joyZone.style;
    if (x === null || y === null) {
      this.joyHome = { left: '', top: '' };
      z.left = z.top = z.width = z.height = z.bottom = '';
    } else {
      this.joyHome = { left: `${x * 100}%`, top: `${y * 100}%` };
      const w = Math.min(1, 0.4 * Math.max(1, s)), h = 0.76 * Math.max(1, s * 0.9);
      const l = Math.min(1 - w, Math.max(0, x - w / 2)), t = Math.min(1 - Math.min(1, h), Math.max(0.06, y - h / 2));
      z.left = `${l * 100}%`; z.width = `${w * 100}%`; z.top = `${t * 100}%`; z.height = `${Math.min(1 - t, h) * 100}%`; z.bottom = 'auto';
    }
    if (![...this.roles.values()].some((r) => r.kind === 'joy')) { this.joyBase.style.left = this.joyHome.left; this.joyBase.style.top = this.joyHome.top; }
  }

  private joyRadius() { return this.joyBase.offsetWidth / 2 || 60; }

  private down(e: PointerEvent) {
    if (!this.enabled || e.pointerType === 'mouse') return;
    e.preventDefault();
    const b = (e.target as HTMLElement).closest('button')?.getAttribute('data-b');
    const i = this.input;
    if (b) {
      if (b === 'fire') { i.fire = true; this.roles.set(e.pointerId, { kind: 'fire', lx: e.clientX, ly: e.clientY }); this.mark('fire', true); return; }
      this.roles.set(e.pointerId, { kind: 'btn' });
      if (b === 'use') i.pressUse();
      else if (b === 'jump') i.pressJump();
      else if (b === 'reload') i.pressReload();
      else if (b === 'crouch') { i.crouch = !i.crouch; this.mark('crouch', i.crouch); }
      else if (b === 'aim') { i.aim = !i.aim; this.mark('aim', i.aim); }
      return;
    }
    const onJoySide = (e.target as HTMLElement).closest('.joy-zone, .joy-base');
    const hasJoy = [...this.roles.values()].some((r) => r.kind === 'joy');
    if (onJoySide && !hasJoy) {
      this.cancelSprintLock();
      // The joystick jumps to where the thumb lands (within the left zone) and returns on release.
      this.joyBase.classList.add('held');
      this.joyBase.style.left = `${e.clientX}px`;
      this.joyBase.style.top = `${e.clientY}px`;
      this.roles.set(e.pointerId, { kind: 'joy', ox: e.clientX, oy: e.clientY });
      this.updateJoy(0, 0);
    } else {
      this.roles.set(e.pointerId, { kind: 'look', lx: e.clientX, ly: e.clientY });
    }
  }

  private move(e: PointerEvent) {
    const r = this.roles.get(e.pointerId);
    if (!r) return;
    e.preventDefault();
    if (r.kind === 'joy') this.updateJoy(e.clientX - r.ox, e.clientY - r.oy);
    else if (r.kind === 'look' || r.kind === 'fire') {
      this.input.look((e.clientX - r.lx) * LOOK_SENS, (e.clientY - r.ly) * LOOK_SENS);
      r.lx = e.clientX; r.ly = e.clientY;
    }
  }

  private updateJoy(dx: number, dy: number) {
    const R = this.joyRadius();
    const d = Math.hypot(dx, dy);
    // Sprint zone: pushed well past the ring, mostly forward.
    this.inSprintZone = d > R * 1.35 && -dy > Math.abs(dx) * 1.2;
    const k = d > R ? R / d : 1;
    const kx = dx * k, ky = dy * k;
    this.joyKnob.style.transform = `translate(calc(-50% + ${kx}px), calc(-50% + ${ky}px))`;
    const dead = 0.12, nx = kx / R, ny = -ky / R;
    this.input.moveX = Math.abs(nx) < dead ? 0 : nx;
    this.input.moveZ = Math.abs(ny) < dead ? 0 : ny;
    this.input.sprint = this.inSprintZone;
    this.joyBase.classList.toggle('sprinting', this.inSprintZone);
  }

  private up(e: PointerEvent) {
    const r = this.roles.get(e.pointerId);
    if (!r) return;
    this.roles.delete(e.pointerId);
    if (r.kind === 'joy') {
      if (this.inSprintZone) {
        // Released in the sprint zone: keep running forward until the joystick is touched again.
        this.sprintLocked = true;
        this.input.moveX = 0; this.input.moveZ = 1; this.input.sprint = true;
        this.joyBase.classList.add('locked');
      } else {
        this.input.moveX = this.input.moveZ = 0; this.input.sprint = false;
      }
      this.resetJoystick();
    } else if (r.kind === 'fire') {
      this.input.fire = false; this.mark('fire', false);
    }
  }

  private resetJoystick() {
    this.inSprintZone = false;
    this.joyBase.classList.remove('held', 'sprinting');
    this.joyBase.style.left = this.joyHome.left; this.joyBase.style.top = this.joyHome.top;
    this.joyKnob.style.transform = 'translate(-50%,-50%)';
  }

  cancelSprintLock() {
    if (!this.sprintLocked) return;
    this.sprintLocked = false;
    this.joyBase.classList.remove('locked');
    this.input.moveZ = 0; this.input.sprint = false;
  }

  private mark(b: string, on: boolean) { this.root.querySelector(`[data-b=${b}]`)?.classList.toggle('on', on); }
}
