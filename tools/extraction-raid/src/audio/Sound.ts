// WebAudio SOUND SINK. v1.134.0 (Dainis): footsteps, boss growls and the NPC laugh are RECORDED clips from two
// small sprite files (extraction-raid/sfx/steps.mp3 + monsters.mp3, positions in sfxManifest.ts); the axe swing,
// axe hits, crate knocks and the two shooters are still synthesised (filtered noise + oscillators). Positional
// sounds get distance fade, a little high-cut when far away and stereo panning from where you look.
import type { SfxName, SfxOpts, SoundAt, SoundSink } from './AudioDirector';
import { SFX_MANIFEST } from './sfxManifest';

const GRASS_GAIN = 0.5; // v1.145.7 (Dainis): grass steps about half as loud as before
const SFX_V = 8; // bump when the sprite files change
type Clip = readonly (readonly [number, number])[];
/** v1.138.0: the one-step test got its own short clip for grass, wood floors and steel (containers); every other ground keeps the concrete one. */
/** v1.144.0 (Dainis): RUNNING plays the pack's WALK clips (one clean hit, quieter, highs muffled) — never together with the walk step. */
// v1.221.0: scuffs.mp3 + wind.mp3 are no longer loaded (oneStep footsteps; the outdoor ambience replaced the wind loop)
const SHEETS = ['steps', 'monsters', 'step', 'grass', 'grass-run', 'run-concrete'] as const;
const WAV = (k: string) => (k.startsWith('step') && k !== 'steps') || k.startsWith('run-') || k === 'grass' || k === 'grass-run';
type Sheet = typeof SHEETS[number];

type AC = AudioContext;

export class Sound implements SoundSink {
  ctx: AC | null = null;
  private master: GainNode | null = null;
  /** Raid bus (v1.161.0): every raid sound + the wind goes through this; hush() cuts it off and makes a new one,
   *  so nothing from a finished raid can keep playing in the lobby. */
  private bus: GainNode | null = null;
  /** Tests: has hush() run since the last raid sound / wind? */
  hushed = 0;
  private noiseBuf: AudioBuffer | null = null;
  private L = { x: 0, y: 0, z: 0, yaw: 0 };
  private live = 0; // sounds playing (cap so a big fight can't pile up hundreds of nodes)
  private volume = 0.8;
  /** Music volume 0–1 (v1.192.0): its own slider, separate from the sound-effects volume. */
  private musicVol = 0.8;
  private musicBus: GainNode | null = null;
  private bufs: Partial<Record<Sheet | "wind" | "scuffs", AudioBuffer>> = {};
  private raw: Partial<Record<Sheet, Promise<ArrayBuffer | null>>> = {};
  /** v1.137.0 (Dainis's test): ONE short concrete step (sfx/step.wav) for every footstep on every surface. */
  oneStep = true;
  private windSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windLp: BiquadFilterNode | null = null;
  private last = new Map<string, number>(); // last clip index per list (so the same step never plays twice in a row)
  voicesOn = true;

  /** v1.177.0: the lobby music is downloaded in full while the start screen shows, so it plays the moment
   *  the player taps TAP TO PLAY (before, it streamed after the first click and came in ~3 s late). */
  readonly musicReady: Promise<void>;
  private musicUrl: string | null = null;
  private musicFirst = true;
  constructor(private base = 'sfx/') {
    this.musicReady = typeof fetch === 'undefined' ? Promise.resolve() : Promise.race([
      fetch(`${this.base}lobby-music.mp3?v=1`).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) this.musicUrl = URL.createObjectURL(b); }).catch(() => {}),
      new Promise<void>((r) => setTimeout(r, 12000)), // a slow connection never blocks the game
    ]);
    // download the sprites early (small: ~450 KB); they are decoded once the audio context exists
    if (typeof fetch !== 'undefined') for (const k of SHEETS)
      this.raw[k] = fetch(`${this.base}${k}.${WAV(k) ? 'wav' : 'mp3'}?v=${SFX_V}`).then((r) => (r.ok ? r.arrayBuffer() : null)).catch(() => null);
  }
  private decodeAll() {
    const c = this.ctx!;
    for (const k of SHEETS) this.raw[k]?.then((ab) => {
      if (!ab || this.bufs[k]) return;
      c.decodeAudioData(ab.slice(0)).then((b) => { this.bufs[k] = b; }).catch(() => {});
    });
  }
  /** Loading screen: wait (max `ms`) until the sound files are downloaded and decoded. */
  async ready(ms = 3000) {
    const t0 = performance.now();
    while (!this.loaded && this.ctx && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 60));
  }
  /** Tests: are the recorded sprites decoded? */
  get loaded() { return SHEETS.every((k) => !!this.bufs[k]); }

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
      this.musicBus = ctx.createGain(); this.musicBus.gain.value = this.musicVol; this.musicBus.connect(comp);
      this.bus = ctx.createGain(); this.bus.connect(this.master);
      const n = ctx.sampleRate * 2, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = b;
      this.decodeAll();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    this.applyMusic(); // a click is the moment browsers allow music to start
  }

  // ---- Dungeon room tone (v1.167.0, Dainis's recordings): a quiet loop under everything in the factory / sewers ----
  /** Level of the room tone under the master volume (the files are levelled to the same loudness). */
  static AMB_VOL = { factory: 0.55, sewers: 0.55, freezer: 0.6, outdoor: 0.6, mega: 0.6 } as Record<string, number>;
  private amb: { name: string; a: HTMLAudioElement; g: GainNode | null; lv: GainNode | null; lp: BiquadFilterNode | null } | null = null;
  /** One streamed loop: source → low-pass → fade gain → level gain → master. */
  private loop(name: string, fadeIn: number) {
    const c = this.ctx!;
    const a = new Audio(`${this.base}amb-${name}.mp3?v=1`); a.loop = true; a.preload = 'auto';
    let g: GainNode | null = null, lv: GainNode | null = null, lp: BiquadFilterNode | null = null;
    try {
      g = c.createGain(); g.gain.value = 0; lv = c.createGain(); lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 20000;
      c.createMediaElementSource(a).connect(lp); lp.connect(g); g.connect(lv); lv.connect(this.master!);
    } catch { g = null; lv = null; lp = null; a.volume = (Sound.AMB_VOL[name] ?? 0.5) * this.volume; }
    if (g) { const t = c.currentTime; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(Sound.AMB_VOL[name] ?? 0.5, t + fadeIn); }
    a.play().catch(() => {});
    return { name, a, g, lv, lp };
  }
  private dropLoop(old: { a: HTMLAudioElement; g: GainNode | null; lv: GainNode | null } | null) {
    const c = this.ctx; if (!old || !c) return;
    const t = c.currentTime;
    if (old.g) { old.g.gain.cancelScheduledValues(t); old.g.gain.setValueAtTime(old.g.gain.value, t); old.g.gain.linearRampToValueAtTime(0, t + 0.6); }
    setTimeout(() => { old.a.pause(); try { old.g?.disconnect(); old.lv?.disconnect(); } catch { /* */ } }, 700);
  }
  /** Start (or switch to) the looping room tone `name` (sfx/amb-<name>.mp3), or fade it out with null. */
  ambience(name: string | null) {
    const c = this.ctx;
    if (!c || !this.master || this.offline) return;
    if (this.amb && this.amb.name === name) { if (this.amb.a.paused) this.amb.a.play().catch(() => {}); return; }
    this.dropLoop(this.amb); this.amb = null;
    if (name !== 'outdoor') { this.dropLoop(this.mega); this.mega = null; } // the Mega Mart layer only lives on the main map
    if (!name) return;
    this.amb = this.loop(name, 2.5);
  }
  /** Main-map ambience (v1.168.0): `level` 0–1 on top of AMB_VOL, `muffle` = inside a hall (quieter + high frequencies cut).
   *  v1.169.0: `mega` 0–1 = how far you are inside the main warehouse — its own loop fades in while the outdoor one fades out. */
  ambienceAt(level: number, muffle: boolean, mega = 0) {
    const c = this.ctx, A = this.amb;
    if (!c || !A || !A.lv || !A.lp) return;
    const m = Math.max(0, Math.min(1, mega));
    A.lv.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * Math.cos(m * Math.PI / 2), c.currentTime, 0.5); // equal-power cross-fade
    A.lp.frequency.setTargetAtTime(muffle ? 1100 : 20000, c.currentTime, 0.5);
    if (m > 0.001 && !this.mega) this.mega = this.loop('mega', 0.05); // started at level 0, the cross-fade brings it in
    if (this.mega?.lv) { if (this.mega.a.paused) this.mega.a.play().catch(() => {}); this.mega.lv.gain.setTargetAtTime(Math.sin(m * Math.PI / 2), c.currentTime, 0.5); }
  }
  private mega: { name: string; a: HTMLAudioElement; g: GainNode | null; lv: GainNode | null; lp: BiquadFilterNode | null } | null = null;

  // ---- Lobby music (v1.166.0, Dainis: "Glasswilds" loop in the lobby until you go into a raid, then a quick fade) ----
  /** Music level under the master volume. */
  static MUSIC_VOL = 0.5;
  private music: HTMLAudioElement | null = null;
  private musicGain: GainNode | null = null;
  private musicWant = false;
  private musicOn = false;
  private musicStop = 0;
  /** Call every frame / on every screen change: true in the lobby, false from the moment a raid starts loading. */
  private ensureMusic() {
    const c = this.ctx;
    if (this.music || !c || !this.master) return;
    const a = new Audio(this.musicUrl ?? `${this.base}lobby-music.mp3?v=1`); a.loop = true; a.preload = 'auto';
    this.music = a;
    try { this.musicGain = c.createGain(); this.musicGain.gain.value = 0; c.createMediaElementSource(a).connect(this.musicGain); this.musicGain.connect(this.musicBus ?? this.master); }
    catch { this.musicGain = null; }
  }
  /** Call inside a tap when the music must start LATER (after the story intro): iPhones only let a media element
   *  play from a tap, so it is started silently now and paused straight away. */
  primeMusic() {
    this.unlock(); this.ensureMusic();
    const a = this.music; if (!a || this.musicWant) return;
    if (!this.musicGain) a.volume = 0;
    const p = a.play(); if (p) p.then(() => { if (!this.musicWant) a.pause(); }, () => {});
  }
  lobbyMusic(on: boolean) { if (on === this.musicWant) return; this.musicWant = on; this.applyMusic(); }
  private applyMusic() {
    const c = this.ctx;
    if (!c || !this.master || this.offline || this.musicWant === this.musicOn) return;
    const t = c.currentTime;
    if (this.musicWant) {
      this.ensureMusic();
      clearTimeout(this.musicStop);
      const p = this.music!.play();
      if (p) p.then(() => {}, () => { this.musicOn = false; }); // blocked until the next click → unlock() tries again
      this.musicOn = true;
      if (this.musicGain) { const g = this.musicGain.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(Sound.MUSIC_VOL, t + (this.musicFirst ? 0.35 : 1.6)); this.musicFirst = false; }
      else this.music!.volume = Sound.MUSIC_VOL * this.musicVol;
    } else {
      this.musicOn = false;
      const FADE = 0.7; // quick, but a fade — never a hard cut
      if (this.musicGain) { const g = this.musicGain.gain; g.cancelScheduledValues(t); g.setValueAtTime(g.value, t); g.linearRampToValueAtTime(0, t + FADE); }
      else if (this.music) this.music.volume = 0;
      const a = this.music;
      clearTimeout(this.musicStop);
      this.musicStop = window.setTimeout(() => { if (!this.musicOn) a?.pause(); }, FADE * 1000 + 80);
    }
  }
  /** Render one sound into samples without a speaker (tests + previews): returns mono samples at 44.1 kHz. */
  async renderOffline(name: SfxName, o: SfxOpts = {}, secs = 1.5): Promise<Float32Array> {
    const keep = { ctx: this.ctx, master: this.master, bus: this.bus, noise: this.noiseBuf, live: this.live, L: this.L };
    const off = new OfflineAudioContext(1, Math.round(44100 * secs), 44100);
    const n = 44100 * 2, b = off.createBuffer(1, n, 44100), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.ctx = off as unknown as AudioContext; this.noiseBuf = b; this.live = 0; this.L = { x: 0, y: 0, z: 0, yaw: 0 };
    this.master = off.createGain(); this.master.gain.value = 1; this.master.connect(off.destination); this.bus = this.master;
    this.offline = true;
    try { this.play(name, o); } finally { this.offline = false; }
    const out = await off.startRendering();
    Object.assign(this, { ctx: keep.ctx, master: keep.master, bus: keep.bus, noiseBuf: keep.noise, live: keep.live, L: keep.L });
    return out.getChannelData(0);
  }
  private offline = false;
  setMusicVolume(v: number) {
    this.musicVol = Math.max(0, Math.min(1, v));
    if (this.musicBus && this.ctx) this.musicBus.gain.setTargetAtTime(this.musicVol, this.ctx.currentTime, 0.05);
    else if (this.music && this.musicOn && !this.musicGain) this.music.volume = Sound.MUSIC_VOL * this.musicVol;
  }
  setVolume(v: number) { this.volume = Math.max(0, Math.min(1, v)); if (this.master) this.master.gain.value = this.volume; }
  /**
   * The raid is over (v1.161.0 fix — the wind kept blowing in the stash): fade out and cut off the raid bus, which
   * stops the wind loop, footsteps, growls, shots and every other raid sound at once, and start a fresh bus for the next raid.
   * Before, hush() did nothing and the looping wind (started as soon as it was decoded) stayed at its last raid level.
   */
  hush() {
    this.hushed++;
    this.ambience(null);
    const c = this.ctx;
    if (this.windSrc) { try { this.windSrc.stop(); } catch { /* */ } try { this.windSrc.disconnect(); } catch { /* */ } }
    this.windSrc = null; this.windGain = null; this.windLp = null;
    if (!c || !this.bus || !this.master || this.offline) return;
    const old = this.bus;
    old.gain.setTargetAtTime(0, c.currentTime, 0.03);
    setTimeout(() => { try { old.disconnect(); } catch { /* */ } }, 250);
    this.bus = c.createGain(); this.bus.connect(this.master);
    this.live = 0;
  }
  /** Tests: is any raid sound (wind loop) still running? */
  get windOn() { return !!this.windSrc; }

  listener(x: number, y: number, z: number, yaw: number) { this.L = { x, y, z, yaw }; }

  /** WIND (v1.137.0): one quiet looping wind recording under everything. `level` 0–1 (AudioDirector decides it from
   *  where you are: forest louder, a few gusty spots, indoors quiet), `muffle` = indoors (high frequencies cut). */
  private startWind() {
    const c = this.ctx, b = this.bufs.wind;
    if (!c || !b || this.windSrc || this.offline) return;
    const s = c.createBufferSource(); s.buffer = b; s.loop = true; s.loopStart = 0.06; s.loopEnd = b.duration - 0.06;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 9000;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(lp); lp.connect(g); g.connect(this.bus!);
    s.start(0, Math.random() * (b.duration - 1));
    this.windSrc = s; this.windGain = g; this.windLp = lp;
  }
  wind(level: number, muffle: boolean) {
    const c = this.ctx;
    if (!this.windSrc) { if (level <= 0.001) return; this.startWind(); } // only while a raid is running and it is windy (indoors / dungeons: off)
    if (!c || !this.windGain || !this.windLp) return;
    this.windGain.gain.setTargetAtTime(Math.max(0, Math.min(1, level)) * 0.45, c.currentTime, 0.8);
    this.windLp.frequency.setTargetAtTime(muffle ? 700 : 9000, c.currentTime, 0.5);
  }

  // ------------------------------------------------------------------ building blocks
  /** Output chain for one sound: volume by distance, high-cut when far, stereo pan by direction. */
  private out(at: SoundAt | null | undefined, vol: number, range = 40, hold = 1200): AudioNode | null {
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
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; gain.connect(p); p.connect(this.bus!); } else gain.connect(this.bus!);
    this.live++;
    if (!this.offline) setTimeout(() => { this.live = Math.max(0, this.live - 1); try { gain.disconnect(); } catch { /* */ } }, hold);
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
    if ((name === 'growl' || name === 'laugh') && !this.voicesOn) return;
    const vol = o.vol ?? 1, heavy = o.heavy ?? 0, t = c.currentTime + 0.005;
    const range = o.range ?? (name === 'fireRifle' ? 140 : name === 'fireSniper' ? 200 : name === 'fireArrow' || name === 'fireStone' ? 60 : name === 'growl' ? 55 : name === 'laugh' ? 38 : name === 'step' || name === 'scuff' ? (heavy > 0.5 ? 40 : 26) : 34);
    // how long this sound keeps a slot (the old fixed 2.6 s let a few walking people fill all 48 slots, so steps were dropped)
    const hold = name === 'step' || name === 'scuff' || name === 'fireRifle' ? 400 : name === 'fireSniper' ? 1200 : name === 'growl' || name === 'laugh' ? 3000 : 900;
    const d = this.out(o.at, vol, range, hold);
    if (!d) return;
    const R = Math.random;
    switch (name) {
      case 'step': {
        const s = heavy > 0.5 ? 'heavy' : o.surface ?? 'concrete';
        if (this.oneStep && heavy <= 0.5) return this.one(d, t, (o.run ? 1 : 0.97) + (R() - 0.5) * 0.1, o.surface, !!o.run, !o.at);
        return this.clip(d, t, 'steps', `${s}.${o.run ? 'run' : 'walk'}`, 0.95 + R() * 0.1, 1);
      }
      case 'scuff': if (this.oneStep) return; return this.clip(d, t, 'scuffs', `${o.surface ?? 'concrete'}.scuff`, 0.95 + R() * 0.1, 1);
      case 'growl': return this.clip(d, t, 'monsters', 'growl', (o.rate ?? 1) * (0.95 + R() * 0.1), 1);
      case 'laugh': return this.clip(d, t, 'monsters', 'laugh', (o.rate ?? 1) * (0.96 + R() * 0.08), 0.9);
      case 'swing': this.nz(d, t, 0.16, { f0: 500, f1: 2000, q: 1.6, g: 0.32, a: 0.04 }); return;
      case 'heavySwing': this.nz(d, t, 0.26, { f0: 220, f1: 1000, q: 1.2, g: 0.35, a: 0.07 }); return;
      case 'fireArrow': // Arrow Thrower: string twang + click + drum turning
        this.nz(d, t, 0.02, { type: 'highpass', f0: 3500, g: 0.6 });
        this.osc(d, t, 0.32, { w: 'triangle', f0: 240, f1: 170, g: 0.55 }); this.osc(d, t, 0.18, { w: 'sawtooth', f0: 480, f1: 330, g: 0.12 });
        this.nz(d, t + 0.01, 0.12, { f0: 2200, f1: 900, q: 2, g: 0.3 });
        for (let i = 0; i < 3; i++) this.nz(d, t + 0.16 + i * 0.045, 0.02, { f0: 3200 + i * 300, q: 6, g: 0.25 });
        return;
      case 'fireRifle': // AKR-47 (Dec 2026): sharp crack + low thump + a short tail, a touch of random pitch per shot
        this.nz(d, t, 0.035, { type: 'highpass', f0: 1800, g: 1.1 });
        this.osc(d, t, 0.11, { f0: 120 + R() * 25, f1: 45, g: 1.1 });
        this.nz(d, t + 0.005, 0.22, { type: 'lowpass', f0: 2400, f1: 250, g: 0.75 });
        this.nz(d, t + 0.02, 0.03, { f0: 4200, q: 4, g: 0.2 }); // the bolt clack
        return;
      case 'fireSniper': // SR-98 (v1.237.0): heavy crack, deep boom, long rolling tail, then the bolt is worked
        this.nz(d, t, 0.05, { type: 'highpass', f0: 1500, g: 1.3 });
        this.osc(d, t, 0.22, { f0: 90 + R() * 15, f1: 32, g: 1.3 });
        this.nz(d, t + 0.01, 0.6, { type: 'lowpass', f0: 1800, f1: 120, g: 0.85 });
        this.nz(d, t + 0.55, 0.05, { f0: 2600, q: 5, g: 0.35 }); this.nz(d, t + 0.72, 0.05, { f0: 3200, q: 5, g: 0.35 });
        return;
      case 'magOut': this.nz(d, t, 0.03, { f0: 2400, q: 5, g: 0.5 }); this.osc(d, t, 0.06, { f0: 420, f1: 300, g: 0.3 }); this.nz(d, t + 0.18, 0.04, { type: 'lowpass', f0: 900, g: 0.3 }); return;
      case 'magIn': this.nz(d, t, 0.035, { f0: 1800, q: 4, g: 0.6 }); this.osc(d, t, 0.05, { f0: 300, f1: 220, g: 0.4 }); this.nz(d, t + 0.16, 0.03, { f0: 3400, q: 6, g: 0.5 }); this.nz(d, t + 0.22, 0.03, { f0: 2800, q: 6, g: 0.45 }); return;
      case 'dryClick': this.nz(d, t, 0.02, { f0: 3800, q: 6, g: 0.5 }); return;
      case 'fireStone': // Stone Thrower: elastic thwack + rattle
        this.nz(d, t, 0.09, { type: 'lowpass', f0: 1400, f1: 300, g: 0.9 }); this.osc(d, t, 0.16, { f0: 150, f1: 70, g: 0.7 });
        for (let i = 0; i < 4; i++) this.nz(d, t + 0.08 + i * 0.03 + R() * 0.01, 0.02, { f0: 2600, q: 5, g: 0.22 });
        return;
      case 'fleshHit': this.osc(d, t, 0.13, { f0: 140 - heavy * 30, f1: 55, g: 0.9 }); this.nz(d, t, 0.09, { type: 'lowpass', f0: 1100, f1: 300, g: 0.8 }); this.nz(d, t, 0.04, { f0: 2500, q: 1.5, g: 0.25 }); return;
      case 'armourHit': this.ring(d, t, 900 + R() * 300, 0.35, 0.8); this.nz(d, t, 0.05, { type: 'highpass', f0: 2500, g: 0.5 }); this.osc(d, t, 0.1, { f0: 160, f1: 70, g: 0.5 }); return;
      case 'woodKnock': this.osc(d, t, 0.12, { f0: 210, f1: 150, g: 0.7 }); this.osc(d, t, 0.09, { f0: 380, f1: 300, g: 0.35 }); this.nz(d, t, 0.08, { f0: 900, q: 1.5, g: 0.6 }); this.nz(d, t + 0.02, 0.05, { f0: 3000, q: 3, g: 0.25 }); return;
      case 'woodBreak':
        this.osc(d, t, 0.2, { f0: 170, f1: 80, g: 0.8 }); this.nz(d, t, 0.35, { type: 'lowpass', f0: 1800, f1: 300, g: 0.8 });
        for (let i = 0; i < 7; i++) this.nz(d, t + 0.02 + R() * 0.3, 0.03 + R() * 0.03, { f0: 1200 + R() * 2400, q: 3, g: 0.35 });
        for (let i = 0; i < 3; i++) this.osc(d, t + 0.15 + i * 0.09 + R() * 0.05, 0.07, { f0: 250 + R() * 200, f1: 150, g: 0.3 });
        return;
    }
  }

  /** The one test step (sfx/step.wav, 0.24 s, the hit is right at the start). */
  private one(d: AudioNode, t: number, rate: number, surface: string | undefined, run: boolean, own: boolean) {
    // v1.165.0: wading in the sewer water = the recorded puddle splashes (quieter)
    if (surface === 'puddle' && this.bufs.steps) return this.clip(d, t, 'steps', `puddle.${run ? 'run' : 'walk'}`, rate, 0.55);
    // v1.145.5 (Dainis): grass walk = sfx/grass.wav (FSPGras_Walk_05), run = sfx/grass-run.wav (FSPGras_Run_05), both far quieter than concrete; EVERY other surface (concrete, wood, steel…) plays the one
    // running step (run-concrete) for walking AND running — only the pace changes.
    const buf = surface === 'grass' ? (run ? this.bufs['grass-run'] : this.bufs.grass) ?? this.bufs.grass ?? this.bufs['run-concrete'] ?? this.bufs.step
      : this.bufs['run-concrete'] ?? this.bufs.step;
    if (!buf) return;
    const c = this.ctx!;
    if (own) { // your own feet: one step at a time — a new step cuts the last one, and two within 90 ms are one
      if (this.ownCtx !== c) { this.ownCtx = c; this.ownT = -1; this.ownSrc = null; }
      if (t - this.ownT < 0.09) return;
      try { this.ownSrc?.stop(t); } catch { /* already ended */ }
      this.ownT = t;
    }
    const s = c.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
    if (surface === 'grass') { const h = c.createGain(); h.gain.value = GRASS_GAIN; s.connect(h); h.connect(d); } else s.connect(d); // v1.145.7: grass half as loud
    s.start(t);
    if (own) { this.ownSrc = s; s.onended = () => { if (this.ownSrc === s) this.ownSrc = null; }; }
  }
  private ownSrc: AudioBufferSourceNode | null = null;
  private ownT = -1;
  private ownCtx: BaseAudioContext | null = null;

  /** One recorded clip from a sprite: a random variation of list `key` (never the same one twice in a row). */
  private clip(d: AudioNode, t: number, sheet: 'steps' | 'monsters' | 'scuffs', key: string, rate: number, g: number) {
    const buf = this.bufs[sheet], list = (SFX_MANIFEST[sheet] as Record<string, Clip>)[key];
    if (!buf || !list?.length) return;
    let i = Math.floor(Math.random() * list.length);
    if (list.length > 1 && i === this.last.get(key)) i = (i + 1) % list.length;
    this.last.set(key, i);
    const [start, dur] = list[i], c = this.ctx!, s = c.createBufferSource();
    s.buffer = buf; s.playbackRate.value = rate;
    const gg = c.createGain(); gg.gain.value = g;
    s.connect(gg); gg.connect(d); s.start(t, start, dur);
  }

}
