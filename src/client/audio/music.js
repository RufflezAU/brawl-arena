// Procedural arena music.
//
// A step sequencer schedules one 16th note at a time a short way ahead of the
// audio clock, so the music follows the audio clock and not the frame clock.
// Each track is a chord progression plus three pattern strings; the instruments
// are the same synthesised voices used by the cue set, mixed low.
//
// The mix is deliberately out of the way of the effects: no busy top end, a
// lowpass on the music bus, and the whole bus ducks under impacts (index.js).

import { osc, noise, filt } from './synth.js';

const SCALES = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
};

const LOOKAHEAD = 0.14;
const TICK_MS = 25;

/**
 * Patterns are 16 steps per bar. `.` is a rest.
 *   bass  digit = scale degree above the bar's chord root
 *   arp   digit = index into the chord tones (root, third, fifth, octave)
 *   drums `x` = hit, `o` = soft hit
 */
export const TRACKS = {
  menu: {
    bpm: 96, root: 55, scale: 'major', prog: [0, 5, 3, 4], swing: 0.04,
    bass: '0.......0.....0.', arp: '0.2.1.3.2.1.0...',
    pad: { type: 'triangle', gain: 0.05, cutoff: 1400 },
    kick: 'x.........x.....', snare: '..............x.', hat: 'x...x...x...x...',
  },
  results: {
    bpm: 88, root: 55, scale: 'major', prog: [0, 3, 5, 4], swing: 0.04,
    bass: '0.......0.......', arp: '0.1.2.1.0.......',
    pad: { type: 'triangle', gain: 0.06, cutoff: 1600 },
    kick: 'x...............', snare: '................', hat: '....x.......x...',
  },
  plains: {
    bpm: 132, root: 60, scale: 'major', prog: [0, 4, 5, 3], swing: 0.02,
    bass: '0..0..0.0..0.0..', arp: '0.1.2.1.0.1.2.3.',
    pad: { type: 'sawtooth', gain: 0.035, cutoff: 1500 },
    kick: 'x.....x.x.....x.', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.',
  },
  towers: {
    bpm: 104, root: 57, scale: 'minor', prog: [0, 5, 2, 6], swing: 0.03,
    bass: '0.......0.......', arp: '0...2...1...3...',
    pad: { type: 'triangle', gain: 0.055, cutoff: 1300 },
    kick: 'x.........x.....', snare: '....x.......x...', hat: '..x...x...x...x.',
  },
  isles: {
    bpm: 92, root: 62, scale: 'dorian', prog: [0, 3, 0, 4], swing: 0.05,
    bass: '0.....0...0.....', arp: '0.2.3.2.0.2.3.1.',
    pad: { type: 'sine', gain: 0.06, cutoff: 2000 },
    kick: 'x...............', snare: '............x...', hat: '..x...x...x...x.',
  },
  citadel: {
    bpm: 116, root: 52, scale: 'phrygian', prog: [0, 1, 6, 0], swing: 0.03,
    bass: '0.0.0...0.0.0...', arp: '0.1.2.0.1.2.3.2.',
    pad: { type: 'sawtooth', gain: 0.035, cutoff: 1300 },
    kick: 'x.....x...x.....', snare: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx',
  },
  neon: {
    bpm: 128, root: 54, scale: 'minor', prog: [0, 5, 2, 6], swing: 0,
    bass: '0.0.0.0.0.0.0.0.', arp: '0.2.1.2.0.2.1.3.',
    pad: { type: 'sawtooth', gain: 0.03, cutoff: 1800 },
    kick: 'x...x...x...x...', snare: '....x.......x...', hat: '..x...x...x...x.',
  },
  crystal: {
    bpm: 100, root: 59, scale: 'lydian', prog: [0, 1, 4, 0], swing: 0.04,
    bass: '0.........0.....', arp: '0.3.2.3.0.3.2.1.',
    pad: { type: 'sine', gain: 0.06, cutoff: 2400 },
    kick: 'x...............', snare: '................', hat: '....x.......x...',
  },
  forge: {
    bpm: 124, root: 49, scale: 'phrygian', prog: [0, 0, 1, 0], swing: 0,
    bass: '0.00.0.00.00.0.', arp: '0...1...2...1...',
    pad: { type: 'sawtooth', gain: 0.035, cutoff: 1100 },
    kick: 'x..x..x.x..x..x.', snare: '....x.......x..x', hat: 'x.x.x.x.x.x.x.x.',
  },
};

export function trackIds() {
  return Object.keys(TRACKS);
}

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function degreeToMidi(root, scale, deg) {
  const n = scale.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return root + 12 * oct + scale[idx];
}

/** Audio-clock sequencer. Call start(trackId) / stop(); safe to call repeatedly. */
export function createMusic(ctx, out) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(out);
  const tone = filt(ctx, bus, 'lowpass', 5200, 0.6);

  let track = null;
  let trackId = null;
  let step = 0;
  let nextTime = 0;
  let timer = null;
  let fadeUntil = 0;

  function stepSeconds(i) {
    const base = 60 / track.bpm / 4;
    return base * (i % 2 === 1 ? 1 + (track.swing || 0) : 1);
  }

  function pad(t, deg, dur) {
    const scale = SCALES[track.scale];
    const p = track.pad;
    const lp = filt(ctx, tone, 'lowpass', p.cutoff, 0.7);
    for (const off of [0, 2, 4]) {
      const hz = midiToHz(degreeToMidi(track.root, scale, deg + off));
      osc(ctx, lp, t, { type: p.type, f: hz, dur, gain: p.gain, attack: dur * 0.25, hold: dur * 0.4, detune: -6 });
      osc(ctx, lp, t, { type: p.type, f: hz, dur, gain: p.gain, attack: dur * 0.25, hold: dur * 0.4, detune: 7 });
    }
  }

  function bass(t, deg, dur) {
    const hz = midiToHz(degreeToMidi(track.root - 12, SCALES[track.scale], deg));
    const lp = filt(ctx, tone, 'lowpass', 620, 1.1);
    osc(ctx, lp, t, { type: 'sawtooth', f: hz, dur, gain: 0.15, attack: 0.006, hold: dur * 0.35 });
    osc(ctx, lp, t, { type: 'sine', f: hz, dur, gain: 0.12, attack: 0.006, hold: dur * 0.35 });
  }

  function arp(t, deg, idx, dur) {
    const scale = SCALES[track.scale];
    const tones = [0, 2, 4, 7];
    const hz = midiToHz(degreeToMidi(track.root + 12, scale, deg + tones[idx % 4]));
    osc(ctx, tone, t, { type: 'triangle', f: hz, dur, gain: 0.085, attack: 0.004 });
    osc(ctx, tone, t, { type: 'sine', f: hz * 2, dur: dur * 0.6, gain: 0.03, attack: 0.004 });
  }

  function kick(t) {
    osc(ctx, tone, t, { type: 'sine', f: 124, f1: 44, dur: 0.2, gain: 0.42, attack: 0.003 });
  }

  function snare(t) {
    noise(ctx, tone, t, { dur: 0.13, gain: 0.13, attack: 0.001, filter: { type: 'bandpass', f: 1700, Q: 0.9 } });
    osc(ctx, tone, t, { type: 'triangle', f: 210, f1: 150, dur: 0.08, gain: 0.07, attack: 0.001 });
  }

  function hat(t, soft) {
    noise(ctx, tone, t, {
      dur: soft ? 0.03 : 0.05, gain: soft ? 0.03 : 0.055, attack: 0.001,
      filter: { type: 'highpass', f: 6800, Q: 0.7 },
    });
  }

  function playStep(s, t) {
    const bar = Math.floor(s / 16) % track.prog.length;
    const i = s % 16;
    const deg = track.prog[bar];
    const stepDur = stepSeconds(i);
    if (i === 0) pad(t, deg, stepDur * 16);
    const b = track.bass[i];
    if (b && b !== '.') bass(t, deg + Number(b), stepDur * 2.2);
    const a = track.arp[i];
    if (a && a !== '.') arp(t, deg, Number(a), stepDur * 1.8);
    if (track.kick[i] === 'x') kick(t);
    if (track.snare[i] === 'x') snare(t);
    if (track.hat[i] === 'x') hat(t, false);
    else if (track.hat[i] === 'o') hat(t, true);
    // Phrase fill: the last bar of the progression gets a little lift.
    if (bar === track.prog.length - 1 && i >= 12 && track.snare[i] !== 'x') hat(t, false);
  }

  function pump() {
    if (!track) return;
    const now = ctx.currentTime;
    if (nextTime < now - 0.25) nextTime = now + 0.05; // timers were throttled; resync
    while (nextTime < now + LOOKAHEAD) {
      if (nextTime >= fadeUntil) playStep(step, nextTime);
      nextTime += stepSeconds(step);
      step++;
    }
  }

  function start(id) {
    const next = TRACKS[id] ? id : 'menu';
    if (next === trackId && timer) return;
    stop();
    trackId = next;
    track = TRACKS[next];
    step = 0;
    const now = ctx.currentTime;
    nextTime = now + 0.06;
    fadeUntil = now + 0.06;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(0.0001, now);
    bus.gain.linearRampToValueAtTime(1, now + 0.6);
    timer = setInterval(pump, TICK_MS);
    pump();
  }

  function stop() {
    clearInterval(timer);
    timer = null;
    track = null;
    trackId = null;
    const now = ctx.currentTime;
    bus.gain.cancelScheduledValues(now);
    bus.gain.setValueAtTime(Math.max(0.0001, bus.gain.value), now);
    bus.gain.linearRampToValueAtTime(0.0001, now + 0.25);
  }

  return {
    start,
    stop,
    get trackId() {
      return trackId;
    },
    get playing() {
      return !!timer;
    },
  };
}
