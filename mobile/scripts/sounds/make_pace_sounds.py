"""Recorded runs' pace ping (Dec 2026): a soft two-note chime at each mile
or km, synthesized for Hound (no recordings). Run from mobile/:

    python3 scripts/sounds/make_pace_sounds.py

It writes assets/sounds/pace_ping.m4a (needs numpy and ffmpeg).
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')


def bell(freq, dur, start, total):
    t = np.arange(int(SR * total)) / SR
    out = np.zeros_like(t)
    m = t >= start
    tt = t[m] - start
    env = np.exp(-tt * 4.2) * (1 - np.exp(-tt * 400))
    for k, a in ((1, 1.0), (2.01, 0.35), (3.02, 0.12), (4.2, 0.05)):
        out[m] += a * np.sin(2 * np.pi * freq * k * tt)
    out[m] *= env
    return out


def write(name, x):
    x = x / np.abs(x).max() * 0.8
    pcm = (x * 32767).astype(np.int16)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav')
        with wave.open(w, 'wb') as f:
            f.setnchannels(1)
            f.setsampwidth(2)
            f.setframerate(SR)
            f.writeframes(pcm.tobytes())
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', w, '-c:a', 'aac', '-b:a', '96k', os.path.join(OUT, name)], check=True)


total = 1.1
write('pace_ping.m4a', bell(880, 0.6, 0.0, total) + 0.9 * bell(1318.5, 0.8, 0.18, total))
print('wrote pace_ping.m4a')
