// Story intro (v1.157.0, Dainis's storyline brief): four painted cinematic pictures
// (extraction-raid/intro/1-4.jpg, the story text is painted in) shown before the lobby on the
// first launch, ~7 s each with slow cross-fades and a gentle push-in, then the tagline
// SURVIVE. FIGHT. SCAVENGE. EXTRACT. and a fade into the forest-camp lobby.
// Skip button the whole time, tap / click / Space / → = next picture, Esc = skip.
// Pictures are drawn "contain" over a blurred copy of themselves, so the painted text is never
// cut off on any screen shape. Music = a small WebAudio pad (no audio file), started by the first
// tap or key (browsers block sound before that). Done / skipped → localStorage `ext_intro`.

const KEY = 'ext_intro';
const SLIDE_MS = 7000, FADE_MS = 1200, TAG_MS = 3600;
export const INTRO_SLIDES = ['The Alien Invasion', 'Radiation and Human Mutations', 'The Survivors', 'Hidden Dungeons and Forgotten Secrets'];
export const TAGLINE = ['SURVIVE.', 'FIGHT.', 'SCAVENGE.', 'EXTRACT.'];

export function introSeen(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return true; }
}
function markSeen() { try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ } }

/** Should the intro play on this page load? `?intro=1` forces it, `?intro=0` skips it. */
export function wantIntro(): boolean {
  const q = new URLSearchParams(location.search).get('intro');
  if (q === '1') return true;
  if (q === '0') return false;
  return !introSeen();
}

const CSS = `
#intro{position:fixed;inset:0;z-index:9000;background:#05070c;overflow:hidden;user-select:none;-webkit-user-select:none;cursor:pointer;
  font-family:'Lilita One',system-ui,sans-serif;transition:opacity 1s ease;touch-action:manipulation}
#intro.out{opacity:0;pointer-events:none}
#intro .iv{position:absolute;inset:0;opacity:0;transition:opacity ${FADE_MS}ms ease}
#intro .iv.on{opacity:1}
#intro .iv-bg{position:absolute;inset:-6%;background:center/cover no-repeat;filter:blur(26px) brightness(.45) saturate(1.15)}
#intro .iv-img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform-origin:50% 60%;transform:scale(1)}
#intro .iv.on .iv-img{transform:scale(1.03);transition:transform ${SLIDE_MS + FADE_MS}ms linear}
#intro .iv-shade{position:absolute;left:0;right:0;bottom:0;height:22%;background:linear-gradient(transparent,rgba(0,0,0,.55));pointer-events:none}
#intro .ibar{position:absolute;left:50%;bottom:max(18px,3.2vh);transform:translateX(-50%);display:flex;gap:8px;z-index:3}
#intro .ibar i{display:block;width:clamp(28px,6vw,64px);height:5px;border-radius:3px;background:rgba(255,255,255,.25);overflow:hidden}
#intro .ibar i b{display:block;height:100%;width:0;background:#ffd34d;border-radius:3px}
#intro .iskip{position:absolute;right:max(16px,2.4vw);bottom:max(14px,2.6vh);z-index:4;min-height:44px;padding:0 22px;border-radius:14px;
  border:2px solid #f2c75c;background:linear-gradient(#2a2f3a,#12151c);color:#fff;font:inherit;font-size:clamp(16px,2.1vw,24px);letter-spacing:.06em;
  box-shadow:0 4px 14px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.15);cursor:pointer}
#intro .iskip:hover{background:linear-gradient(#3a4150,#1b1f28)}
#intro .inext{position:absolute;left:max(16px,2.4vw);bottom:max(18px,3vh);z-index:3;color:rgba(255,255,255,.8);font-size:clamp(13px,1.5vw,17px);
  text-shadow:0 2px 4px #000;pointer-events:none;animation:ipulse 2s ease-in-out infinite}
#intro .isnd{position:absolute;top:max(12px,2vh);right:max(12px,2vw);z-index:4;padding:6px 14px;border-radius:20px;background:rgba(0,0,0,.55);
  color:#fff;font:inherit;font-size:clamp(12px,1.4vw,16px);border:1px solid rgba(255,255,255,.3);cursor:pointer}
#intro .isnd.gone{display:none}
#intro .itag{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;align-content:center;flex-wrap:wrap;gap:.2em .5em;padding:0 6vw;z-index:2;
  font-size:clamp(30px,7vw,96px);color:#fff;font-family:'Lilita One',system-ui,sans-serif;background:radial-gradient(ellipse at center,rgba(0,0,0,.45),rgba(0,0,0,.15) 70%);text-align:center;pointer-events:none}
#intro .itag span{opacity:0;transform:translateY(14px) scale(.92);transition:opacity .45s ease,transform .45s cubic-bezier(.2,1.6,.4,1);
  text-shadow:0 4px 0 #0008,0 0 24px rgba(255,200,60,.35)}
#intro .itag span.on{opacity:1;transform:none}
#intro .itag .ilg{flex-basis:100%;text-align:center;opacity:0;transform:scale(.85);transition:opacity .6s ease,transform .6s cubic-bezier(.2,1.4,.4,1)}
#intro .itag .ilg.on{opacity:1;transform:none}
#intro .itag .ilg img{width:min(560px,70vw);max-height:40vh;object-fit:contain;filter:drop-shadow(0 8px 22px rgba(0,0,0,.6))}
#intro .itag span:last-child{color:#ffd34d}
@keyframes ipulse{50%{opacity:.45}}
`;

/** Ambient intro music: low drone + slow minor pad that changes chord with every picture, soft wind. */
class IntroMusic {
  private ac: AudioContext | null = null;
  private master: GainNode | null = null;
  private pad: { o: OscillatorNode[]; g: GainNode }[] = [];
  private nodes: AudioScheduledSourceNode[] = [];
  constructor(private vol: number) {}
  get started() { return !!this.ac; }
  start(slide: number) {
    if (this.ac || this.vol <= 0) return;
    try {
      const AC = (window as any).AudioContext || (window as any).webkitAudioContext; if (!AC) return;
      const ac: AudioContext = new AC(); this.ac = ac;
      const m = ac.createGain(); m.gain.value = 0; m.connect(ac.destination); this.master = m;
      m.gain.linearRampToValueAtTime(0.32 * this.vol, ac.currentTime + 2.5);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; lp.Q.value = 0.6; lp.connect(m);
      const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 380; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); this.nodes.push(lfo);
      // drone on A
      for (const [f, t, g] of [[55, 'sine', 0.5], [110, 'triangle', 0.12]] as [number, OscillatorType, number][]) {
        const o = ac.createOscillator(), gn = ac.createGain(); o.type = t; o.frequency.value = f; gn.gain.value = g; o.connect(gn); gn.connect(m); o.start(); this.nodes.push(o);
      }
      // wind: filtered noise
      const len = ac.sampleRate * 3, buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.createBufferSource(); n.buffer = buf; n.loop = true;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 0.7;
      const ng = ac.createGain(); ng.gain.value = 0.05; n.connect(bp); bp.connect(ng); ng.connect(m); n.start(); this.nodes.push(n);
      // pad voices (3 notes, 2 detuned saws each)
      for (let v = 0; v < 3; v++) {
        const g = ac.createGain(); g.gain.value = 0.055; g.connect(lp);
        const o = [-6, 6].map((det) => { const os = ac.createOscillator(); os.type = 'sawtooth'; os.detune.value = det; os.connect(g); os.start(); this.nodes.push(os); return os; });
        this.pad.push({ o, g });
      }
      this.chord(slide, true);
    } catch { this.ac = null; }
  }
  /** Am – F – C – E (unresolved, mysterious) – then A minor swell on the tagline. */
  chord(i: number, now = false) {
    const ac = this.ac; if (!ac) return;
    const CH = [[220, 261.63, 329.63], [174.61, 220, 261.63], [196, 261.63, 329.63], [164.81, 207.65, 246.94], [220, 277.18, 329.63]];
    const c = CH[Math.min(i, CH.length - 1)], t = ac.currentTime, ramp = now ? 0.05 : 1.6;
    this.pad.forEach((p, k) => p.o.forEach((o) => { o.frequency.cancelScheduledValues(t); o.frequency.setValueAtTime(o.frequency.value, t); o.frequency.linearRampToValueAtTime(c[k], t + ramp); }));
    if (!now) this.boom();
  }
  /** soft low hit on a picture change */
  boom() {
    const ac = this.ac, m = this.master; if (!ac || !m) return;
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = 'sine'; o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 1.2);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.connect(g); g.connect(m); o.start(t); o.stop(t + 1.7);
  }
  swell() { const ac = this.ac; if (!ac) return; this.chord(4); this.pad.forEach((p) => { p.g.gain.linearRampToValueAtTime(0.09, ac.currentTime + 1.2); }); }
  stop(ms = 900) {
    const ac = this.ac, m = this.master; if (!ac || !m) return;
    const t = ac.currentTime; m.gain.cancelScheduledValues(t); m.gain.setValueAtTime(m.gain.value, t); m.gain.linearRampToValueAtTime(0, t + ms / 1000);
    setTimeout(() => { try { this.nodes.forEach((n) => n.stop()); ac.close(); } catch { /* ignore */ } }, ms + 100);
    this.ac = null;
  }
}

/** Play the intro; resolves when it has faded out (finished or skipped). */
export function playIntro(opts: { volume?: number; base?: string } = {}): Promise<void> {
  return new Promise((done) => {
    if (!document.getElementById('introCss')) { const st = document.createElement('style'); st.id = 'introCss'; st.textContent = CSS; document.head.appendChild(st); }
    const small = Math.min(innerWidth, innerHeight * 16 / 9) <= 1000;
    const base = opts.base ?? 'intro/';
    const src = (i: number) => `${base}${i + 1}${small ? '-s' : ''}.jpg?v=1`;
    const root = document.createElement('div'); root.id = 'intro';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-label', 'Story introduction');
    root.innerHTML = INTRO_SLIDES.map((t, i) => `<div class="iv" data-i="${i}"><div class="iv-bg" style="background-image:url('${src(i)}')"></div>`
      + `<img class="iv-img" src="${src(i)}" alt="${t}" draggable="false"><div class="iv-shade"></div></div>`).join('')
      + `<div class="itag"><div class="ilg"><img src="logo.webp?v=1" alt="Extraction Raid"></div>${TAGLINE.map((w) => `<span>${w}</span>`).join('')}</div>`
      + `<div class="ibar">${INTRO_SLIDES.map(() => '<i><b></b></i>').join('')}</div>`
      + `<div class="inext">Tap to continue ›</div>`
      + `<button class="isnd" type="button">🔊 Tap for sound</button>`
      + `<button class="iskip" type="button">SKIP »</button>`;
    document.body.appendChild(root);
    const slides = [...root.querySelectorAll<HTMLElement>('.iv')], bars = [...root.querySelectorAll<HTMLElement>('.ibar b')];
    const tag = root.querySelector<HTMLElement>('.itag')!, next = root.querySelector<HTMLElement>('.inext')!, snd = root.querySelector<HTMLElement>('.isnd')!;
    const music = new IntroMusic(opts.volume ?? 0.8);
    let cur = -1, timer = 0, t0 = 0, raf = 0, ended = false;

    const finish = () => {
      if (ended) return; ended = true; markSeen();
      clearTimeout(timer); cancelAnimationFrame(raf);
      removeEventListener('keydown', onKey, true);
      music.stop(); root.classList.add('out');
      setTimeout(() => { root.remove(); done(); }, 1000);
    };
    const tagline = () => {
      cur = slides.length; slides.forEach((s) => s.classList.remove('on'));
      slides[slides.length - 1].classList.add('on'); slides[slides.length - 1].querySelector<HTMLElement>('.iv-img')!.style.opacity = '0';
      bars.forEach((b) => (b.style.width = '100%')); next.style.display = 'none';
      music.swell();
      [...tag.children].forEach((w, i) => setTimeout(() => w.classList.add('on'), 250 + i * 520));
      timer = window.setTimeout(finish, TAG_MS);
    };
    const show = (i: number) => {
      clearTimeout(timer);
      if (i >= slides.length) { tagline(); return; }
      if (cur >= 0) bars[cur].style.width = '100%';
      cur = i; slides.forEach((s, k) => s.classList.toggle('on', k === i));
      if (i > 0) music.chord(i);
      t0 = performance.now();
      timer = window.setTimeout(() => show(i + 1), SLIDE_MS);
    };
    const tick = () => { if (cur >= 0 && cur < bars.length) bars[cur].style.width = Math.min(100, (performance.now() - t0) / SLIDE_MS * 100) + '%'; raf = requestAnimationFrame(tick); };
    const wake = () => { if (!music.started) { music.start(Math.max(0, Math.min(cur, 3))); snd.classList.add('gone'); } };
    const advance = () => { if (cur < slides.length) show(cur + 1); else finish(); };
    const onKey = (e: KeyboardEvent) => {
      if (ended) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); return; }
      if (e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); wake(); advance(); }
    };
    root.addEventListener('pointerdown', (e) => { e.stopPropagation(); wake(); });
    root.addEventListener('click', (e) => {
      e.stopPropagation();
      const t = e.target as HTMLElement;
      if (t.closest('.iskip')) { finish(); return; }
      if (t.closest('.isnd')) return; // only turns the music on
      advance();
    });
    addEventListener('keydown', onKey, true);
    // start when the first picture is ready (or after 2.5 s anyway)
    let started = false;
    const go = () => { if (started || ended) return; started = true; show(0); raf = requestAnimationFrame(tick); };
    const first = slides[0].querySelector<HTMLImageElement>('img')!;
    if (first.complete) go(); else { first.addEventListener('load', go, { once: true }); first.addEventListener('error', go, { once: true }); setTimeout(go, 2500); }
    (window as any).__intro = { next: advance, skip: finish, get slide() { return cur; } }; // test hook
  });
}
