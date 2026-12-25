# Makes the grey box's own sounds from plain noise and falling tones. Nobody has listened to them yet.
#   python3 examples/keep-them-honest/draw-sounds.py      It needs numpy.
import json, wave
from pathlib import Path
import numpy as np
RATE, OUT = 44100, Path(__file__).parent / 'sounds'
noise = np.random.default_rng(7)
def low(x, hz):
    k, y, out = 1 - np.exp(-2 * np.pi * hz / RATE), 0.0, np.empty_like(x)
    for i, v in enumerate(x):
        y += k * (v - y); out[i] = y
    return out
def save(name, x, peak):
    x = x / np.abs(x).max() * peak
    with wave.open(str(OUT / f'{name}.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(RATE); w.writeframes((x * 32767).astype('<i2').tobytes())
t = lambda s: np.arange(int(s * RATE)) / RATE
def tone(s, a, b, fall): x = t(s); f = b + (a - b) * np.exp(-x * 28); return np.sin(2 * np.pi * np.cumsum(f) / RATE) * np.exp(-x * fall)
hiss = lambda s, fall, hz: low(noise.uniform(-1, 1, len(t(s))), hz) * np.exp(-t(s) * fall)
save('thump', tone(0.45, 150, 46, 11) + 1.6 * hiss(0.45, 34, 1400) + 0.5 * np.roll(hiss(0.45, 60, 5000), 500), 0.85)
save('snap', tone(0.12, 420, 190, 45) * 0.6 + hiss(0.12, 70, 3500), 0.5)
save('throw', hiss(0.25, 9, 1500) * np.sin(np.pi * t(0.25) / 0.25), 0.3)
save('catch', tone(0.14, 260, 120, 40) + hiss(0.14, 60, 2500), 0.55)
# A crowd: many voices are only noise that swells. The cheer rises and is bright; the groan falls and is dark.
save('cheer', low(noise.uniform(-1, 1, len(t(1.8))), 2600) * np.sin(np.pi * np.minimum(t(1.8) / 1.8, 1) ** 0.5), 0.45)
save('groan', low(noise.uniform(-1, 1, len(t(1.1))), 520) * np.sin(np.pi * (t(1.1) / 1.1) ** 0.6), 0.45)
# The last five seconds of the play clock: a dry tick, each a tone higher than the one before.
for n, hz in zip((5, 4, 3, 2, 1), (660, 740, 830, 932, 1175)):
    save(f'tick-{n}', np.sin(2 * np.pi * hz * t(0.09)) * np.exp(-t(0.09) * 48) + 0.35 * hiss(0.09, 160, 6000), 0.4)
# The voice at the line: a short bark, a buzz through the shape of an open mouth.
def bark(s, pitch):
    x = t(s); f = pitch * (1.12 - 0.5 * x / s); buzz = 2 * (np.cumsum(f) / RATE % 1) - 1
    mouth = sum(g * np.convolve(buzz, np.sin(2 * np.pi * hz * t(0.02)) * np.exp(-t(0.02) * 260))[:len(x)] for hz, g in ((640, 1), (1150, 0.6), (2500, 0.2)))
    return mouth * np.minimum(1, x * 90) * np.exp(-np.maximum(0, x - 0.1) * 26)
save('hut', bark(0.26, 150), 0.55)
# The crowd at the end of a half: two seconds of many voices, that begin and end quietly so that one can follow another.
save('roar', low(noise.uniform(-1, 1, len(t(2.4))), 1500) * np.sin(np.pi * t(2.4) / 2.4) ** 0.8, 0.4)
