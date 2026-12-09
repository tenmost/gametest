// Device-independent input state. Keyboard/mouse and touch both write into this;
// the game turns it into an InputCmd once per frame.
import { Btn, InputCmd } from '../sim/protocol';

export class InputState {
  moveX = 0; moveZ = 0;
  yaw = 0; pitch = 0;
  fire = false; sprint = false; crouch = false; jumpHeld = false;
  aim = false;
  /** Look sensitivity multiplier (lower while zoomed in). */
  lookScale = 1;
  /** Player's sensitivity setting. */
  sens = 1;
  weapon = 2; // selected weapon: 0 primary, 1 secondary, 2 melee, 3 = build hammer
  /** Build hammer setting: [piece index (sim/building PIECES), material 0 wood / 1 metal, extra rotation 0..3]. */
  build: [number, number, number] = [1, 0, 0];
  /** weapon to go back to when the hammer is put away */
  private lastWeapon = 2;
  /** B: take the build hammer out / put it away */
  toggleHammer() { if (this.weapon === 3) this.weapon = this.lastWeapon; else { this.lastWeapon = this.weapon; this.weapon = 3; } }
  /** Set by the game: mouse wheel while the hammer is out (pick the piece). */
  wheel: (dir: number) => void = (dir) => this.toggleWeapon(dir);
  /** Set by the game: step to the next weapon slot that holds a weapon. */
  cycleWeapon: (dir: number) => void = () => {};
  /** Set by the game: use hotbar consumable slot (0-based). */
  useQuick: (i: number) => void = () => {};
  private jumpLatch = false; // survives until a sim tick consumes it
  private useLatch = false;
  private reloadLatch = false;
  private seq = 0;

  look(dYaw: number, dPitch: number) {
    const k = this.lookScale * this.sens;
    this.yaw += dYaw * k;
    this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + dPitch * k));
  }
  pressJump() { this.jumpLatch = true; }
  pressUse() { this.useLatch = true; }
  pressReload() { this.reloadLatch = true; }
  toggleWeapon(dir = 1) { this.cycleWeapon(dir); }

  buildCmd(): InputCmd {
    let b = 0;
    if (this.fire) b |= Btn.Fire;
    if (this.jumpHeld || this.jumpLatch) b |= Btn.Jump;
    if (this.crouch) b |= Btn.Crouch;
    if (this.sprint) b |= Btn.Sprint;
    if (this.useLatch) b |= Btn.Interact;
    if (this.aim) b |= Btn.Aim;
    if (this.reloadLatch) b |= Btn.Reload;
    return { seq: ++this.seq, moveX: this.moveX, moveZ: this.moveZ, yaw: this.yaw, pitch: this.pitch, buttons: b, weapon: this.weapon, ...(this.weapon === 3 ? { bs: [this.build[0], this.build[1], this.build[2]] as [number, number, number] } : {}) };
  }
  /** Called after a tick used the command, so a tap shorter than one tick still jumps. */
  consumed() { this.jumpLatch = false; this.useLatch = false; this.reloadLatch = false; }

  reset() { this.moveX = this.moveZ = 0; this.fire = this.sprint = this.jumpHeld = this.aim = false; }
}
