// Sound effects synthesised with WebAudio: no audio files, nothing to license, tiny bundle.
import { useSession } from './store';

let ctx: AudioContext | null = null;
function ac(): AudioContext | null {
  if (useSession.getState().muted) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur = 0.08, type: OscillatorType = 'sine', gain = 0.08, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur = 0.3, gain = 0.2, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const buf = a.createBuffer(1, Math.floor(a.sampleRate * dur), a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
  const src = a.createBufferSource();
  const g = a.createGain();
  const f = a.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.value = 1200;
  src.buffer = buf;
  g.gain.value = gain;
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

export const sfx = {
  key: () => tone(520, 0.04, 'triangle', 0.04),
  del: () => tone(300, 0.05, 'triangle', 0.04),
  click: () => tone(660, 0.05, 'triangle', 0.05),
  error: () => {
    tone(180, 0.12, 'square', 0.04);
    tone(140, 0.16, 'square', 0.04, 0.08);
  },
  tile: (state: 'correct' | 'present' | 'absent', i: number) =>
    tone(state === 'correct' ? 660 + i * 40 : state === 'present' ? 520 + i * 30 : 260, 0.09, 'sine', 0.06, 0),
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.07, i * 0.09)),
  lose: () => [392, 330, 262].forEach((f, i) => tone(f, 0.25, 'sawtooth', 0.03, i * 0.15)),
  join: () => tone(440, 0.12, 'sine', 0.05, 0, 880),
  tick: () => tone(1000, 0.02, 'square', 0.02),
  boom: () => {
    noise(0.6, 0.35);
    tone(120, 0.4, 'sine', 0.2, 0, 40);
  },
};
