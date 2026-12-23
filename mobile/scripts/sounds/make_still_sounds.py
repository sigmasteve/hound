"""Be still's sounds (0472, Dec 2026): loops to fall asleep to, synthesized
for Hound (no recordings). Run from mobile/:

    python3 scripts/sounds/make_still_sounds.py

It writes assets/sounds/still_rain.m4a, still_crickets.m4a, still_fire.m4a,
still_brown.m4a and still_quiet.m4a (near silence: it keeps the audio going
with the phone locked when no sound is picked), each a 40 s loop whose end
runs into its start (needs numpy and ffmpeg).
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 22050
LOOP = 40.0
FADE = 2.0
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
rng = np.random.default_rng(7)
N = int(SR * (LOOP + FADE))
t = np.arange(N) / SR


def onepole(x, a):
    """Low-pass: y[n] = y[n-1] + a (x[n] - y[n-1])."""
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc += a * (v - acc)
        y[i] = acc
    return y


def brown(n):
    x = np.cumsum(rng.standard_normal(n))
    # Keep it from wandering off: take out the slow drift.
    k = int(SR * 0.5)
    drift = np.convolve(x, np.ones(k) / k, mode='same')
    return x - drift


def loop(x):
    """The last FADE seconds fade into the first, so it repeats without a seam."""
    n = int(SR * LOOP)
    f = int(SR * FADE)
    out = x[:n].copy()
    ramp = np.linspace(0, 1, f)
    out[:f] = x[:f] * ramp + x[n:n + f] * (1 - ramp)
    return out


def write(name, x, level=0.5):
    x = x - x.mean()
    x = x / (np.abs(x).max() + 1e-9) * level
    pcm = (x * 32767).astype(np.int16)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav')
        with wave.open(w, 'wb') as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(SR)
            f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w, '-c:a', 'aac', '-b:a', '48k', os.path.join(OUT, name)], check=True)
    print('wrote', name)


# Brown noise: deep and even.
b = brown(N)
write('still_brown.m4a', loop(onepole(b, 0.25)), 0.45)

# Rain: soft hiss with a slow swell, and drops.
hiss = onepole(rng.standard_normal(N), 0.35) - onepole(rng.standard_normal(N), 0.02)
swell = 0.8 + 0.2 * np.sin(2 * np.pi * t / 13.0) + 0.1 * np.sin(2 * np.pi * t / 5.3)
rain = hiss * swell
drops = np.zeros(N)
for _ in range(int(LOOP * 18)):
    at = rng.integers(0, N - 2000)
    L = rng.integers(300, 1500)
    f0 = rng.uniform(1800, 4200)
    tt = np.arange(L) / SR
    drops[at:at + L] += rng.uniform(0.05, 0.25) * np.sin(2 * np.pi * f0 * tt * (1 - tt * 3)) * np.exp(-tt * 90)
write('still_rain.m4a', loop(rain + drops * 0.9 + 0.3 * onepole(b, 0.05)), 0.45)

# Crickets on a quiet night: chirps in bursts, two crickets, a breeze.
night = 0.25 * onepole(b, 0.03)
cr = np.zeros(N)
for f0, period, phase in ((4300, 1.1, 0.0), (4700, 1.45, 0.6)):
    s = phase
    while s < LOOP + FADE - 0.5:
        for k in range(3):
            a = int((s + k * 0.045) * SR)
            L = int(0.03 * SR)
            if a + L >= N:
                break
            tt = np.arange(L) / SR
            env = np.sin(np.pi * tt / 0.03) ** 2
            cr[a:a + L] += env * np.sin(2 * np.pi * f0 * tt) * 0.18
        s += period * rng.uniform(0.85, 1.15)
write('still_crickets.m4a', loop(night + cr), 0.35)

# A fire: a low rumble, a flicker, and crackles.
rumble = onepole(b, 0.08) * (0.8 + 0.2 * np.sin(2 * np.pi * t / 7.0))
crack = np.zeros(N)
for _ in range(int(LOOP * 9)):
    at = rng.integers(0, N - 600)
    L = rng.integers(40, 500)
    crack[at:at + L] += rng.standard_normal(L) * np.exp(-np.arange(L) / (L / 4)) * rng.uniform(0.2, 1.0)
write('still_fire.m4a', loop(rumble + 0.35 * crack), 0.45)

# Quiet: nearly nothing, just enough to keep the audio going.
write('still_quiet.m4a', loop(rng.standard_normal(N) * 0.001), 0.002)
