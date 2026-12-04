// Building blocks for the synthesised cue set.
//
// Every helper schedules plain Web Audio nodes into `dest` starting at time `t`
// (seconds on the destination context's clock). The same code runs against a
// live AudioContext (fallback path) and against an OfflineAudioContext (the
// preload path), so a cue is written once and rendered either way.

const NOISE_SECONDS = 1.2;
const noiseBuffers = new WeakMap();
const noiseCursors = new WeakMap();

/** Deterministic white noise, one buffer per context, reused by every cue. */
export function noiseBuffer(c) {
  let buf = noiseBuffers.get(c);
  if (buf) return buf;
  const len = Math.floor(c.sampleRate * NOISE_SECONDS);
  buf = c.createBuffer(1, len, c.sampleRate);
  const d = buf.getChannelData(0);
  let s = 0x2f6e2b1;
  for (let i = 0; i < len; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    d[i] = s / 2147483648 - 1;
  }
  noiseBuffers.set(c, buf);
  noiseCursors.set(c, 0);
  return buf;
}

function noiseOffset(c, dur) {
  const buf = noiseBuffer(c);
  const span = Math.max(0.01, buf.duration - dur - 0.02);
  const cur = noiseCursors.get(c) || 0;
  const next = (cur + 0.137) % span;
  noiseCursors.set(c, next);
  return cur;
}

/** Attack/decay envelope on a gain param: `peak` reached after `attack`, gone by `dur`. */
function envelope(param, t, peak, attack, hold, dur) {
  const a = Math.max(0.0005, attack ?? 0.003);
  param.setValueAtTime(0.0001, t);
  param.linearRampToValueAtTime(peak, t + a);
  if (hold) param.setValueAtTime(peak, t + a + hold);
  param.exponentialRampToValueAtTime(0.0001, t + Math.max(dur, a + (hold || 0) + 0.004));
}

/**
 * Pitched partial.
 * o: { type, f, f1, dur, gain, attack, hold, detune, glide }
 * `f1` sweeps exponentially over `dur`; `glide` overrides the sweep time.
 */
export function osc(c, dest, t, o) {
  const n = c.createOscillator();
  const g = c.createGain();
  n.type = o.type || 'sine';
  const f0 = Math.max(20, o.f);
  const f1 = o.f1 ? Math.max(20, o.f1) : f0;
  n.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) n.frequency.exponentialRampToValueAtTime(f1, t + (o.glide || o.dur));
  if (o.detune) n.detune.setValueAtTime(o.detune, t);
  envelope(g.gain, t, o.gain ?? 0.3, o.attack, o.hold, o.dur);
  n.connect(g);
  g.connect(dest);
  n.start(t);
  n.stop(t + o.dur + 0.03);
  return g;
}

/**
 * Filtered noise burst.
 * o: { dur, gain, attack, hold, filter:{ type, f, f1, Q } }
 */
export function noise(c, dest, t, o) {
  const src = c.createBufferSource();
  src.buffer = noiseBuffer(c);
  src.loop = true;
  const g = c.createGain();
  let head = src;
  if (o.filter) {
    const f = c.createBiquadFilter();
    f.type = o.filter.type || 'lowpass';
    f.frequency.setValueAtTime(Math.max(30, o.filter.f), t);
    if (o.filter.f1) f.frequency.exponentialRampToValueAtTime(Math.max(30, o.filter.f1), t + o.dur);
    f.Q.value = o.filter.Q ?? 0.7;
    src.connect(f);
    head = f;
  }
  envelope(g.gain, t, o.gain ?? 0.3, o.attack, o.hold, o.dur);
  head.connect(g);
  g.connect(dest);
  src.start(t, noiseOffset(c, o.dur));
  src.stop(t + o.dur + 0.03);
  return g;
}

/** A biquad already wired into `dest`, for shaping a group of partials. */
export function filt(c, dest, type, f, Q, f1, t = 0, dur = 0) {
  const node = c.createBiquadFilter();
  node.type = type;
  node.frequency.setValueAtTime(Math.max(30, f), t);
  if (f1 && dur) node.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  node.Q.value = Q ?? 0.7;
  node.connect(dest);
  return node;
}

/** Soft saturation stage, for the crunchy part of an impact. */
export function drive(c, dest, amount) {
  const ws = c.createWaveShaper();
  const n = 512;
  const curve = new Float32Array(n);
  const k = Math.max(0.1, amount);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  ws.curve = curve;
  ws.connect(dest);
  return ws;
}

/** Fixed gain stage already wired into `dest`. */
export function level(c, dest, value) {
  const g = c.createGain();
  g.gain.value = value;
  g.connect(dest);
  return g;
}

/** Short sequence of pitched notes, one after another. */
export function notes(c, dest, t, list, o = {}) {
  const step = o.step ?? 0.06;
  for (let i = 0; i < list.length; i++) {
    const f = list[i];
    if (!f) continue;
    const last = i === list.length - 1;
    osc(c, dest, t + i * step, {
      type: o.type || 'triangle',
      f,
      f1: o.bend ? f * o.bend : 0,
      dur: o.dur ?? (last ? step * 2.4 : step * 1.6),
      gain: o.gain ?? 0.2,
      attack: o.attack ?? 0.002,
      hold: o.hold,
    });
  }
}

/** Scale a rendered buffer so its loudest sample sits at `peak`. */
export function normalize(buf, peak) {
  const d = buf.getChannelData(0);
  let max = 0;
  for (let i = 0; i < d.length; i++) {
    const a = Math.abs(d[i]);
    if (a > max) max = a;
  }
  if (max > 1e-5) {
    const k = peak / max;
    for (let i = 0; i < d.length; i++) d[i] *= k;
  }
  return buf;
}
