"""Build the recorded sound sprites for Extraction Raid (v1.134.0).

Usage: python3 make_sfx.py <unzipped footsteps pack dir> <unzipped monster pack dir> <laugh .flac> <repo root>

Writes <repo>/extraction-raid/sfx/steps.mp3 + monsters.mp3 (mono, all clips one after another with silence
between them) and src/audio/sfxManifest.ts (where each clip starts and how long it is).
Sources:
  - footsteps: "pack2_footsteps" (FSP* files) — Dainis's download (surface folders grass, leaves, …)
  - monsters:  Ogrebane, "Monster Sound Effects 2", OpenGameArt, CC0
  - laugh:     qubodup, "evil laughter" (qubodupevillaughter.flac), OpenGameArt
"""
import os, subprocess, sys, json
import numpy as np

FS, SR = sys.argv[1], 32000
MON, LAUGH, REPO = sys.argv[2], sys.argv[3], sys.argv[4]
GAP = 0.25  # silence between clips (s) — also covers mp3 encoder delay


def load(f):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', f, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def trim(a, maxlen, pre=0.01, thr=0.03):
    on = int(np.argmax(np.abs(a) > thr * np.abs(a).max()))
    a = a[max(0, on - int(pre * SR)):]
    if maxlen: a = a[:int(maxlen * SR)]
    # cut trailing silence, then a short fade-out
    idx = np.nonzero(np.abs(a) > 0.01 * np.abs(a).max())[0]
    a = a[:idx[-1] + int(0.02 * SR)] if len(idx) else a
    n = min(len(a), int(0.06 * SR))
    a[-n:] *= np.linspace(1, 0, n)
    return a


def norm(a, peak=0.89):
    m = np.abs(a).max()
    return a * (peak / m) if m > 0 else a


def sprite(name, clips):
    """clips: list of (key, samples) → writes mp3, returns {key: [start, dur]}"""
    G = GAP
    gap = np.zeros(int(G * SR), np.float32)
    parts, man, t = [gap], {}, G
    for k, a in clips:
        man.setdefault(k[0], []).append([round(t, 4), round(len(a) / SR, 4)])
        parts += [a, gap]; t += len(a) / SR + G
    data = np.concatenate(parts).clip(-1, 1)
    out = os.path.join(REPO, 'extraction-raid', 'sfx', name)
    os.makedirs(os.path.dirname(out), exist_ok=True)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'libmp3lame', '-b:a', '56k', out], input=data.tobytes(), check=True)
    print(name, f'{t:.1f} s', f'{os.path.getsize(out) // 1024} KB')
    return man


# ---- footsteps (v1.136.0, Dainis's footstep spec): 16 surface folders + the golem steps for the BOSS only.
# All 6 Walk + all 6 Run recordings per surface go into steps.mp3, all 6 Scuff recordings into scuffs.mp3.
# Processing keeps the natural sound: leading silence cut, long tails cut (most files are ~1 s), a gentle
# high-pass (~150 Hz, 2 poles) against booming bass, short fade-out, and every clip of a set gets the same
# loudness (RMS of the step itself), so no step is lost and none jumps out.
SURF = {'grass': 'grass', 'dirt': 'dirt', 'leaves': 'leaves', 'woodtwigs': 'woodtwigs', 'concrete': 'concrete', 'rock': 'rock',
        'stone': 'stone', 'wood': 'wood', 'woodstairs': 'woodstairs', 'steel': 'steel', 'metalgrate': 'metalgrate', 'tile': 'tile',
        'sand': 'sand', 'mud': 'mud', 'puddle': 'puddle', 'carpet': 'carpet', 'golem': 'heavy'}
LONG = {'leaves', 'woodtwigs', 'sand', 'mud', 'puddle', 'heavy'}  # these rustle / splash longer


def hp(a, f):
    if not f: return a
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', f'highpass=f={f}', '-f', 'f32le', '-'],
                         input=a.astype(np.float32).tobytes(), capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()


def prep(path, key, gait):
    a = load(path)
    a = trim(a, (0.55 if key in LONG else 0.42) if gait != 'Scuff' else 0.6)
    a = hp(a, 0 if key == 'heavy' else 150)
    n = min(len(a), int(0.06 * SR)); a[-n:] *= np.linspace(1, 0, n)
    return a


steps, scuffs = [], []
for folder, key in SURF.items():
    files = sorted(os.listdir(os.path.join(FS, folder)))
    for gait in ('Walk', 'Run', 'Scuff'):
        if key == 'heavy' and gait == 'Scuff': continue
        clips = [prep(os.path.join(FS, folder, f), key, gait) for f in files if f'_{gait}_' in f]
        rms = [np.sqrt(np.mean(c[:int(0.2 * SR)] ** 2)) for c in clips]
        tgt = float(np.median(rms))
        clips = [c * (tgt / max(r, 1e-6)) for c, r in zip(clips, rms)]
        m = max(np.abs(c).max() for c in clips)
        (scuffs if gait == 'Scuff' else steps).extend(((f'{key}.{gait.lower()}',), c * (0.89 / m)) for c in clips)
GAP = 0.12
sm = sprite('steps.mp3', steps)
sc = sprite('scuffs.mp3', scuffs)
GAP = 0.25

# ---- monsters: 17 growls + the laugh in two parts (big laugh, short chuckle)
mons = [((f'growl',), norm(trim(load(os.path.join(MON, f'monster-{i}.wav')), 0))) for i in range(1, 18)]
lg = load(LAUGH)
mons += [(('laugh',), norm(trim(lg[:int(2.05 * SR)], 0))), (('laugh',), norm(trim(lg[int(3.15 * SR):int(4.2 * SR)], 0)))]
mm = sprite('monsters.mp3', mons)

man = {'steps': sm, 'scuffs': sc, 'monsters': mm}
ts = ('// GENERATED by tools/extraction-raid/make_sfx.py — where each recorded clip sits in the sprite files\n'
      '// (extraction-raid/sfx/*.mp3): [start s, length s]. Do not edit by hand.\n'
      f'export const SFX_MANIFEST = {json.dumps(man, separators=(",", ":"))} as const;\n')
open(os.path.join(REPO, 'tools', 'extraction-raid', 'src', 'audio', 'sfxManifest.ts'), 'w').write(ts)
