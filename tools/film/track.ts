// The trailer's sounds, made by the game's own sound engine into one file: a list of cues, each at its time.
import { Sound } from "../../apps/game/src/sound";
const RATE = 48000;
type Cue = [t: number, call: string, ...args: unknown[]];
const b64 = (u8: Uint8Array) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
/** `states`: [from, { awake, rubble: [x, y, z], fire: [level, x, y, z], stream, battle, slow, wind }]. The ear stands at 0, 12, -40 and looks along z. */
(window as any).renderTrack = async (seconds: number, cues: Cue[], states: Array<[number, any]>, volume = 0.8) => {
  const ctx = new OfflineAudioContext(2, Math.ceil(RATE * seconds), RATE), s = new Sound() as any;
  s.setMuted(false); s.setVolume(volume); s.unlock(ctx);
  const ear = { x: 0, y: 12, z: -40, rx: -1, ry: 0, rz: 0, fx: 0, fy: 0, fz: 1 };
  let st: any = { wind: 1, awake: 0, slow: 1 }, i = 0, j = 0;
  const run = (t: number) => {
    while (j < states.length && states[j][0] <= t + 1e-6) { st = { ...st, ...states[j++][1] }; if (st.rubble) s.setRubble?.(...st.rubble), (s.rubble = { x: st.rubble[0], y: st.rubble[1], z: st.rubble[2] }); if (st.fire) s.setFire(...st.fire); if (st.beds) s.setBeds(...st.beds); if (st.wheels) s.setWheels(...st.wheels); if (st.tramp) s.setTramp(...st.tramp); }
    while (i < cues.length && cues[i][0] <= t + 1e-6) { const [, call, ...a] = cues[i++]; if (typeof s[call] !== "function") throw new Error(`no sound called ${call}`); s[call](...a); }
    s.update(ear, 0.05, st);
  };
  cues.sort((a, b) => a[0] - b[0]);
  s.update(ear, 0, st); run(0);
  let t = 0.05;
  const tick = () => void ctx.suspend(t).then(() => { run(t); t = Math.round((t + 0.05) * 1000) / 1000; if (t < seconds - 0.06) tick(); void ctx.resume(); });
  tick();
  const buf = await ctx.startRendering(), n = buf.length, out = new Int16Array(n * 2), L = buf.getChannelData(0), R = buf.getChannelData(1);
  let peak = 0;
  for (let k = 0; k < n; k++) { peak = Math.max(peak, Math.abs(L[k]), Math.abs(R[k])); out[k * 2] = Math.max(-1, Math.min(1, L[k])) * 32767; out[k * 2 + 1] = Math.max(-1, Math.min(1, R[k])) * 32767; }
  return { peak, pcm: b64(new Uint8Array(out.buffer)) };
};
(window as any).ready = true;
