"""창가 자리 — 오피스용 오리지널 재즈 루프. 외부 샘플 없이 스테레오 WAV를 생성한다."""

import sys
from pathlib import Path

import numpy as np
from scipy.io.wavfile import write
from scipy.signal import butter, fftconvolve, sosfilt

RATE = 44100
BEAT = 60 / 80
BAR = 4 * BEAT
rng = np.random.default_rng(94)
# 첫 음은 베이스, 나머지는 전자 피아노의 밀집 보이싱. 32마디 A A' B A''.
chords = {
    "F": (41, 52, 57, 60, 67), "F7": (41, 51, 57, 62, 67),
    "D7": (38, 54, 60, 63, 69), "Gm": (31, 53, 57, 58, 62),
    "C7": (36, 52, 58, 62, 69), "Am": (33, 55, 59, 60, 64),
    "Bb": (34, 53, 57, 60, 62), "Bbm": (37, 53, 55, 58, 61),
    "Eb7": (39, 55, 60, 61, 65), "F6": (41, 50, 57, 60, 67),
}
chart = [
    "F", "D7", "Gm", "C7", "Am", "D7", "Gm", "C7",
    "F", "F7", "Bb", "Bbm", "Am", "D7", "Gm", "C7",
    "Bb", "Eb7", "Am", "D7", "Gm", "C7", "F", "C7",
    "F", "D7", "Gm", "C7", "Am", "D7", "F6", "C7",
]
mix = np.zeros((int(len(chart) * BAR * RATE), 2))

# 8분음표 자리의 선율. 쉼표 자리는 앞 음이 자연스럽게 감쇠한다.
a = ["- - 69 72 76 - 74 -", "72 - - 69 - 66 - -", "- 65 69 70 74 - - -", "- - 76 74 70 - 67 -"]
theme = [
    *a, "- 67 71 72 - 76 - -", "75 - 72 - - 69 66 -", "65 - - 62 69 - - -", "- - - - - 64 67 -",
    a[0], "- 72 69 - 67 - - 65", "62 - 65 69 72 - - -", "- 70 67 - 65 - 61 -",
    "60 - - - 64 67 71 -", "- - 69 - - 66 - -", "67 - 69 70 - 74 - -", "76 - - - - - 79 -",
    "77 - 74 - - 72 69 -", "- 67 70 - - 73 77 -", "76 - - 72 71 - 67 -", "- - 69 - 72 - - -",
    "74 - - 77 81 - - 77", "76 - 74 - - 70 67 -", "69 - - - 67 - 65 -", "- - - - - 64 67 -",
    *a, "- 72 76 - - 79 76 -", "75 - - 72 69 - 66 -", "67 - 69 65 - - - -", "- - - - - - - -",
]


def time_axis(duration):
    return np.arange(round(duration * RATE)) / RATE


def add(t, wave, pan=0):
    # 루프 경계를 넘는 음의 꼬리도 앞부분에 합친다.
    start = round(t * RATE) % len(mix)
    stereo = wave[:, None] * np.sqrt([1 - pan, 1 + pan])
    count = min(len(wave), len(mix) - start)
    mix[start:start + count] += stereo[:count]
    mix[:len(wave) - count] += stereo[count:]


def tone(start, note, hold, level, voice):
    bass = voice == "bass"
    lead = voice == "lead"
    tail = 0.14 if bass else 0.34
    t = time_axis(hold + tail * 6)
    frequency = 440 * 2 ** ((note - 69 + rng.normal(0, 0.028)) / 12)
    phase = 2 * np.pi * frequency * t
    if bass:
        # 손가락으로 뜯을 때의 짧은 피치 변화와 나무통의 울림
        phase += 0.34 * (1 - np.exp(-50 * t))
        wave = sum(a * np.sin(phase * k) * np.exp(-k * t * 0.9) for k, a in enumerate([0, 1, 0.54, 0.24, 0.11, 0.07]))
        pan = 0
    elif lead:
        # 부드러운 말렛 소리와 얕은 비브라토
        phase += 0.11 * np.sin(29 * t) * (1 - np.exp(-4 * t))
        wave = np.sin(phase) + 0.16 * np.sin(2 * phase) * np.exp(-2 * t) + 0.09 * np.sin(4.02 * phase) * np.exp(-8 * t)
        wave *= np.exp(-1.4 * t) * (1 + 0.07 * np.sin(t * 31))
        pan = 0.14
    else:
        tine = 0.72 * np.exp(-4 * t) + 0.12 * np.exp(-t)
        wave = np.sin(phase + tine * np.sin(phase * 2.004))
        wave += 0.36 * np.sin(phase * 0.998) + 0.27 * np.sin(2.001 * phase) * np.exp(-1.9 * t)
        wave *= np.exp(-1.15 * t) * (1 + 0.055 * np.cos(22 * (start + t)))
        pan = -0.24 + (note - 60) / 80
    envelope = (1 - np.exp(-155 * t)) * np.exp(-np.maximum(0, t - hold) / tail)
    add(start, level * rng.uniform(0.88, 1.05) * wave * envelope, pan)


def brush(start, duration, band, level, pan):
    t = time_axis(duration)
    noise = sosfilt(butter(2, band, fs=RATE, btype="bandpass", output="sos"), rng.normal(size=len(t)))
    sweep = np.sin(np.pi * t / duration) if duration > 0.45 else (1 - np.exp(-220 * t)) * np.exp(-6 * t / duration)
    add(start, noise * sweep * level, pan)


def swing(i):
    return (i // 2 + (0.612 if i % 2 else 0)) * BEAT + rng.normal(0, 0.009)


for bar, (name, line) in enumerate(zip(chart, theme, strict=True)):
    down = bar * BAR
    root, *voicing = chords[name]
    next_root = chords[chart[(bar + 1) % len(chart)]][0]
    walking = 16 <= bar < 24
    approach = next_root + (1 if root >= next_root else -1)
    bass_line = [root, root + 4 if name in ("D7", "C7", "Eb7") else root + 5, root + 7, approach]
    for i, pitch in enumerate(bass_line):
        if (i == 1 and not walking) or (i == 3 and bar % 2 == 0):
            continue
        tone(down + swing(i * 2), pitch, (1.26 if not i and not walking else 0.53), 0.39 if i == 0 else 0.29, "bass")

    rhythm = [[(0, 2.0), (5, 0.64)], [(1, 1.1), (4, 1.4)], [(0, 1.3), (3, 1.8)], [(0, 2.5), (7, 0.45)]][bar % 4]
    for slot, duration in rhythm:
        if bar == 31 and slot == 7:
            continue
        onset = down + swing(slot) + 0.012
        for i, pitch in enumerate(voicing):
            tone(onset + i * 0.012, pitch, duration * BEAT, 0.112 if slot <= 1 else 0.085, "keys")

    melody = [(i, int(n)) for i, n in enumerate(line.split()) if n != "-"]
    for j, (slot, pitch) in enumerate(melody):
        gap = melody[j + 1][0] - slot if j + 1 < len(melody) else 9 - slot
        tone(down + swing(slot) + 0.036, pitch, min(1.5, gap * 0.34), 0.174 if slot % 2 == 0 else 0.14, "lead")

    for i in range(4):
        beat = down + swing(2 * i)
        brush(beat - 0.29, 0.66, (900, 4500), 0.010, -0.21)
        brush(beat, 0.36, (4700, 10600), 0.024, 0.36)
        if i % 2:
            brush(beat + 0.022, 0.31, (320, 4800), 0.053, -0.26)
            brush(down + swing(2 * i + 1), 0.18, (4900, 10400), 0.016, 0.34)
        else:
            t = time_axis(0.38)
            kick = np.sin(2 * np.pi * (52 * t + 1.45 * (1 - np.exp(-32 * t))))
            add(beat, 0.145 * kick * np.exp(-16 * t) * (1 - np.exp(-400 * t)))

# 짧은 스테레오 룸 리버브도 같은 길이의 루프로 접는다.
dry = mix.mean(axis=1)
for channel in range(2):
    t = time_axis(1.8)
    impulse = rng.normal(size=len(t)) * np.exp(-4 * t) * (t > 0.026)
    wet = fftconvolve(dry, impulse / np.linalg.norm(impulse))
    wet[:len(wet) - len(mix)] += wet[len(mix):]
    mix[:, channel] += 0.19 * wet[:len(mix)]

mix = np.tanh(mix * 0.87)
write(Path(sys.argv[1]), RATE, np.int16(18000 * mix / np.max(np.abs(mix))))
