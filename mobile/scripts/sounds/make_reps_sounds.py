"""The rep coach's sounds (0348): a yip, a bark (two), a whine and a howl,
synthesized for Hound (no recordings). Run from mobile/:

    python3 scripts/sounds/make_reps_sounds.py

It writes assets/sounds/reps_*.m4a (needs numpy and ffmpeg).
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
rng = np.random.default_rng(7)


def voice(f0, dur, formants=((900, 1.0), (1900, 0.6), (3000, 0.25)), harm=14, breath=0.08):
    """A voiced sound whose pitch follows f0 (Hz per sample), shaped by a few formants."""
    t = np.arange(int(SR * dur)) / SR
    phase = 2 * np.pi * np.cumsum(f0) / SR
    out = np.zeros_like(t)
    for k in range(1, harm + 1):
        fk = f0 * k
        gain = sum(a / (1 + ((fk - fc) / (fc * 0.35)) ** 2) for fc, a in formants) / k ** 0.6
        out += gain * np.sin(k * phase) * (fk < SR / 2 - 500)
    noise = rng.standard_normal(len(t))
    noise = np.convolve(noise, np.ones(6) / 6, mode='same')
    return out + breath * noise * np.abs(out).max()


def env(n, attack, release, hold=0.0):
    a = int(SR * attack)
    r = int(SR * release)
    h = max(0, n - a - r)
    e = np.concatenate([np.linspace(0, 1, a) ** 0.7, np.ones(h), np.linspace(1, 0, r) ** 1.8])
    return e[:n] if len(e) >= n else np.pad(e, (0, n - len(e)))


def glide(points, dur):
    """Pitch through (time share, Hz) points."""
    n = int(SR * dur)
    xs = np.array([p[0] for p in points]) * n
    ys = np.array([p[1] for p in points])
    return np.interp(np.arange(n), xs, ys)


def one_bark(base=420, dur=0.17):
    f0 = glide([(0, base * 1.25), (0.25, base * 1.35), (1, base * 0.8)], dur)
    s = voice(f0, dur, formants=((700, 1.0), (1500, 0.8), (2600, 0.3)), breath=0.35)
    return s * env(len(s), 0.006, dur * 0.7)


def yip():
    dur = 0.11
    f0 = glide([(0, 900), (0.3, 1050), (1, 760)], dur)
    s = voice(f0, dur, formants=((1200, 1.0), (2400, 0.7)), breath=0.2)
    return s * env(len(s), 0.004, dur * 0.75)


def bark():
    gap = np.zeros(int(SR * 0.07))
    return np.concatenate([one_bark(430), gap, one_bark(470, 0.15)])


def whine():
    dur = 0.75
    f0 = glide([(0, 720), (0.35, 1020), (0.7, 900), (1, 640)], dur)
    f0 = f0 * (1 + 0.025 * np.sin(2 * np.pi * 7 * np.arange(len(f0)) / SR))
    s = voice(f0, dur, formants=((1100, 1.0), (2300, 0.35)), harm=8, breath=0.05)
    return s * env(len(s), 0.08, 0.3)


def howl():
    dur = 1.7
    f0 = glide([(0, 380), (0.25, 560), (0.7, 600), (1, 430)], dur)
    vib = 1 + 0.03 * np.sin(2 * np.pi * 5.5 * np.arange(len(f0)) / SR) * np.linspace(0.2, 1, len(f0))
    s = voice(f0 * vib, dur, formants=((800, 1.0), (1700, 0.4), (2800, 0.15)), harm=10, breath=0.04)
    return s * env(len(s), 0.25, 0.6)


def save(name, s):
    s = s / (np.abs(s).max() + 1e-9) * 0.7
    pcm = (np.concatenate([s, np.zeros(int(SR * 0.03))]) * 32767).astype(np.int16)
    with tempfile.NamedTemporaryFile(suffix='.wav', delete=False) as f:
        path = f.name
    with wave.open(path, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    out = os.path.join(OUT, f'reps_{name}.m4a')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-c:a', 'aac', '-b:a', '96k', out], check=True)
    os.remove(path)
    print(out)


if __name__ == '__main__':
    save('yip', yip())
    save('bark', bark())
    save('whine', whine())
    save('howl', howl())
