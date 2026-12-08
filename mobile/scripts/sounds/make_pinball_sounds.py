"""Hound Pinball's sounds (0353): the flipper's clack, a bumper's pop, the
Fetch ramp's whoosh up and over, the drain and multiball's fanfare,
synthesized for Hound (no recordings). Run from mobile/:

    python3 scripts/sounds/make_pinball_sounds.py

It writes assets/sounds/pinball_*.m4a (needs numpy and ffmpeg).
"""
import os
import subprocess
import tempfile
import wave

import numpy as np

SR = 44100
OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'sounds')
rng = np.random.default_rng(11)


def t_of(dur):
    return np.arange(int(SR * dur)) / SR


def decay(n, k):
    return np.exp(-np.arange(n) / SR * k)


def tone(freq, dur, k=8.0, harmonics=(1.0, 0.4, 0.2)):
    t = t_of(dur)
    out = sum(a * np.sin(2 * np.pi * freq * (i + 1) * t) for i, a in enumerate(harmonics))
    return out * decay(len(t), k)


def noise(dur, smooth=1):
    n = rng.standard_normal(int(SR * dur))
    if smooth > 1:
        n = np.convolve(n, np.ones(smooth) / smooth, mode='same')
    return n


def write(name, x):
    x = x / (np.abs(x).max() + 1e-9) * 0.85
    pcm = (x * 32767).astype(np.int16)
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, name + '.wav')
        with wave.open(path, 'wb') as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes(pcm.tobytes())
        out = os.path.join(OUT, name + '.m4a')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-c:a', 'aac', '-b:a', '96k', out], check=True)
    print('wrote', name)


def flip():
    # A short plastic clack: a click of noise and a low thump.
    click = noise(0.04, 2) * decay(int(SR * 0.04), 140)
    thump = tone(140, 0.09, k=45, harmonics=(1.0, 0.3))
    x = np.zeros(int(SR * 0.1))
    x[: len(click)] += click * 0.7
    x[: len(thump)] += thump
    return x


def bumper():
    # A springy pop: a bright ping that bends down, over a tap.
    t = t_of(0.22)
    f = 1100 * np.exp(-t * 9) + 420
    ping = np.sin(2 * np.pi * np.cumsum(f) / SR) * decay(len(t), 16)
    tap = noise(0.02, 3) * decay(int(SR * 0.02), 200)
    ping[: len(tap)] += tap * 0.6
    return ping


def ramp():
    # A whoosh rising then falling, with a little rattle on the rails.
    t = t_of(0.9)
    n = noise(0.9, 4)
    shape = np.sin(np.pi * t / 0.9) ** 1.5
    f = 300 + 900 * np.sin(np.pi * t / 0.9)
    whistle = np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.25
    rattle = (np.sin(2 * np.pi * 38 * t) > 0.8) * noise(0.9, 2) * 0.15
    return (n * 0.6 + whistle + rattle) * shape


def drain():
    # Down a sad slide: three falling tones.
    parts = [tone(f, 0.22, k=6) for f in (523, 415, 330)]
    parts[-1] = tone(262, 0.5, k=4)
    return np.concatenate(parts)


def multiball():
    # A fanfare up the scale, the last note held.
    notes = (523, 659, 784, 1047)
    out = [tone(f, 0.12, k=10) for f in notes[:-1]]
    out.append(tone(notes[-1], 0.6, k=3) + tone(notes[-1] * 1.5, 0.6, k=4) * 0.3)
    return np.concatenate(out)


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    write('pinball_flip', flip())
    write('pinball_bumper', bumper())
    write('pinball_ramp', ramp())
    write('pinball_drain', drain())
    write('pinball_multiball', multiball())
