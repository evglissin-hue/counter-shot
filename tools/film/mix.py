# python3 mix.py: the voice, the music and the sounds put together (48 kHz, stereo), and measured. Then: mux.sh lays it under the picture.
# The voice is on top: the music and the sounds step back while the sergeant speaks. Nothing here changes the picture.
import json, os, subprocess, sys
import numpy as np
import scipy.signal as ss
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__)) + "/"
D = HERE + ".film/"
SR = 48000
T = json.load(open(D + "starts.json"))
END = T["all"]
N = int(round(END * SR))
MUSIC = HERE + "../../apps/game/src/assets/music/"
SAY = {"1": 0.9, "2": 0.15, "3": 0.1, "4": 0.15, "5": 0.3, "6": 0.15, "7": 0.2, "8": 0.2, "9": 0.15, "10": 3.6}


def load(p):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "f32le", "-ac", "2", "-ar", str(SR), "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).reshape(-1, 2).astype(np.float64)


def db(x):
    return 10 ** (x / 20)


# --- loudness (ITU-R BS.1770): K weighting, 400 ms blocks a tenth of a second apart ---
def kweight(x):
    b1, a1 = [1.53512485958697, -2.69169618940638, 1.19839281085285], [1.0, -1.69065929318241, 0.73248077421585]
    b2, a2 = [1.0, -2.0, 1.0], [1.0, -1.99004745483398, 0.99007225036621]
    return ss.lfilter(b2, a2, ss.lfilter(b1, a1, x, axis=0), axis=0)


def blocks(x, win=0.4, hop=0.1):
    p = (kweight(x) ** 2).sum(1)
    c = np.concatenate([[0], np.cumsum(p)])
    w, h = int(win * SR), int(hop * SR)
    i = np.arange(0, len(p) - w, h)
    return -0.691 + 10 * np.log10(np.maximum(1e-12, (c[i + w] - c[i]) / w)), i / SR


def lufs(x):
    m, _ = blocks(x)
    g = m[m > -70]
    if not len(g):
        return -99.0
    rel = -0.691 + 10 * np.log10(np.mean(10 ** ((g + 0.691) / 10))) - 10
    g = g[g > rel]
    return -0.691 + 10 * np.log10(np.mean(10 ** ((g + 0.691) / 10)))


def true_peak(x):
    return 20 * np.log10(max(1e-9, max(np.abs(ss.resample_poly(x[:, c], 4, 1)).max() for c in (0, 1))))


def smooth(env, up, down):
    """An envelope (0..1) that rises in `up` seconds and falls in `down`, linear in decibels afterwards."""
    out = np.empty_like(env)
    a, r, v = 1 / (up * 1000), 1 / (down * 1000), 0.0
    for i, e in enumerate(env):
        v = min(e, v + a) if e > v else max(e, v - r)
        out[i] = v
    return out * out * (3 - 2 * out)


# --- the voice ---
voice = np.zeros((N + SR * 3, 2))
lines = []
talk = np.zeros(int(END * 1000) + 3000)
for n, off in SAY.items():
    v = load(f"{D}vo/fx/{int(n):02d}.wav")
    at = T[n] + off
    i = int(at * SR)
    voice[i : i + len(v)] += v
    lines.append((n, at, at + len(v) / SR))
    talk[int(max(0, at - 0.12) * 1000) : int((at + len(v) / SR) * 1000)] = 1
voice = voice[:N]
voice *= db(-15.5 - lufs(voice))
talk = smooth(talk, 0.16, 0.5)
duck_at = np.interp(np.arange(N) / SR, np.arange(len(talk)) / 1000, talk)[:, None]

# --- the music: the title's piece to the last scene but one, then the victory's, which rings out over the name ---
title, victory = load(MUSIC + "title.mp3"), load(MUSIC + "victory.mp3")
music = np.zeros((N + SR * 20, 2))
cross = float(sys.argv[1]) if len(sys.argv) > 1 else END - len(victory) / SR + 0.05
k = int(cross * SR)
fade = int(1.3 * SR)
bed = title[: k + fade].copy()
bed[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade))[:, None] ** 1.0
music[: len(bed)] += bed
vic = victory.copy()
vic[: int(0.25 * SR)] *= np.linspace(0, 1, int(0.25 * SR))[:, None]
music[k : k + len(vic)] += vic * db(lufs(title[int(30 * SR) : k]) - lufs(victory) + 1.5)
music = music[:N]
# (The piece begins softly and grows: a little more of it at the start, so that the first minute is not a whisper.)
ride = np.interp(np.arange(N) / SR, [0, 7.5, 12, 38, 46, END], [3.5, 3.5, 1.0, 1.0, -0.5, -0.5])[:, None]
music *= 10 ** (ride / 20)
music *= db(-19.0 - lufs(music))
music *= 10 ** ((-7.0 * duck_at) / 20)

# --- the sounds ---
fx = load(D + "snd/fx.wav")
fx = np.concatenate([fx, np.zeros((max(0, N - len(fx)), 2))])[:N]
m, _ = blocks(fx)
loud = np.sort(m)[-int(max(1, len(m) * 0.04)) :].mean()
fx *= db(-14.0 - loud)
fx *= 10 ** ((-6.0 * duck_at) / 20)

mix = voice + music + fx
tail = int(0.8 * SR)
mix[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail))[:, None]


def limit(x, ceil=db(-1.8), ahead=0.004, release=0.12):
    """A look-ahead limiter on the four-times peaks."""
    up = np.maximum.reduce([np.abs(ss.resample_poly(x[:, c], 4, 1)).reshape(-1, 4).max(1) for c in (0, 1)])
    need = np.minimum(1.0, ceil / np.maximum(up, 1e-9))
    w = int(ahead * SR)
    from scipy.ndimage import minimum_filter1d, uniform_filter1d

    g = minimum_filter1d(need, 2 * w + 1)
    # (the release: a slow way back up, a millisecond at a time.)
    step = SR // 1000
    c = g[: len(g) // step * step].reshape(-1, step).min(1)
    r = np.empty_like(c)
    v = 1.0
    for i, e in enumerate(c):
        v = e if e < v else min(e, v + (1 - v) * (1 / (release * 1000)) + 1e-5)
        r[i] = v
    slow = np.interp(np.arange(len(g)), (np.arange(len(r)) + 0.5) * step, r)
    return x * uniform_filter1d(np.minimum(g, slow), 2 * w + 1)[:, None]


for _ in range(3):
    mix = limit(mix * db(-15.0 - lufs(mix)))
print("whole: %.1f LUFS, true peak %.1f dB; voice %.1f, music %.1f, sounds %.1f LUFS" % (lufs(mix), true_peak(mix), lufs(voice), lufs(music), lufs(fx)))

# How far the voice stands out of the rest where speech is understood (300 to 4000 Hz), line by line.
sos = ss.butter(4, [300, 4000], "bandpass", fs=SR, output="sos")
vb, rb = ss.sosfilt(sos, voice.mean(1)), ss.sosfilt(sos, (music + fx).mean(1))
for n, a, b in lines:
    i, j = int(a * SR), min(N, int(b * SR))
    q = lambda x: 10 * np.log10(np.mean(x[i:j] ** 2) + 1e-12)
    # the worst half second of it
    h = SR // 2
    worst = min((10 * np.log10((np.mean(vb[s : s + h] ** 2) + 1e-12) / (np.mean(rb[s : s + h] ** 2) + 1e-12)) for s in range(i, max(i + 1, j - h), h // 2)), default=0)
    print("  line %s  %.2f to %.2f s: %.1f dB over the rest (worst half second %.1f)" % (n, a, b, q(vb) - q(rb), worst))
sf.write(D + "snd/mix.wav", mix.astype(np.float32), SR, subtype="PCM_24")
for name, x in (("voice", voice), ("music", music), ("sounds", fx)):
    sf.write(D + f"snd/part-{name}.wav", x.astype(np.float32), SR, subtype="PCM_16")
# A line a second: how loud each part is.
def curve(x):
    m, t = blocks(x, 1.0, 1.0)
    return " ".join("%3.0f" % v for v in m)
print("voice ", curve(voice)); print("music ", curve(music)); print("sounds", curve(fx)); print("whole ", curve(mix))
