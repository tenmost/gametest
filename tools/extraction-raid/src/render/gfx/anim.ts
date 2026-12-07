import { stepLength } from '../../sim/gait';
// PROCEDURAL ANIMATION for the skinned rig. No keyframes: every pose is computed each frame from the
// character's real movement and combat state, so it always matches the simulation.
//  • Gait: the planted foot moves back EXACTLY as far as the body moves forward (stance thigh angle solved
//    from the foot position, hips lowered by the leg's real height) → no sliding at any speed. Walk ↔ run
//    blend by speed; strafing turns the hips toward the movement and twists the chest back to the target.
//  • Upper body: idle breathing, aim twist/pitch, weapon-specific holds (axe, bow, stone thrower, heavy),
//    melee swings, bow draw / release, two-handed thrower aim + recoil, boss slam and charge.
//  • Hit reactions (spring), stun wobble, death fall.
import type { Rig } from './rig';

export type WeaponKind = 'none' | 'axe' | 'bow' | 'shooter' | 'heavy';
export interface AnimInput {
  vx: number; vz: number; // world velocity (m/s)
  yaw: number; // body facing (world)
  aimYaw?: number | null; aimPitch?: number; // where the upper body points (world yaw)
  weapon: WeaponKind;
  attack?: { kind: 'melee' | 'ranged' | 'slam' | 'charge'; phase: 'windup' | 'active' | 'recovery'; k: number } | null;
  draw?: number; // player bow / thrower draw 0..1 (lobby / remote players)
  stunned?: boolean; dead?: boolean; crouch?: boolean;
}

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => t * t * (3 - 2 * t);
const wrap = (a: number) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const damp = (cur: number, tgt: number, rate: number, dt: number) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));

type R = { x: number; y: number; z: number };
const Z = (): R => ({ x: 0, y: 0, z: 0 });

export class Animator {
  phase = 0; // gait cycle 0..2π (one full cycle = two steps)
  speed = 0; // smoothed horizontal speed in rig units
  run = 0; // 0 walk … 1 run
  hipYaw = 0; // lower body turned toward the movement (strafing)
  back = 0; // 1 = walking backwards
  t = Math.random() * 10;
  hitV = 0; hitX = 0; hitTw = 0; // hit spring (lean back) + twist
  deadT = -1; deathSide = 1;
  pose: Record<string, R> = {};
  private Lt: number; private Ls: number; private hipY: number; private footY: number;
  /** Debug/test: last stance foot (for the slide test). */
  stance: 'L' | 'R' | '-' = '-';
  // smoothed upper-body pose (rotations) so holds blend
  private sm: Record<string, R> = {};

  constructor(private rig: Rig, private scale = 1) {
    const r = rig.rest;
    this.Lt = -r.L.shinL.off[1]; this.Ls = -r.L.footL.off[1];
    this.hipY = r.L.hips.off[1]; this.footY = r.world.footL[1];
  }

  /** Strike: lean back + twist; side = which side was hit (±1). */
  hit(power = 1, side = Math.random() < 0.5 ? -1 : 1) { this.hitV -= 4.5 * power; this.hitTw += 0.25 * side * power; }

  update(dt: number, s: AnimInput) {
    const n = this.rig.nodes, root = this.rig.root;
    // Never let one bad input (e.g. a teleport frame) poison the accumulated state: NaN would hide the body forever.
    if (!isFinite(dt) || dt < 0) dt = 0;
    if (!isFinite(s.vx) || !isFinite(s.vz)) s = { ...s, vx: 0, vz: 0 };
    if (s.aimYaw != null && !isFinite(s.aimYaw)) s = { ...s, aimYaw: null };
    if (s.aimPitch != null && !isFinite(s.aimPitch)) s = { ...s, aimPitch: 0 };
    for (const k of Object.keys(this) as (keyof this)[]) { const v = this[k]; if (typeof v === 'number' && !isFinite(v)) (this as any)[k] = 0; }
    this.t += dt;
    if (s.dead) { this.deathPose(dt); return; }
    this.deadT = -1;

    // ---------------- movement in the body's frame
    const sc = this.scale;
    const fx = Math.sin(s.yaw), fz = Math.cos(s.yaw);
    const fwd = (s.vx * fx + s.vz * fz) / sc, side = (s.vx * fz - s.vz * fx) / sc;
    const spd = Math.hypot(fwd, side);
    this.speed = damp(this.speed, spd, 12, dt);
    this.run = damp(this.run, clamp((spd - 2.3) / 1.6, 0, 1), 6, dt);
    const moving = this.speed > 0.15;
    const dirRel = Math.atan2(side, fwd); // 0 = forward, ±π/2 = sideways, π = backwards
    const backwards = Math.abs(dirRel) > 1.9 ? 1 : 0;
    this.back = damp(this.back, backwards, 10, dt);
    const hipTarget = moving ? clamp(backwards ? wrap(dirRel - Math.PI) : dirRel, -1.0, 1.0) * 0.85 : 0;
    this.hipYaw = damp(this.hipYaw, hipTarget, 8, dt);

    // ---------------- gait: stride from speed (real distance → cycle phase)
    // cadence from the shared gait (sim/gait.ts) so the footstep sounds land on the feet; the leg pose uses a
    // capped length (long sprint strides would over-stretch the legs — the feet slide a little instead)
    const gaitLen = stepLength(this.speed);
    const stepLen = Math.min(gaitLen, lerp(0.75, 1.2, this.run)) * Math.min(1, 0.55 + this.speed * 0.22);
    this.phase += (this.speed * dt) / (2 * gaitLen) * Math.PI * 2 * (this.back > 0.5 ? -1 : 1);
    this.phase = ((this.phase % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const amp = clamp(this.speed / 0.6, 0, 1); // fade the cycle in from standing
    const kneeStance = lerp(0.08, 0.32, this.run) + (s.crouch ? 0.6 : 0);
    let hipDrop = 0;
    this.stance = '-';
    const legs: [string, string, string, number][] = [['thL', 'shinL', 'footL', 0], ['thR', 'shinR', 'footR', Math.PI]];
    for (const [th, sh, ft, off] of legs) {
      const ph = (this.phase + off) % (Math.PI * 2);
      let thigh: number, knee: number, foot: number;
      if (ph < Math.PI) { // STANCE: foot planted; its x relative to the hip goes linearly +step/2 → −step/2
        const u = ph / Math.PI, footX = (stepLen / 2) * (1 - 2 * u) * amp;
        thigh = this.solveThigh(footX, kneeStance);
        knee = kneeStance;
        foot = thigh - knee; // keep the sole flat (thigh −θ + knee + foot = 0)
        const legH = this.Lt * Math.cos(thigh) + this.Ls * Math.cos(thigh - knee);
        hipDrop = Math.max(hipDrop, this.Lt + this.Ls - legH);
        if (u > 0.05 && u < 0.95) this.stance = th === 'thL' ? 'L' : 'R';
      } else { // SWING: foot travels forward, knee lifts
        const u = (ph - Math.PI) / Math.PI, e = ease(u);
        const A = this.solveThigh((stepLen / 2) * amp, kneeStance), Bk = this.solveThigh(-(stepLen / 2) * amp, kneeStance);
        thigh = lerp(Bk, A, e) + Math.sin(u * Math.PI) * lerp(0.15, 0.45, this.run) * amp;
        knee = kneeStance + Math.sin(u * Math.PI) * lerp(0.75, 1.5, this.run) * amp;
        foot = (thigh - knee) * 0.6 - Math.sin(u * Math.PI) * 0.25 * amp;
      }
      this.set(th, -thigh, 0, 0); this.set(sh, knee, 0, 0); this.set(ft, foot, 0, 0);
    }
    if (!moving && !s.crouch) hipDrop *= amp;
    // hips: drop to keep the planted foot on the ground, slight sway, lean into the run
    const bob = moving ? 0 : Math.sin(this.t * 1.6) * 0.004;
    n.hips.position.y = this.hipY - hipDrop - (s.crouch ? 0.22 : 0) + bob;
    n.hips.rotation.set(lerp(0, 0.12, this.run) * amp, this.hipYaw, 0); // no roll here: it would rock the planted foot sideways
    // legs follow the hip yaw; spine/chest twist back toward the aim
    const aimRel = s.aimYaw != null ? clamp(wrap(s.aimYaw - s.yaw), -1.2, 1.2) : 0;
    const twist = aimRel - this.hipYaw;
    const breath = Math.sin(this.t * 2.1) * 0.02 * (1 - amp * 0.7);

    // ---------------- hit spring
    this.hitX += this.hitV * dt; this.hitV += (-60 * this.hitX - 9 * this.hitV) * dt;
    this.hitTw = damp(this.hitTw, 0, 6, dt);

    // ---------------- upper body pose (weapon + attack)
    const P = this.upper(s, amp);
    const pitch = clamp(s.aimPitch ?? 0, -0.8, 0.8);
    this.set('spine', 0.05 * this.run * amp + breath * 0.5 + this.hitX * 0.4 + (P.lean ?? 0) * 0.5, twist * 0.4, Math.sin(this.phase) * 0.05 * amp);
    this.set('chest', breath + this.hitX + (P.lean ?? 0) * 0.5 - pitch * 0.35, twist * 0.6 + this.hitTw + (P.twist ?? 0), 0);
    this.set('neck', -this.hitX * 0.4, 0, 0);
    this.set('head', -breath * 0.5 - pitch * 0.4 + (s.stunned ? Math.sin(this.t * 9) * 0.18 : 0) - (P.lean ?? 0) * 0.4, -twist * 0.25 + (s.stunned ? Math.sin(this.t * 6) * 0.3 : 0), s.stunned ? Math.sin(this.t * 7) * 0.2 : 0);
    // arms: hold pose + natural swing opposite the legs (less when holding something)
    const swingK = (P.swing ?? 1) * amp * lerp(0.45, 0.9, this.run);
    const armSwing = Math.sin(this.phase) * swingK;
    for (const k of ['uaL', 'faL', 'handL', 'uaR', 'faR', 'handR']) {
      const tgt = P[k] as R | undefined ?? Z();
      const extra = k === 'uaL' ? -armSwing : k === 'uaR' ? armSwing : k === 'faL' || k === 'faR' ? -Math.abs(armSwing) * 0.5 - 0.15 * this.run * amp : 0;
      const cur = (this.sm[k] ??= Z());
      if (!isFinite(cur.x) || !isFinite(cur.y) || !isFinite(cur.z)) { cur.x = tgt.x; cur.y = tgt.y; cur.z = tgt.z; } // recover from a bad frame
      const rate = P.fast ? 30 : 14;
      cur.x = damp(cur.x, tgt.x + extra, rate, dt); cur.y = damp(cur.y, tgt.y, rate, dt); cur.z = damp(cur.z, tgt.z, rate, dt);
      this.set(k, cur.x, cur.y, cur.z);
    }
    root.rotation.x = 0; root.rotation.z = 0;
  }

  /** Thigh angle (forward +) that puts the foot `x` metres in front of the hip with knee flex `k`. */
  private solveThigh(x: number, k: number) {
    let th = 0;
    for (let i = 0; i < 6; i++) { // Newton on f(th) = Lt sin th + Ls sin(th − k) − x
      const f = this.Lt * Math.sin(th) + this.Ls * Math.sin(th - k) - x;
      const d = this.Lt * Math.cos(th) + this.Ls * Math.cos(th - k);
      th -= f / d;
    }
    return th;
  }

  private set(k: string, x: number, y: number, z: number) {
    const node = this.rig.nodes[k as keyof Rig['nodes']];
    node.rotation.set(x, y, z);
  }

  /** Arms + extras for the weapon held and the attack in progress. Rotations: x<0 = arm forward/up. */
  private upper(s: AnimInput, amp: number): Record<string, any> {
    const a = s.attack, w = s.weapon, P: Record<string, any> = { swing: 1 };
    const R = (x: number, y = 0, z = 0): R => ({ x, y, z });
    // relaxed: arms slightly out
    P.uaL = R(0, 0, -0.1); P.uaR = R(0, 0, 0.1); P.faL = R(-0.15); P.faR = R(-0.15);
    if (s.stunned) { P.uaL = R(0.1, 0, -0.35); P.uaR = R(0.1, 0, 0.35); P.faL = R(-0.1); P.faR = R(-0.1); P.swing = 0.2; P.lean = 0.25; return P; }
    const draw = a?.kind === 'ranged' ? (a.phase === 'windup' ? ease(clamp(a.k, 0, 1)) : a.phase === 'active' ? 1 : 0) : (s.draw ?? 0);
    const released = a?.kind === 'ranged' && (a.phase === 'active' || a.phase === 'recovery');
    switch (w) {
      case 'axe': {
        P.swing = 0.6;
        P.uaR = R(-0.35, 0, 0.18); P.faR = R(-1.05); P.handR = R(0.25);
        if (a && (a.kind === 'melee')) {
          if (a.phase === 'windup') { const k = ease(a.k); P.uaR = R(lerp(-0.35, -2.75, k), 0, lerp(0.18, 0.4, k)); P.faR = R(lerp(-1.05, -1.25, k)); P.twist = -0.35 * k; P.lean = -0.1 * k; }
          else if (a.phase === 'active') { P.uaR = R(-0.55, 0, 0.1); P.faR = R(-0.25); P.twist = 0.35; P.lean = 0.25; P.fast = true; }
          else { P.uaR = R(-0.45, 0, 0.12); P.faR = R(-0.6); P.twist = 0.15; P.lean = 0.1; }
        }
        P.uaL = R(-0.1, 0, -0.15); P.faL = R(-0.35);
        break;
      }
      case 'heavy': { // boss / brute: two-handed weapon, overhead slam
        P.swing = 0.3;
        P.uaR = R(-0.6, 0, -0.2); P.faR = R(-1.1); P.uaL = R(-0.75, 0, 0.35); P.faL = R(-0.95);
        if (a && (a.kind === 'melee' || a.kind === 'slam')) {
          if (a.phase === 'windup') { const k = ease(a.k); P.uaR = R(lerp(-0.6, -2.9, k), 0, -0.1); P.uaL = R(lerp(-0.75, -2.9, k), 0, 0.1); P.faR = R(lerp(-1.1, -0.6, k)); P.faL = R(lerp(-0.95, -0.6, k)); P.lean = -0.25 * k; }
          else if (a.phase === 'active') { P.uaR = R(-0.9, 0, -0.15); P.uaL = R(-0.9, 0, 0.15); P.faR = R(-0.2); P.faL = R(-0.2); P.lean = 0.55; P.fast = true; }
          else { P.lean = 0.35; }
        }
        break;
      }
      case 'bow': {
        // left hand holds the bow; right hand draws the string to the cheek
        P.swing = 0.4;
        const aimK = Math.max(draw, a?.kind === 'ranged' ? 1 : 0);
        P.uaL = R(lerp(-0.5, -1.5, aimK), lerp(0, 0.15, aimK), lerp(-0.1, 0.05, aimK)); P.faL = R(lerp(-0.55, -0.05, aimK)); P.handL = R(0, 0, lerp(0, -1.4, aimK));
        P.uaR = R(lerp(-0.2, -1.45, aimK), 0, lerp(0.1, -0.15, aimK)); P.faR = R(lerp(-0.3, -1.1 - 1.2 * draw, aimK), lerp(0, 0.4, draw));
        if (released) { P.faR = R(-1.0, 0.2); P.uaR = R(-1.2, 0, 0.35); }
        P.twist = 0.25 * aimK;
        break;
      }
      case 'shooter': {
        // two-handed: rear grip in the right hand, front grip in the left; raised to the shoulder to aim
        P.swing = 0.25;
        const aimK = Math.max(draw, a?.kind === 'ranged' ? 1 : 0);
        // forearms stay level (upper + fore ≈ −1.6 rad) so the thrower points forward, not up
        P.uaR = R(lerp(-0.35, -0.75, aimK), 0, lerp(0.1, 0.22, aimK)); P.faR = R(lerp(-0.95, -0.85, aimK), lerp(0, -0.3, aimK));
        P.uaL = R(lerp(-0.55, -0.95, aimK), lerp(0, -0.25, aimK), lerp(0.25, 0.42, aimK)); P.faL = R(lerp(-0.8, -0.65, aimK), lerp(0, 0.35, aimK));
        if (released && a?.phase === 'active') { P.uaR.x += 0.25; P.uaL.x += 0.25; P.lean = -0.12; P.fast = true; } // recoil
        break;
      }
      default: break;
    }
    if (a?.kind === 'charge') { P.lean = 0.5; P.uaL = R(0.6, 0, -0.3); P.uaR = R(0.6, 0, 0.3); P.swing = 1.2; }
    if (a?.kind === 'slam' && w !== 'heavy') { // slam with any weapon: both arms overhead, then down
      const k = a.phase === 'windup' ? ease(a.k) : 0;
      if (a.phase === 'windup') { P.uaR = R(lerp(-0.4, -2.9, k), 0, -0.1); P.uaL = R(lerp(-0.4, -2.9, k), 0, 0.1); P.lean = -0.25 * k; }
      else if (a.phase === 'active') { P.uaR = R(-0.9, 0, -0.15); P.uaL = R(-0.9, 0, 0.15); P.faR = R(-0.2); P.faL = R(-0.2); P.lean = 0.6; P.fast = true; }
    }
    if (a?.kind === 'melee' && (w === 'bow' || w === 'shooter')) { // shove / kick with a ranged weapon in hand
      const k = a.phase === 'windup' ? ease(a.k) : a.phase === 'active' ? 1 : 0.4;
      P.lean = -0.15 + 0.4 * k; P.uaL = R(lerp(-0.4, -1.4, k), 0, 0.2); P.faL = R(-0.2); P.fast = a.phase === 'active';
    }
    void amp;
    return P;
  }

  private deathPose(dt: number) {
    const root = this.rig.root, n = this.rig.nodes;
    if (this.deadT < 0) { this.deadT = 0; this.deathSide = Math.random() < 0.5 ? -1 : 1; }
    this.deadT += dt;
    const k = clamp(this.deadT / 0.9, 0, 1), e = 1 - Math.pow(1 - k, 3);
    const bounce = k >= 1 ? 0 : Math.sin(k * Math.PI) * 0.04;
    // knees buckle first, then the body tips backwards onto the ground
    const buckle = ease(clamp(this.deadT / 0.35, 0, 1));
    root.rotation.x = -e * 1.5; root.rotation.z = this.deathSide * e * 0.15;
    n.hips.position.y = this.hipY - buckle * 0.25 + bounce;
    this.set('thL', -0.6 * buckle, 0, -0.15 * e); this.set('thR', -0.4 * buckle, 0, 0.2 * e);
    this.set('shinL', 0.9 * buckle * (1 - e * 0.5), 0, 0); this.set('shinR', 0.7 * buckle * (1 - e * 0.5), 0, 0);
    this.set('spine', -0.1 * e, 0, 0); this.set('chest', -0.15 * e, 0.2 * this.deathSide * e, 0);
    this.set('head', -0.4 * e, 0.5 * this.deathSide * e, 0);
    this.set('uaL', -0.6 * e, 0, -1.3 * e); this.set('uaR', -0.4 * e, 0, 1.4 * e);
    this.set('faL', -0.3 * e, 0, 0); this.set('faR', -0.5 * e, 0, 0);
  }
}
