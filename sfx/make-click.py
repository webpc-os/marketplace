#!/usr/bin/env python3
"""Draws sfx/click.wav, the options' click: a double tick in the manner of NeoRAGEx's (measured
from it: 57 ms, two bright ticks 29 ms apart, the second a little lower and softer), made here
from filtered noise, not taken from it. Deterministic (fixed seed).
Usage: sfx/make-click.py
"""
import math
import random
import struct
import wave
from pathlib import Path

RATE = 44100
random.seed(1998)


def tick(at_ms, freq, gain, decay_ms, samples):
    """Noise through a two-pole resonator at `freq`, struck at `at_ms`, dying in `decay_ms`."""
    r = math.exp(-2 * math.pi * 1500 / RATE)  # bandwidth about 1.5 kHz
    c = 2 * r * math.cos(2 * math.pi * freq / RATE)
    y1 = y2 = 0.0
    start = int(at_ms * RATE / 1000)
    for i in range(start, len(samples)):
        t = (i - start) / RATE * 1000
        env = math.exp(-t / decay_ms)
        x = (random.random() * 2 - 1) * env
        y = x + c * y1 - r * r * y2
        y2, y1 = y1, y
        samples[i] += y * gain


samples = [0.0] * int(0.060 * RATE)
tick(0, 2900, 0.30, 1.6, samples)
tick(0, 2600, 0.035, 22, samples)  # the faint rattle that carries on between the ticks
tick(29, 2700, 0.22, 2.4, samples)
tick(29, 3000, 0.03, 18, samples)
# No low end, as NeoRAGEx's: a one-pole high-pass at about 1.3 kHz, run twice.
for _ in range(2):
    a = math.exp(-2 * math.pi * 1300 / RATE)
    prev_x = prev_y = 0.0
    for i, x in enumerate(samples):
        y = a * (prev_y + x - prev_x)
        prev_x, prev_y = x, y
        samples[i] = y
peak = max(abs(s) for s in samples)
scale = 0.21 / peak  # as loud as NeoRAGEx's (its peak about 0.21 of full scale)
fade = int(0.003 * RATE)
for i in range(fade):
    samples[-1 - i] *= i / fade
out = Path(__file__).with_name('click.wav')
with wave.open(str(out), 'wb') as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, s * scale)) * 32767)) for s in samples))
print(out.name, len(samples), 'samples')
