// WebAudio SOUND SINK (v1.126.0): every sound is synthesised on the fly (filtered noise + oscillators) — no audio
// files, nothing to download. Positional sounds get distance fade, a little high-cut when far away and stereo
// panning from where you look. Enemy voices use the browser's text-to-speech with a pitch/rate per class, framed by
// WebAudio effects (nervous breath, rough grunt, radio squelch + static, growl, deep boom) and a caption on screen.
import type { EnemyKind } from '../sim/ai/enemyConfig';
import type { SfxName, SfxOpts, SoundAt, SoundSink, Surface } from './AudioDirector';
import { VOICE_STYLE } from './lines';

type AC = AudioContext;

export class Sound implements SoundSink {
  ctx: AC | null = null;
  private master: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private L = { x: 0, y: 0, z: 0, yaw: 0 };
  private live = 0; // sounds playing (cap so a big fight can't pile up hundreds of nodes)
  private volume = 0.8;
  private speakUntil = 0;
  private speakPrio = -1;
  private ttsVoice: SpeechSynthesisVoice | null = null;
  private cap: HTMLDivElement | null = null;
  private capT = 0;
  voicesOn = true;

  /** Create / resume the audio context. Must be called from a user gesture (click, key, touch). */
  unlock() {
    if (!this.ctx) {
      const C = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!C) return;
      const ctx: AC = new C();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor(); // keeps a busy fight from clipping
      comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      this.master = ctx.createGain(); this.master.gain.value = this.volume;
      this.master.connect(comp); comp.connect(ctx.destination);
      const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.pickVoice();
      try { speechSynthesis.onvoiceschanged = () => this.pickVoice(); } catch { /* no speech */ }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
  }
  /** Render one sound into samples without a speaker (tests + previews): returns mono samples at 44.1 kHz. */
  async renderOffline(name: SfxName, o: SfxOpts = {}, secs = 1.5): Promise<Float32Array> {
    const keep = { ctx: this.ctx, master: this.master, noise: this.noiseBuf, live: this.live, L: this.L };
    const off = new OfflineAudioContext(1, Math.round(44100 * secs), 44100);
    const n = 44100 * 2, b = off.createBuffer(1, n, 44100), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.ctx = off as unknown as AudioContext; this.noiseBuf = b; this.live = 0; this.L = { x: 0, y: 0, z: 0, yaw: 0 };
    this.master = off.createGain(); this.master.gain.value = 1; this.master.connect(off.destination);
    this.offline = true;
    try { this.play(name, o); } finally { this.offline = false; }
    const out = await off.startRendering();
    Object.assign(this, { ctx: keep.ctx, master: keep.master, noiseBuf: keep.noise, live: keep.live, L: keep.L });
    return out.getChannelData(0);
  }
  private offline = false;
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = this.volume; }
  /** Stop all speech (leaving the raid). */
  hush() { try { speechSynthesis.cancel(); } catch { /* */ } this.speakUntil = 0; if (this.cap) this.cap.style.opacity = '0'; }

  listener(x: number, y: number, z: number, yaw: number) {
    this.L = { x, y, z, yaw };
    if (this.cap && this.capT && performance.now() > this.capT) { this.cap.style.opacity = '0'; this.capT = 0; }
  }

  // ------------------------------------------------------------------ building blocks
  /** Output chain for one sound: volume by distance, high-cut when far, stereo pan by direction. */
  private out(at: SoundAt | null | undefined, vol: number, range = 40): AudioNode | null {
    const c = this.ctx!;
    if (this.live > 48) return null;
    let g = vol, pan = 0, cut = 20000;
    if (at) {
      const dx = at.x - this.L.x, dz = at.z - this.L.z, d = Math.hypot(dx, dz, (at.y - this.L.y) * 0.5);
      if (d > range) return null;
      const f = 1 - d / range;
      g *= Math.max(0, Math.min(1, 1.15 / (1 + d * 0.18))) * (0.35 + 0.65 * f) * f ** 0.4;
      const rel = Math.atan2(dx, dz) - this.L.yaw;
      pan = Math.sin(rel) * Math.min(1, d / 2.5) * 0.85;
      cut = 16000 * Math.pow(f, 1.4) + 1200;
      if (Math.cos(rel) < 0) cut *= 0.7; // a little duller behind you
    }
    if (g < 0.01) return null;
    const gain = c.createGain(); gain.gain.value = g;
    let head: AudioNode = gain;
    if (cut < 19000) { const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = cut; lp.connect(gain); head = lp; }
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; gain.connect(p); p.connect(this.master!); } else gain.connect(this.master!);
    this.live++;
    if (!this.offline) setTimeout(() => { this.live--; try { gain.disconnect(); } catch { /* */ } }, 2600);
    return head;
  }
  /** Filtered noise burst. */
  private nz(dst: AudioNode, t: number, dur: number, o: { type?: BiquadFilterType; f0: number; f1?: number; q?: number; g: number; a?: number }) {
    const c = this.ctx!, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const off = Math.random() * 1.5;
    const f = c.createBiquadFilter(); f.type = o.type ?? 'bandpass'; f.Q.value = o.q ?? 1;
    f.frequency.setValueAtTime(o.f0, t); if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = c.createGain(), a = o.a ?? 0.004;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dst); s.start(t, off, dur + 0.05);
  }
  /** Oscillator with a pitch glide + simple envelope. */
  private osc(dst: AudioNode, t: number, dur: number, o: { w?: OscillatorType; f0: number; f1?: number; g: number; a?: number }) {
    const c = this.ctx!, s = c.createOscillator(); s.type = o.w ?? 'sine';
    s.frequency.setValueAtTime(o.f0, t); if (o.f1) s.frequency.exponentialRampToValueAtTime(o.f1, t + dur);
    const g = c.createGain(), a = o.a ?? 0.003;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(g); g.connect(dst); s.start(t); s.stop(t + dur + 0.05);
  }
  /** Short metallic ring (inharmonic partials). */
  private ring(dst: AudioNode, t: number, base: number, dur: number, g: number) {
    for (const [k, a] of [[1, 1], [1.56, 0.6], [2.21, 0.45], [3.07, 0.3]] as [number, number][]) this.osc(dst, t, dur * (1.1 - a * 0.3), { f0: base * k * (0.98 + Math.random() * 0.04), g: g * a * 0.5, w: 'triangle' });
  }

  // ------------------------------------------------------------------ the sounds
  play(name: SfxName, o: SfxOpts) {
    const c = this.ctx;
    if (!c || (c.state !== 'running' && !this.offline) || !this.master) return;
    const vol = o.vol ?? 1, heavy = o.heavy ?? 0, t = c.currentTime + 0.005;
    const range = o.range ?? (name === 'fireArrow' || name === 'fireStone' || name === 'slam' || name === 'roar' || name === 'death' ? 60 : name === 'step' ? (heavy > 0.5 ? 40 : 26) : 34);
    const d = this.out(o.at, vol, range);
    if (!d) return;
    const R = Math.random;
    switch (name) {
      case 'step': return this.step(d, t, o.surface ?? 'hard', heavy);
      case 'land': this.step(d, t, o.surface ?? 'hard', 0.8); this.osc(d, t, 0.14, { f0: 110, f1: 50, g: 0.7 }); return;
      case 'jump': this.nz(d, t, 0.09, { f0: 900, f1: 500, g: 0.25 }); return;
      case 'swing': this.nz(d, t, 0.26, { f0: 380, f1: 2200, q: 1.6, g: 0.95, a: 0.07 }); this.nz(d, t + 0.12, 0.14, { f0: 1800, f1: 600, q: 1.2, g: 0.45 }); return;
      case 'heavySwing': this.nz(d, t, 0.42, { f0: 180, f1: 1100, q: 1.2, g: 0.8, a: 0.12 }); this.osc(d, t + 0.05, 0.3, { f0: 90, f1: 60, g: 0.25 }); return;
      case 'roar': this.growl(d, t, 0.7, 70 - heavy * 20, 0.9); return;
      case 'slam': this.osc(d, t, 0.7, { f0: 70, f1: 30, g: 1.2 }); this.nz(d, t, 0.6, { type: 'lowpass', f0: 600, f1: 120, g: 0.9 }); this.nz(d, t + 0.05, 0.35, { f0: 1500, f1: 400, g: 0.35 }); return;
      case 'fireArrow': // Arrow Thrower: string twang + click + drum turning
        this.nz(d, t, 0.02, { type: 'highpass', f0: 3500, g: 0.6 });
        this.osc(d, t, 0.32, { w: 'triangle', f0: 240, f1: 170, g: 0.55 }); this.osc(d, t, 0.18, { w: 'sawtooth', f0: 480, f1: 330, g: 0.12 });
        this.nz(d, t + 0.01, 0.12, { f0: 2200, f1: 900, q: 2, g: 0.3 });
        for (let i = 0; i < 3; i++) this.nz(d, t + 0.16 + i * 0.045, 0.02, { f0: 3200 + i * 300, q: 6, g: 0.25 });
        return;
      case 'fireStone': // Stone Thrower: elastic thwack + rattle
        this.nz(d, t, 0.09, { type: 'lowpass', f0: 1400, f1: 300, g: 0.9 }); this.osc(d, t, 0.16, { f0: 150, f1: 70, g: 0.7 });
        for (let i = 0; i < 4; i++) this.nz(d, t + 0.08 + i * 0.03 + R() * 0.01, 0.02, { f0: 2600, q: 5, g: 0.22 });
        return;
      case 'whiz': this.nz(d, t, 0.22, { f0: 3000, f1: 900, q: 3, g: 0.6, a: 0.06 }); return;
      case 'thunk': this.osc(d, t, 0.12, { f0: 320, f1: 130, g: 0.6 }); this.nz(d, t, 0.06, { f0: 1200, q: 2, g: 0.45 }); this.osc(d, t + 0.01, 0.18, { w: 'triangle', f0: 180, f1: 160, g: 0.12 }); return;
      case 'clack': for (let i = 0; i < 3; i++) this.nz(d, t + i * 0.06 * (1 + R()), 0.035, { f0: 2400 + R() * 900, q: 3, g: 1.1 / (i + 1) }); this.osc(d, t, 0.06, { w: 'triangle', f0: 900, f1: 700, g: 0.2 }); return;
      case 'fleshHit': this.osc(d, t, 0.13, { f0: 140 - heavy * 30, f1: 55, g: 0.9 }); this.nz(d, t, 0.09, { type: 'lowpass', f0: 1100, f1: 300, g: 0.8 }); this.nz(d, t, 0.04, { f0: 2500, q: 1.5, g: 0.25 }); return;
      case 'armourHit': this.ring(d, t, 900 + R() * 300, 0.35, 0.8); this.nz(d, t, 0.05, { type: 'highpass', f0: 2500, g: 0.5 }); this.osc(d, t, 0.1, { f0: 160, f1: 70, g: 0.5 }); return;
      case 'headshot': this.nz(d, t, 0.05, { f0: 3200, q: 2, g: 0.6 }); this.osc(d, t, 0.12, { w: 'triangle', f0: 1600, f1: 1500, g: 0.25 }); return;
      case 'hitConfirm': this.osc(d, t, 0.05, { w: 'square', f0: 1800, g: 0.07 }); return;
      case 'kill': this.osc(d, t, 0.09, { w: 'triangle', f0: 660, g: 0.25 }); this.osc(d, t + 0.08, 0.16, { w: 'triangle', f0: 990, g: 0.25 }); return;
      case 'death': this.growl(d, t, 0.45, 120 - heavy * 50, 0.6, true); this.osc(d, t + 0.45, 0.25, { f0: 90, f1: 40, g: 0.8 }); this.nz(d, t + 0.45, 0.2, { type: 'lowpass', f0: 700, f1: 200, g: 0.6 }); return;
      case 'hurt': this.osc(d, t, 0.18, { f0: 110, f1: 45, g: 0.9 }); this.nz(d, t, 0.1, { type: 'lowpass', f0: 900, f1: 250, g: 0.5 }); this.growl(d, t + 0.02, 0.22, 150, 0.35, true); return;
      case 'playerDown': this.osc(d, t, 1.4, { f0: 110, f1: 35, g: 0.9, a: 0.02 }); this.osc(d, t, 1.4, { w: 'triangle', f0: 220, f1: 70, g: 0.25 }); return;
      case 'woodKnock': this.osc(d, t, 0.12, { f0: 210, f1: 150, g: 0.7 }); this.osc(d, t, 0.09, { f0: 380, f1: 300, g: 0.35 }); this.nz(d, t, 0.08, { f0: 900, q: 1.5, g: 0.6 }); this.nz(d, t + 0.02, 0.05, { f0: 3000, q: 3, g: 0.25 }); return;
      case 'woodBreak':
        this.osc(d, t, 0.2, { f0: 170, f1: 80, g: 0.8 }); this.nz(d, t, 0.35, { type: 'lowpass', f0: 1800, f1: 300, g: 0.8 });
        for (let i = 0; i < 7; i++) this.nz(d, t + 0.02 + R() * 0.3, 0.03 + R() * 0.03, { f0: 1200 + R() * 2400, q: 3, g: 0.35 });
        for (let i = 0; i < 3; i++) this.osc(d, t + 0.15 + i * 0.09 + R() * 0.05, 0.07, { f0: 250 + R() * 200, f1: 150, g: 0.3 });
        return;
      case 'pickup': this.nz(d, t, 0.03, { f0: 2000, q: 2, g: 0.3 }); this.osc(d, t + 0.02, 0.07, { w: 'triangle', f0: 880, g: 0.18 }); this.osc(d, t + 0.08, 0.1, { w: 'triangle', f0: 1320, g: 0.15 }); return;
      case 'bandage': for (let i = 0; i < 3; i++) this.nz(d, t + i * 0.22, 0.16, { f0: 1500, f1: 4000, q: 0.8, g: 0.35, a: 0.03 }); return;
      case 'healed': this.osc(d, t, 0.12, { w: 'triangle', f0: 523, g: 0.15 }); this.osc(d, t + 0.1, 0.18, { w: 'triangle', f0: 784, g: 0.15 }); return;
      case 'error': this.osc(d, t, 0.09, { w: 'square', f0: 200, f1: 150, g: 0.08 }); return;
      case 'extractStart': for (let i = 0; i < 3; i++) this.osc(d, t + i * 0.16, 0.09, { w: 'square', f0: 1000, g: 0.09 }); this.nz(d, t, 0.12, { type: 'highpass', f0: 2000, g: 0.15 }); return;
      case 'extractCancel': this.osc(d, t, 0.18, { w: 'square', f0: 500, f1: 300, g: 0.1 }); return;
      case 'extracted': [523, 659, 784, 1046].forEach((f, i) => this.osc(d, t + i * 0.11, 0.3, { w: 'triangle', f0: f, g: 0.22 })); return;
      case 'raidLost': [392, 330, 262].forEach((f, i) => this.osc(d, t + i * 0.22, 0.45, { w: 'triangle', f0: f, g: 0.22 })); return;
    }
  }

  private step(d: AudioNode, t: number, s: Surface, heavy: number) {
    const lo = 1 - heavy * 0.45, g = 0.55 + heavy * 0.4;
    const r = 0.9 + Math.random() * 0.2;
    if (s === 'grass') { this.nz(d, t, 0.11, { type: 'highpass', f0: 2600 * r, g: 0.22 * g, a: 0.012 }); this.nz(d, t, 0.08, { f0: 700 * r * lo, q: 0.8, g: 0.35 * g }); this.osc(d, t, 0.08, { f0: 80 * lo, f1: 45, g: 0.3 * g }); }
    else if (s === 'dirt') { this.nz(d, t, 0.09, { f0: 1100 * r * lo, q: 0.9, g: 0.45 * g }); this.nz(d, t + 0.015, 0.06, { type: 'highpass', f0: 3200, g: 0.12 * g }); this.osc(d, t, 0.07, { f0: 85 * lo, f1: 45, g: 0.35 * g }); }
    else if (s === 'wood') { this.osc(d, t, 0.09, { f0: 190 * r * lo, f1: 120, g: 0.45 * g }); this.nz(d, t, 0.06, { f0: 1000 * r, q: 1.6, g: 0.4 * g }); }
    else { this.nz(d, t, 0.055, { f0: 1700 * r * lo, f1: 900, q: 1.1, g: 0.5 * g }); this.osc(d, t, 0.06, { f0: 95 * lo, f1: 50, g: 0.4 * g }); this.nz(d, t + 0.01, 0.03, { type: 'highpass', f0: 4500, g: 0.12 * g }); }
  }
  /** Vocal-ish growl / grunt: buzzy saw through two formant filters. */
  private growl(d: AudioNode, t: number, dur: number, f: number, g: number, fall = false) {
    const c = this.ctx!, s = c.createOscillator(); s.type = 'sawtooth';
    s.frequency.setValueAtTime(f * (fall ? 1.3 : 0.9), t); s.frequency.exponentialRampToValueAtTime(f * (fall ? 0.7 : 1.1), t + dur);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 22; lg.gain.value = f * 0.12; lfo.connect(lg); lg.connect(s.frequency);
    const g0 = c.createGain(); g0.gain.setValueAtTime(0.0001, t); g0.gain.linearRampToValueAtTime(g, t + 0.05); g0.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    for (const [ff, q, k] of [[600, 5, 1], [1100, 6, 0.6]] as [number, number, number][]) {
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q;
      const kg = c.createGain(); kg.gain.value = k; s.connect(bp); bp.connect(kg); kg.connect(g0);
    }
    g0.connect(d); s.start(t); s.stop(t + dur + 0.05); lfo.start(t); lfo.stop(t + dur + 0.05);
  }

  // ------------------------------------------------------------------ voices
  private pickVoice() {
    try {
      const vs = speechSynthesis.getVoices().filter((v) => /^en(-|_|$)/i.test(v.lang));
      const male = /male|david|daniel|george|guy|mark|james|ryan|fred|alex|tom|arthur|oliver/i;
      this.ttsVoice = vs.find((v) => male.test(v.name) && !/female/i.test(v.name)) ?? vs.find((v) => /GB|US/i.test(v.lang)) ?? vs[0] ?? null;
    } catch { this.ttsVoice = null; }
  }
  speaking() { return performance.now() < this.speakUntil; }
  say(kind: EnemyKind, who: string, text: string, at: SoundAt, vol: number, prio: number) {
    if (!this.voicesOn || !this.ctx || this.ctx.state !== 'running') return false;
    if (this.speaking() && prio <= this.speakPrio) return false;
    const st = VOICE_STYLE[kind];
    const ss = (window as any).speechSynthesis as SpeechSynthesis | undefined;
    // effect around the words (works even when the browser has no speech voices)
    const d = this.out(at, Math.min(1, vol * 1.2), st.range + 10), t = this.ctx.currentTime + 0.01;
    if (d) {
      if (st.fx === 'radio') { this.nz(d, t, 0.12, { type: 'highpass', f0: 1800, g: 0.35 }); this.osc(d, t, 0.06, { w: 'square', f0: 1300, g: 0.07 }); }
      else if (st.fx === 'nervous') this.nz(d, t, 0.18, { f0: 1600, f1: 2600, q: 0.8, g: 0.12, a: 0.06 }); // quick breath in
      else if (st.fx === 'rough') this.growl(d, t, 0.16, 120, 0.25);
      else if (st.fx === 'growl') this.growl(d, t, 0.6, 60, 0.45);
      else { this.osc(d, t, 0.9, { f0: 48, f1: 36, g: 0.7, a: 0.05 }); this.growl(d, t, 0.8, 45, 0.35); }
    }
    const words = text.split(/\s+/).length, secs = (0.45 + words * 0.33) / st.rate + (st.fx === 'radio' ? 0.25 : 0);
    if (ss && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        if (this.speaking()) ss.cancel();
        const u = new SpeechSynthesisUtterance(text);
        if (this.ttsVoice) u.voice = this.ttsVoice;
        u.lang = this.ttsVoice?.lang ?? 'en-GB'; u.pitch = st.pitch; u.rate = st.rate; u.volume = Math.max(0.12, Math.min(1, vol)) * this.volume;
        if (st.fx === 'radio') u.onend = () => { const dd = this.ctx && this.out(at, Math.min(1, vol), st.range + 10); if (dd) { const tt = this.ctx!.currentTime + 0.01; this.nz(dd, tt, 0.16, { type: 'highpass', f0: 1600, g: 0.3 }); this.osc(dd, tt + 0.02, 0.05, { w: 'square', f0: 900, g: 0.06 }); } };
        ss.speak(u);
      } catch { /* no speech: the effect + caption still show it */ }
    }
    this.speakUntil = performance.now() + secs * 1000; this.speakPrio = prio;
    this.caption(`${who}: “${text}”`, secs + 0.8, kind);
    return true;
  }
  private caption(txt: string, secs: number, kind: EnemyKind) {
    if (!this.cap) {
      const el = document.createElement('div');
      el.id = 'voiceCap';
      el.style.cssText = 'position:fixed;left:50%;top:16%;transform:translateX(-50%);max-width:min(80vw,620px);padding:6px 14px;border-radius:12px;'
        + 'background:rgba(16,20,28,.62);color:#fff;font:600 clamp(13px,1.6vw,17px)/1.3 system-ui,sans-serif;text-align:center;pointer-events:none;'
        + 'z-index:40;transition:opacity .25s;opacity:0;text-shadow:0 1px 2px #000';
      document.body.appendChild(el); this.cap = el;
    }
    const col: Record<EnemyKind, string> = { scavenger: '#d9c68a', bandit: '#ff9b7a', elite: '#8fd0ff', miniboss: '#ffb347', boss: '#ff6b6b' };
    this.cap.style.borderLeft = `4px solid ${col[kind]}`;
    this.cap.textContent = txt; this.cap.style.opacity = '1';
    this.capT = performance.now() + secs * 1000;
  }
}
