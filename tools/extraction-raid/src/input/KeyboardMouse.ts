import type { InputState } from './InputState';

const MOUSE_SENS = 0.0022;

export class KeyboardMouse {
  private keys = new Set<string>();
  enabled = true; // keyboard movement
  uiOpen = false; // inventory open: mouse goes to the UI
  onLockLost: () => void = () => {};

  constructor(private input: InputState, private canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (!this.enabled) return;
      if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyC', 'ControlLeft', 'ControlRight', 'KeyR'].includes(e.code)) e.preventDefault();
      if (e.code === 'KeyR' && !e.repeat) input.pressReload();
      if (e.code === 'Space' && !this.keys.has('Space')) input.pressJump();
      if (e.code === 'KeyE' && !e.repeat) input.pressUse();
      if (e.code === 'Digit1') input.weapon = 0;
      if (e.code === 'Digit2') input.weapon = 1;
      if (e.code === 'Digit3') input.weapon = 2;
      const q = ['Digit4', 'Digit5', 'Digit6', 'Digit7'].indexOf(e.code);
      if (q >= 0 && !e.repeat) input.useQuick(q);
      if (e.code === 'KeyQ' && !e.repeat) input.toggleWeapon();
      if (e.code === 'KeyB' && !e.repeat) input.toggleHammer(); // build hammer (Dec 2026)
      if (input.weapon === 3 && !e.repeat) {
        if (e.code === 'KeyF') input.build[1] = (input.build[1] + 1) % 3; // wood → metal → brick
        if (e.code === 'KeyR') input.build[2] = (input.build[2] + 1) & 3; // turn the ramp
      }
      this.keys.add(e.code); this.sync();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); this.sync(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.input.fire = false; this.input.aim = false; this.sync(); });

    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.uiOpen) return;
      if (!this.locked() && this.lockSupported()) { this.requestLock(); return; }
      if (e.button === 0) input.fire = true;
      if (e.button === 2) input.aim = true;
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; if (e.button === 2) input.aim = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => { if (this.enabled && !this.uiOpen && Math.abs(e.deltaY) > 2) input.wheel(Math.sign(e.deltaY)); }, { passive: true });
    window.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.uiOpen) return;
      // Without pointer lock (e.g. sandboxed frame) fall back to drag-look while a button is held.
      if (this.locked() || (!this.lockSupported() && e.buttons)) input.look(e.movementX * MOUSE_SENS, e.movementY * MOUSE_SENS);
    });
  }

  lockSupported() { return 'requestPointerLock' in this.canvas && !lockFailed; }
  locked() { return document.pointerLockElement === this.canvas; }
  requestLock() {
    try {
      const r: any = this.canvas.requestPointerLock();
      if (r && r.catch) r.catch(() => this.lockError());
    } catch { this.lockError(); }
  }

  /** Only fall back to drag-look if pointer lock never worked (sandboxed frame); otherwise ask for a click. */
  private lockError() { if (!lockWorked) lockFailed = true; else this.onLockLost(); }

  private sync() {
    const k = this.keys, i = this.input;
    i.moveZ = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    i.moveX = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    i.sprint = k.has('ShiftLeft') || k.has('ShiftRight');
    i.crouch = k.has('KeyC') || k.has('ControlLeft') || k.has('ControlRight');
    i.jumpHeld = k.has('Space');
  }
}
let lockFailed = false;
let lockWorked = false;
document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) lockWorked = true; });
document.addEventListener('pointerlockerror', () => { if (!lockWorked) lockFailed = true; });
