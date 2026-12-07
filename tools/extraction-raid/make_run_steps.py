# Run steps from the pack's WALK clips: one clean hit, trimmed to 0.24 s, high-pass 120 Hz, highs muffled
# (low-pass ~3 kHz + gentle shelf), quieter than the walk step (RMS = 0.7 x the concrete walk step).
import sys, wave, numpy as np
from scipy.signal import butter, sosfilt, resample_poly
SRC, OUT = sys.argv[1], sys.argv[2]
PICK = {'concrete': 'concrete/FSPConc_Walk_03.wav', 'grass': 'grass/FSPGras_Walk_04.wav', 'wood': 'wood/FSPWood_Walk_05.wav', 'steel': 'steel/FSPMetl_Walk_03.wav'}
def load(f):
    w = wave.open(f); n = w.getnframes(); sr = w.getframerate(); ch = w.getnchannels(); sw = w.getsampwidth(); raw = w.readframes(n)
    if sw == 3:
        a = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3); d = a[:, 0].astype(np.int32) | (a[:, 1].astype(np.int32) << 8) | (a[:, 2].astype(np.int32) << 16)
        d = np.where(d >= 1 << 23, d - (1 << 24), d) / float(1 << 23)
    else: d = np.frombuffer(raw, dtype=np.int16) / 32768.0
    if ch > 1: d = d.reshape(-1, ch).mean(1)
    return d, sr
def save(f, d, sr):
    w = wave.open(f, 'wb'); w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes((np.clip(d, -1, 1) * 32767).astype(np.int16).tobytes()); w.close()
ref, rsr = load(OUT + '/step.wav'); ref_rms = np.sqrt((ref[: int(rsr * 0.12)] ** 2).mean())
for k, f in PICK.items():
    d, sr = load(SRC + '/' + f)
    d = resample_poly(d, 1, 3) if sr == 48000 else d; sr = 16000 if sr == 48000 else sr
    d = resample_poly(d, 2, 1); sr *= 2  # 32 kHz like the walk steps
    h = int(sr * 0.003); env = np.array([np.abs(d[i:i + h]).max() for i in range(0, len(d) - h, h)])
    i0 = max(0, int(np.argmax(env > env.max() * 0.3)) * h - int(sr * 0.004))  # start just before the hit
    d = d[i0:i0 + int(sr * 0.24)]
    d = sosfilt(butter(2, 120, 'highpass', fs=sr, output='sos'), d)
    d = sosfilt(butter(2, 3000, 'lowpass', fs=sr, output='sos'), d)  # muffled highs
    n = len(d); fade = np.ones(n); fo = int(sr * 0.06); fade[-fo:] = np.linspace(1, 0, fo) ** 2; d *= fade
    d[: int(sr * 0.002)] *= np.linspace(0, 1, int(sr * 0.002))
    rms = np.sqrt((d[: int(sr * 0.12)] ** 2).mean()); d *= (ref_rms * 0.7) / max(rms, 1e-6)
    pk = np.abs(d).max(); d *= min(1, 0.85 / pk)
    save(f'{OUT}/run-{k}.wav', d, sr); print(k, f, round(len(d) / sr, 3), 'peak', round(np.abs(d).max(), 3))
