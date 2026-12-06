// Adjusts Babylon's hardware scaling once per second to hold the frame rate.
// level 1 = CSS-pixel resolution; <1 = sharper (high-DPI); >1 = lower resolution.
//
// It only lowers the resolution when that actually HELPS. A low frame rate is often not caused by the GPU at all
// (the browser or display caps frames: power saving, 30/48/50 Hz screens, an unfocused window, a busy CPU). The
// old version kept cutting resolution down to 40 % in those cases — blurry and no faster. Now:
//  • every step down is TESTED: if the next second isn't clearly faster, the step is undone and that frame rate is
//    taken as this device's cap for two minutes (no more reductions, full sharpness allowed).
export class AdaptiveResolution {
  level: number;
  private minLevel: number;
  private maxLevel = 2.5;
  private frames = 0;
  private time = 0;
  private goodStreak = 0;
  private trial: { from: number; fps: number } | null = null;
  private cap = 99; // frame-rate cap found by a failed trial (browser / display limit, not the GPU)
  private capUntil = 0;
  private clock = 0;
  fps = 0;

  constructor(private engine: any, mobile: boolean) {
    const dpr = window.devicePixelRatio || 1;
    this.minLevel = 1 / Math.min(dpr, mobile ? 1.5 : 2);
    this.level = mobile ? 1 : this.minLevel; // phones start at CSS resolution and earn sharpness
    engine.setHardwareScalingLevel(this.level);
  }

  update(dt: number) {
    this.frames++; this.time += dt; this.clock += dt;
    if (this.time < 1) return;
    const fps = (this.fps = this.frames / this.time);
    this.frames = 0; this.time = 0;
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.clock > this.capUntil) this.cap = 99; // test again from time to time (things change)
    const target = Math.min(54, this.cap);
    let next = this.level;

    if (this.trial) {
      // Did the last step down help? Keep it only if the frame rate went clearly up.
      const helped = fps > this.trial.fps * 1.08 || fps >= target;
      if (!helped) { next = this.trial.from; this.cap = Math.max(fps, this.trial.fps) * 1.03; this.capUntil = this.clock + 120; }
      this.trial = null;
    } else if (fps < target * 0.85 && this.level < this.maxLevel) {
      next = this.level * (fps < target * 0.7 ? 1.2 : 1.08);
      this.trial = { from: this.level, fps };
      this.goodStreak = 0;
    } else if (fps >= target * 0.97) {
      if (++this.goodStreak >= 3) { next = this.level / 1.08; this.goodStreak = 0; }
    } else this.goodStreak = 0;

    next = Math.min(this.maxLevel, Math.max(this.minLevel, next));
    if (Math.abs(next - this.level) > 1e-3) { this.level = next; this.engine.setHardwareScalingLevel(next); }
  }

  /** Render resolution as a percentage of the screen's native pixels. */
  percent() { return Math.round(100 / (this.level * (window.devicePixelRatio || 1))); }
}
