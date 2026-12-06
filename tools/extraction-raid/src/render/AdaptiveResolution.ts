// Adjusts Babylon's hardware scaling once per second to hold the frame rate.
// level 1 = CSS-pixel resolution; <1 = sharper (high-DPI); >1 = lower resolution.
export class AdaptiveResolution {
  level: number;
  private minLevel: number;
  private maxLevel = 2.5;
  private frames = 0;
  private time = 0;
  private goodStreak = 0;
  fps = 0;

  constructor(private engine: any, mobile: boolean) {
    const dpr = window.devicePixelRatio || 1;
    this.minLevel = 1 / Math.min(dpr, mobile ? 1.5 : 2);
    this.level = mobile ? 1 : this.minLevel; // phones start at CSS resolution and earn sharpness
    engine.setHardwareScalingLevel(this.level);
  }

  update(dt: number) {
    this.frames++; this.time += dt;
    if (this.time < 1) return;
    this.fps = this.frames / this.time;
    this.frames = 0; this.time = 0;
    let next = this.level;
    if (this.fps < 45) { next = this.level * 1.2; this.goodStreak = 0; }
    else if (this.fps < 54) { next = this.level * 1.08; this.goodStreak = 0; }
    else if (++this.goodStreak >= 3) { next = this.level / 1.08; this.goodStreak = 0; }
    next = Math.min(this.maxLevel, Math.max(this.minLevel, next));
    if (Math.abs(next - this.level) > 1e-3) { this.level = next; this.engine.setHardwareScalingLevel(next); }
  }

  /** Render resolution as a percentage of the screen's native pixels. */
  percent() { return Math.round(100 / (this.level * (window.devicePixelRatio || 1))); }
}
