# python3 vo.py [line ...]: the sergeant's lines (lines.json) spoken by Kokoro (free, Apache 2.0: github.com/thewh1teagle/kokoro-onnx; KOKORO is the folder with
# kokoro.onnx and voices.bin) in .film/vo; voice.sh then makes him bigger and puts him in a room.
import os, sys, json, numpy as np, soundfile as sf
from kokoro_onnx import Kokoro
HERE = os.path.dirname(os.path.abspath(__file__)) + "/"
os.makedirs(HERE + ".film/vo", exist_ok=True)
k = Kokoro(os.environ["KOKORO"] + "/kokoro.onnx", os.environ["KOKORO"] + "/voices.bin")
g, l = k.get_voice_style("bm_george"), k.get_voice_style("bm_lewis")
V = (0.62 * g + 0.38 * l).astype(np.float32)
LINES = json.load(open(HERE + "lines.json"))
out = {}
for key, parts in LINES.items():
    if len(sys.argv) > 1 and key not in sys.argv[1:]: continue
    seg = []
    for p in parts:
        if isinstance(p, (int, float)): seg.append(np.zeros(int(24000 * p), dtype=np.float32)); continue
        s, r = k.create(p["t"], voice=V, speed=p.get("s", 0.9), lang="en-gb")
        # trim the silence at both ends
        e = np.where(np.abs(s) > 0.012)[0]; s = s[max(0, e[0] - 480): min(len(s), e[-1] + 1900)]
        if p.get("tail"):
            s = s[: len(s) - int(24000 * p["tail"])].copy(); n = 1400; s[-n:] *= np.linspace(1, 0, n) ** 1.5
        seg.append(s)
    a = np.concatenate(seg)
    sf.write(f"{HERE}.film/vo/{key}.wav", a, 24000)
    out[key] = round(len(a) / 24000, 2)
    # median pitch, by autocorrelation
    f0 = []
    for i in range(0, len(a) - 1200, 600):
        w = a[i:i + 1200]
        if np.sqrt((w * w).mean()) < 0.05: continue
        c = np.correlate(w, w, "full")[1199:]; lo, hi = 24000 // 260, 24000 // 60
        j = lo + int(np.argmax(c[lo:hi]))
        if c[j] > 0.35 * c[0]: f0.append(24000 / j)
    print(key, out[key], "s, pitch", round(float(np.median(f0))) if f0 else "-", flush=True)
print("all", round(sum(out.values()), 1))
