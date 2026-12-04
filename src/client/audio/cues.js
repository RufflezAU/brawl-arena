// The cue set. Each cue is original synthesis, no samples.
//
// A cue is { dur, gain, priority, minGap, variants, live, render(c, dest, t, v) }.
//   dur       length in seconds the render is allowed to occupy
//   gain      playback level after the buffer is peak-normalised
//   priority  3 = never dropped, 2 = dropped last, 1 = dropped first under load
//   minGap    seconds before the same cue may retrigger (de-phases pile-ups)
//   variants  pre-rendered parameter sets; `k` is the intensity each one covers
//   live      needs a runtime duration, so it is built with nodes at play time
//
// `render` writes into `dest` (a destination node or a bus). Everything is mono;
// direction and distance are applied at play time by index.js.

import { osc, noise, filt, drive, level, notes } from './synth.js';

const CHUNK = { type: 'bandpass', Q: 1.1 };

export const CUES = {
  /* ---------------------------------------------------------------- impacts */

  // Light hit: a 1 ms click plus a bright blip, so the transient is the cue.
  hit_light: {
    dur: 0.2,
    gain: 0.72,
    priority: 2,
    minGap: 0.028,
    variants: [{ key: '0', k: 0.35 }, { key: '1', k: 0.65 }, { key: '2', k: 1 }],
    render(c, d, t, v) {
      const k = v.k;
      noise(c, d, t, {
        dur: 0.028 + 0.02 * k, gain: 0.5 + 0.3 * k, attack: 0.0005,
        filter: { type: 'highpass', f: 2400, f1: 900, Q: 0.8 },
      });
      osc(c, d, t, { type: 'square', f: 1450 + 500 * k, f1: 520, dur: 0.045 + 0.03 * k, gain: 0.2, attack: 0.001 });
      osc(c, d, t, { type: 'triangle', f: 430, f1: 180, dur: 0.08 + 0.05 * k, gain: 0.2 + 0.2 * k, attack: 0.002 });
    },
  },

  // Heavy hit: sub drop, saturated body, a crack on the front, and a slow tail.
  hit_heavy: {
    dur: 0.62,
    gain: 1.0,
    priority: 3,
    minGap: 0.04,
    variants: [{ key: '0', k: 0.4 }, { key: '1', k: 0.7 }, { key: '2', k: 1 }],
    render(c, d, t, v) {
      const k = v.k;
      const body = drive(c, level(c, d, 0.85), 2.2 + k);
      osc(c, body, t, { type: 'sine', f: 150 + 30 * k, f1: 42, dur: 0.34 + 0.1 * k, gain: 0.7, attack: 0.004 });
      osc(c, body, t, { type: 'square', f: 230, f1: 68, dur: 0.2 + 0.06 * k, gain: 0.24, attack: 0.002 });
      noise(c, d, t, {
        dur: 0.2 + 0.08 * k, gain: 0.55, attack: 0.001,
        filter: { type: 'lowpass', f: 3400, f1: 280, Q: 0.7 },
      });
      noise(c, d, t, { dur: 0.035, gain: 0.5, attack: 0.0005, filter: { type: 'highpass', f: 3200, Q: 0.7 } });
      osc(c, d, t + 0.02, { type: 'sine', f: 72, f1: 36, dur: 0.46 + 0.1 * k, gain: 0.32, attack: 0.02 });
    },
  },

  // Hit confirm: the layer that says "that one was yours". Bright, short, sits
  // above the impact body so it survives being played on top of it.
  hit_confirm: {
    dur: 0.26,
    gain: 0.5,
    priority: 2,
    minGap: 0.05,
    render(c, d, t) {
      osc(c, d, t, { type: 'triangle', f: 1318.5, dur: 0.09, gain: 0.22, attack: 0.001 });
      osc(c, d, t + 0.045, { type: 'triangle', f: 1975.5, dur: 0.16, gain: 0.2, attack: 0.001 });
      osc(c, d, t, { type: 'sine', f: 2637, dur: 0.05, gain: 0.08, attack: 0.001 });
    },
  },

  /* --------------------------------------------------------------- knockouts */

  // Health KO: a grounded collapse. Falling four-note figure over a thud.
  ko_health: {
    dur: 0.72,
    gain: 0.95,
    priority: 3,
    minGap: 0.08,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 112, f1: 44, dur: 0.5, gain: 0.6, attack: 0.004 });
      noise(c, d, t, { dur: 0.18, gain: 0.3, attack: 0.001, filter: { type: 'bandpass', f: 1300, f1: 380, Q: 1.2 } });
      notes(c, d, t + 0.02, [659.25, 523.25, 440, 349.23], { step: 0.075, type: 'triangle', gain: 0.24, bend: 0.97 });
      osc(c, d, t + 0.3, { type: 'sine', f: 58, f1: 40, dur: 0.38, gain: 0.3, attack: 0.03 });
    },
  },

  // Ring-out: an airy blast that leaves the stage. The buffer is deliberately
  // direction-free — pan, pan sweep, pitch and level are applied at play time
  // from the crossing point (see `spatial` in index.js). Two variants differ
  // only in whether the marker chirp falls (side and bottom exits) or rises
  // (top exits), so pitch direction is audible even on a mono speaker.
  ko_ringout: {
    dur: 0.95,
    gain: 1.0,
    priority: 3,
    minGap: 0.06,
    variants: [{ key: 'down', rise: false }, { key: 'up', rise: true }],
    render(c, d, t, v) {
      osc(c, d, t, { type: 'sine', f: 122, f1: 36, dur: 0.72, gain: 0.55, attack: 0.012 });
      noise(c, d, t, { dur: 0.6, gain: 0.4, attack: 0.012, filter: { type: 'bandpass', f: 520, f1: 2600, Q: 0.9 } });
      noise(c, d, t, { dur: 0.1, gain: 0.42, attack: 0.001, filter: { type: 'highpass', f: 1900, Q: 0.7 } });
      const lp = filt(c, d, 'lowpass', 2800, 0.8);
      const a = v.rise ? 520 : 880;
      const b = v.rise ? 1320 : 440;
      osc(c, lp, t + 0.04, { type: 'sawtooth', f: a, f1: b, dur: 0.34, gain: 0.15, attack: 0.004 });
      osc(c, d, t + 0.04, { type: 'sine', f: a / 2, f1: b / 2, dur: 0.4, gain: 0.2, attack: 0.006 });
    },
  },

  // Stock lost: the short local stinger layered on a KO when it was your stock.
  stock_lost: {
    dur: 0.42,
    gain: 0.7,
    priority: 3,
    minGap: 0.15,
    render(c, d, t) {
      osc(c, d, t, { type: 'triangle', f: 523.25, f1: 261.6, dur: 0.24, gain: 0.28, attack: 0.003 });
      osc(c, d, t + 0.02, { type: 'sine', f: 131, f1: 65, dur: 0.34, gain: 0.34, attack: 0.006 });
      noise(c, d, t, { dur: 0.1, gain: 0.12, attack: 0.002, filter: { type: 'lowpass', f: 900, Q: 0.7 } });
    },
  },

  // Eliminated: darker and longer than a KO — a fighter is out for the match.
  eliminated: {
    dur: 1.05,
    gain: 0.9,
    priority: 3,
    minGap: 0.2,
    render(c, d, t) {
      const lp = filt(c, d, 'lowpass', 1300, 0.9);
      osc(c, lp, t, { type: 'sawtooth', f: 311, f1: 70, dur: 0.7, gain: 0.2, attack: 0.005 });
      osc(c, d, t, { type: 'sine', f: 82, f1: 38, dur: 0.85, gain: 0.42, attack: 0.008 });
      noise(c, d, t, { dur: 0.5, gain: 0.2, attack: 0.004, filter: { type: 'lowpass', f: 620, Q: 0.7 } });
      notes(c, d, t + 0.12, [392, 311.1, 233.1], { step: 0.14, type: 'sine', gain: 0.16 });
    },
  },

  respawn: {
    dur: 0.42,
    gain: 0.5,
    priority: 1,
    minGap: 0.1,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 659.25, f1: 987.8, dur: 0.3, gain: 0.2, attack: 0.01 });
      osc(c, d, t + 0.06, { type: 'sine', f: 987.8, f1: 1480, dur: 0.3, gain: 0.13, attack: 0.01 });
      noise(c, d, t, { dur: 0.2, gain: 0.05, attack: 0.02, filter: { type: 'highpass', f: 6000, Q: 0.7 } });
    },
  },

  /* ------------------------------------------------------------------- items */

  // Pickup: a pop plus a rising three-note sparkle — "you now hold this".
  pickup: {
    dur: 0.36,
    gain: 0.75,
    priority: 3,
    minGap: 0.06,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 200, f1: 330, dur: 0.07, gain: 0.3, attack: 0.002 });
      notes(c, d, t + 0.02, [659.25, 987.8, 1318.5], { step: 0.05, type: 'sine', gain: 0.2 });
      osc(c, d, t + 0.12, { type: 'triangle', f: 1318.5, dur: 0.2, gain: 0.14, attack: 0.002 });
      noise(c, d, t, { dur: 0.05, gain: 0.12, attack: 0.001, filter: { type: 'highpass', f: 5200, Q: 0.7 } });
    },
  },

  item_spawn: {
    dur: 0.2,
    gain: 0.4,
    priority: 1,
    minGap: 0.08,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 880, f1: 1174.7, dur: 0.13, gain: 0.2, attack: 0.004 });
      osc(c, d, t + 0.04, { type: 'triangle', f: 1760, dur: 0.09, gain: 0.08, attack: 0.002 });
    },
  },

  item_use_bat: {
    dur: 0.2,
    gain: 0.62,
    priority: 2,
    minGap: 0.05,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.13, gain: 0.3, attack: 0.004, filter: { type: 'bandpass', f: 1500, f1: 3300, Q: 1.3 } });
      osc(c, d, t, { type: 'sine', f: 420, f1: 250, dur: 0.08, gain: 0.16, attack: 0.002 });
    },
  },

  item_use_hammer: {
    dur: 0.42,
    gain: 0.8,
    priority: 2,
    minGap: 0.08,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.32, gain: 0.32, attack: 0.01, filter: { type: 'bandpass', f: 480, f1: 1500, Q: 1.1 } });
      osc(c, d, t, { type: 'sine', f: 124, f1: 68, dur: 0.32, gain: 0.3, attack: 0.01 });
    },
  },

  item_use_blaster: {
    dur: 0.18,
    gain: 0.7,
    priority: 2,
    minGap: 0.04,
    render(c, d, t) {
      osc(c, d, t, { type: 'square', f: 1800, f1: 480, dur: 0.09, gain: 0.14, attack: 0.001 });
      noise(c, d, t, { dur: 0.05, gain: 0.16, attack: 0.0005, filter: { type: 'highpass', f: 3600, Q: 0.7 } });
      osc(c, d, t, { type: 'sine', f: 210, f1: 88, dur: 0.11, gain: 0.26, attack: 0.002 });
    },
  },

  item_use_bomb: {
    dur: 0.22,
    gain: 0.6,
    priority: 2,
    minGap: 0.06,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.15, gain: 0.26, attack: 0.006, filter: { type: 'bandpass', f: 900, f1: 2300, Q: 1.2 } });
      osc(c, d, t, { type: 'sine', f: 310, f1: 180, dur: 0.1, gain: 0.18, attack: 0.003 });
    },
  },

  item_use_heal: {
    dur: 0.5,
    gain: 0.6,
    priority: 2,
    minGap: 0.08,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 440, f1: 880, dur: 0.36, gain: 0.22, attack: 0.02 });
      osc(c, d, t, { type: 'sine', f: 659.25, f1: 1318.5, dur: 0.36, gain: 0.12, attack: 0.03 });
      noise(c, d, t + 0.1, { dur: 0.22, gain: 0.05, attack: 0.03, filter: { type: 'highpass', f: 6000, Q: 0.7 } });
    },
  },

  item_break: {
    dur: 0.2,
    gain: 0.6,
    priority: 1,
    minGap: 0.06,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.1, gain: 0.28, attack: 0.0005, filter: { type: 'highpass', f: 2100, Q: 0.8 } });
      osc(c, d, t, { type: 'square', f: 420, f1: 150, dur: 0.1, gain: 0.14, attack: 0.001 });
    },
  },

  /* ------------------------------------------------------------------ charge */

  // Charge start is a held hum: its length is the charge, so it is built live.
  charge_start: {
    dur: 0.7,
    gain: 0.45,
    priority: 2,
    minGap: 0.1,
    live: true,
    render(c, d, t, v) {
      const dur = Math.min(4, Math.max(0.15, v.dur ?? 0.7));
      const lp = filt(c, d, 'lowpass', 500, 1.2, 1500, t, dur);
      osc(c, lp, t, { type: 'sawtooth', f: 110, f1: 330, dur, gain: 0.16, attack: 0.03, hold: dur * 0.5 });
      osc(c, lp, t, { type: 'sawtooth', f: 165, f1: 495, dur, gain: 0.08, attack: 0.03, hold: dur * 0.5, detune: 9 });
      noise(c, d, t, { dur, gain: 0.05, attack: 0.05, hold: dur * 0.5, filter: { type: 'bandpass', f: 500, f1: 1800, Q: 2 } });
    },
  },

  // Charge ready: a doubled bell — "release now". Layered, and pitched above the
  // pickup sparkle so the two never read as the same event.
  charge_ready: {
    dur: 0.5,
    gain: 0.7,
    priority: 3,
    minGap: 0.1,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 1046.5, dur: 0.36, gain: 0.22, attack: 0.002 });
      osc(c, d, t, { type: 'sine', f: 1568, dur: 0.3, gain: 0.14, attack: 0.002 });
      osc(c, d, t, { type: 'triangle', f: 2093, dur: 0.2, gain: 0.09, attack: 0.002 });
      noise(c, d, t, { dur: 0.1, gain: 0.09, attack: 0.001, filter: { type: 'highpass', f: 6500, Q: 0.7 } });
      osc(c, d, t + 0.09, { type: 'sine', f: 1568, dur: 0.34, gain: 0.2, attack: 0.002 });
      osc(c, d, t + 0.09, { type: 'sine', f: 3136, dur: 0.14, gain: 0.05, attack: 0.002 });
    },
  },

  charge_release: {
    dur: 0.36,
    gain: 0.7,
    priority: 2,
    minGap: 0.06,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.28, gain: 0.34, attack: 0.004, filter: { type: 'bandpass', f: 1900, f1: 300, Q: 1.2 } });
      osc(c, d, t, { type: 'sine', f: 320, f1: 88, dur: 0.26, gain: 0.26, attack: 0.004 });
    },
  },

  /* --------------------------------------------------------------- offensive */

  // Heavy windup: the audible half of "a big hit is coming". Rising, low, and
  // impossible to confuse with a whiffed swing.
  windup: {
    dur: 0.5,
    gain: 0.6,
    priority: 2,
    minGap: 0.08,
    render(c, d, t) {
      const lp = filt(c, d, 'lowpass', 420, 1.4, 1400, t, 0.4);
      osc(c, lp, t, { type: 'sawtooth', f: 98, f1: 294, dur: 0.4, gain: 0.2, attack: 0.03, hold: 0.16 });
      osc(c, lp, t, { type: 'square', f: 147, f1: 441, dur: 0.4, gain: 0.08, attack: 0.04, hold: 0.16 });
      noise(c, d, t, { dur: 0.4, gain: 0.1, attack: 0.05, hold: 0.14, filter: { type: 'bandpass', f: 420, f1: 1500, Q: 1.6 } });
    },
  },

  swing: {
    dur: 0.14,
    gain: 0.42,
    priority: 1,
    minGap: 0.05,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.1, gain: 0.3, attack: 0.006, filter: { type: 'bandpass', f: 1200, f1: 2700, Q: 1.3 } });
    },
  },

  swing_heavy: {
    dur: 0.3,
    gain: 0.6,
    priority: 2,
    minGap: 0.06,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.24, gain: 0.32, attack: 0.012, filter: { type: 'bandpass', f: 700, f1: 2100, Q: 1.2 } });
      osc(c, d, t, { type: 'sine', f: 180, f1: 118, dur: 0.22, gain: 0.14, attack: 0.01 });
    },
  },

  // Projectile release: zap + air + a small thump, layered so the origin of a
  // shot is audible even when it is off-screen.
  projectile_release: {
    dur: 0.26,
    gain: 0.7,
    priority: 2,
    minGap: 0.04,
    render(c, d, t) {
      const lp = filt(c, d, 'lowpass', 3200, 0.8);
      osc(c, lp, t, { type: 'sawtooth', f: 1400, f1: 380, dur: 0.17, gain: 0.16, attack: 0.002 });
      noise(c, d, t, { dur: 0.14, gain: 0.24, attack: 0.002, filter: { ...CHUNK, f: 2400, f1: 700 } });
      osc(c, d, t, { type: 'sine', f: 165, f1: 70, dur: 0.13, gain: 0.3, attack: 0.002 });
    },
  },

  projectile_hit: {
    dur: 0.22,
    gain: 0.65,
    priority: 2,
    minGap: 0.04,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.12, gain: 0.3, attack: 0.001, filter: { ...CHUNK, f: 1900, f1: 900 } });
      osc(c, d, t, { type: 'sine', f: 520, f1: 180, dur: 0.13, gain: 0.26, attack: 0.002 });
      osc(c, d, t, { type: 'square', f: 900, f1: 400, dur: 0.05, gain: 0.1, attack: 0.001 });
    },
  },

  projectile_expire: {
    dur: 0.24,
    gain: 0.35,
    priority: 1,
    minGap: 0.06,
    render(c, d, t) {
      noise(c, d, t, { dur: 0.18, gain: 0.16, attack: 0.004, filter: { type: 'highpass', f: 3000, Q: 0.7 } });
      osc(c, d, t, { type: 'sine', f: 700, f1: 340, dur: 0.16, gain: 0.12, attack: 0.004 });
    },
  },

  /* -------------------------------------------------------------- movement */

  jump: {
    dur: 0.16,
    gain: 0.5,
    priority: 1,
    minGap: 0.04,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 300, f1: 620, dur: 0.13, gain: 0.26, attack: 0.003 });
      noise(c, d, t, { dur: 0.04, gain: 0.08, attack: 0.002, filter: { type: 'highpass', f: 2600, Q: 0.7 } });
    },
  },

  // Double jump: airier and a fourth higher, so "that was your last aerial" reads.
  double_jump: {
    dur: 0.18,
    gain: 0.55,
    priority: 1,
    minGap: 0.04,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 520, f1: 990, dur: 0.12, gain: 0.22, attack: 0.003 });
      osc(c, d, t, { type: 'triangle', f: 780, f1: 1480, dur: 0.09, gain: 0.1, attack: 0.003 });
      noise(c, d, t, { dur: 0.09, gain: 0.12, attack: 0.004, filter: { type: 'bandpass', f: 3000, Q: 1.4 } });
    },
  },

  land: {
    dur: 0.16,
    gain: 0.45,
    priority: 1,
    minGap: 0.05,
    variants: [{ key: '0', k: 0.4 }, { key: '1', k: 1 }],
    render(c, d, t, v) {
      osc(c, d, t, { type: 'sine', f: 150, f1: 62, dur: 0.1 + 0.04 * v.k, gain: 0.24 + 0.2 * v.k, attack: 0.003 });
      noise(c, d, t, { dur: 0.07, gain: 0.14 + 0.14 * v.k, attack: 0.001, filter: { type: 'lowpass', f: 1000, Q: 0.7 } });
    },
  },

  land_hard: {
    dur: 0.3,
    gain: 0.7,
    priority: 2,
    minGap: 0.06,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 132, f1: 48, dur: 0.24, gain: 0.42, attack: 0.003 });
      noise(c, d, t, { dur: 0.14, gain: 0.3, attack: 0.001, filter: { type: 'lowpass', f: 1400, f1: 400, Q: 0.7 } });
    },
  },

  /* ------------------------------------------------------------------ bombs */

  // Fuse: accelerating ticks over a rising hiss, sized to the real fuse length.
  bomb_fuse: {
    dur: 2,
    gain: 0.55,
    priority: 2,
    minGap: 0.08,
    live: true,
    render(c, d, t, v) {
      const dur = Math.min(6, Math.max(0.3, v.dur ?? 2));
      noise(c, d, t, {
        dur, gain: 0.07, attack: dur * 0.2, hold: dur * 0.5,
        filter: { type: 'bandpass', f: 2200, f1: 6200, Q: 2.4 },
      });
      // Ticks start slow and double in rate toward detonation.
      let at = 0;
      let gap = Math.min(0.28, dur / 8);
      let n = 0;
      while (at < dur - 0.04) {
        const k = at / dur;
        osc(c, d, t + at, { type: 'square', f: 1100 + 700 * k, dur: 0.03, gain: 0.1 + 0.14 * k, attack: 0.001 });
        noise(c, d, t + at, { dur: 0.02, gain: 0.08 + 0.1 * k, attack: 0.0005, filter: { type: 'highpass', f: 4000, Q: 0.7 } });
        n++;
        at += gap;
        gap = Math.max(0.045, gap * 0.86);
      }
      return n;
    },
  },

  explosion: {
    dur: 1.15,
    gain: 1.0,
    priority: 3,
    minGap: 0.06,
    render(c, d, t) {
      const body = drive(c, level(c, d, 0.9), 2.6);
      osc(c, body, t, { type: 'sine', f: 96, f1: 28, dur: 0.85, gain: 0.8, attack: 0.004 });
      osc(c, body, t, { type: 'square', f: 184, f1: 40, dur: 0.3, gain: 0.22, attack: 0.002 });
      noise(c, d, t, { dur: 0.7, gain: 0.7, attack: 0.001, filter: { type: 'lowpass', f: 4200, f1: 190, Q: 0.7 } });
      noise(c, d, t, { dur: 0.06, gain: 0.5, attack: 0.0005, filter: { type: 'highpass', f: 1600, Q: 0.7 } });
      noise(c, d, t + 0.06, { dur: 0.9, gain: 0.26, attack: 0.05, filter: { type: 'lowpass', f: 320, Q: 0.7 } });
    },
  },

  /* ------------------------------------------------------------------- match */

  countdown: {
    dur: 0.2,
    gain: 0.6,
    priority: 3,
    minGap: 0.1,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 660, dur: 0.14, gain: 0.3, attack: 0.003 });
      osc(c, d, t, { type: 'triangle', f: 660, dur: 0.1, gain: 0.12, attack: 0.003 });
    },
  },

  fight_start: {
    dur: 0.6,
    gain: 0.75,
    priority: 3,
    minGap: 0.2,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 990, dur: 0.42, gain: 0.3, attack: 0.003 });
      osc(c, d, t, { type: 'triangle', f: 1320, dur: 0.4, gain: 0.14, attack: 0.003 });
      osc(c, d, t, { type: 'sine', f: 1980, dur: 0.3, gain: 0.07, attack: 0.003 });
      noise(c, d, t, { dur: 0.1, gain: 0.1, attack: 0.001, filter: { type: 'highpass', f: 5000, Q: 0.7 } });
    },
  },

  match_end: {
    dur: 1.2,
    gain: 0.8,
    priority: 3,
    minGap: 0.5,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 130.8, dur: 0.6, gain: 0.34, attack: 0.006 });
      notes(c, d, t, [523.25, 659.25, 783.99, 1046.5], { step: 0.1, type: 'triangle', gain: 0.24, dur: 0.2 });
      osc(c, d, t + 0.32, { type: 'sine', f: 1046.5, dur: 0.7, gain: 0.18, attack: 0.004, hold: 0.2 });
      osc(c, d, t + 0.32, { type: 'triangle', f: 1568, dur: 0.6, gain: 0.1, attack: 0.004, hold: 0.15 });
      noise(c, d, t + 0.32, { dur: 0.3, gain: 0.06, attack: 0.002, filter: { type: 'highpass', f: 6000, Q: 0.7 } });
    },
  },

  // Draw: the same weight as a win, but it resolves downward — no winner.
  match_draw: {
    dur: 1.1,
    gain: 0.8,
    priority: 3,
    minGap: 0.5,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 110, f1: 82, dur: 0.7, gain: 0.34, attack: 0.006 });
      notes(c, d, t, [523.25, 466.16, 392, 311.13], { step: 0.13, type: 'triangle', gain: 0.22, dur: 0.24 });
      osc(c, d, t + 0.5, { type: 'sine', f: 311.13, dur: 0.5, gain: 0.14, attack: 0.01, hold: 0.1 });
    },
  },

  /* --------------------------------------------------------------------- ui */

  ui_move: {
    dur: 0.08,
    gain: 0.32,
    priority: 3,
    minGap: 0.03,
    render(c, d, t) {
      osc(c, d, t, { type: 'triangle', f: 880, dur: 0.05, gain: 0.2, attack: 0.002 });
    },
  },

  ui_select: {
    dur: 0.2,
    gain: 0.42,
    priority: 3,
    minGap: 0.05,
    render(c, d, t) {
      osc(c, d, t, { type: 'triangle', f: 659.25, dur: 0.06, gain: 0.22, attack: 0.002 });
      osc(c, d, t + 0.045, { type: 'triangle', f: 987.8, dur: 0.12, gain: 0.22, attack: 0.002 });
    },
  },

  ui_back: {
    dur: 0.14,
    gain: 0.36,
    priority: 3,
    minGap: 0.05,
    render(c, d, t) {
      osc(c, d, t, { type: 'triangle', f: 523.25, f1: 392, dur: 0.1, gain: 0.22, attack: 0.002 });
    },
  },

  // Deny: the one cue that says "that input does nothing right now".
  ui_deny: {
    dur: 0.16,
    gain: 0.36,
    priority: 3,
    minGap: 0.12,
    render(c, d, t) {
      osc(c, d, t, { type: 'square', f: 185, dur: 0.06, gain: 0.12, attack: 0.002 });
      osc(c, d, t + 0.07, { type: 'square', f: 155, dur: 0.08, gain: 0.12, attack: 0.002 });
    },
  },

  pause: {
    dur: 0.18,
    gain: 0.36,
    priority: 3,
    minGap: 0.1,
    render(c, d, t) {
      osc(c, d, t, { type: 'sine', f: 440, f1: 330, dur: 0.14, gain: 0.24, attack: 0.004 });
    },
  },
};

/** Names callers may pass to play(); aliases resolve to a cue above. */
export const ALIASES = {
  hit: 'hit', // light/heavy by opts.heavy, layers hit_confirm when opts.confirm
  ko: 'ko', // health/ringout by opts.cause
  countdown_go: 'fight_start',
  item_use: 'item_use', // routed by opts.kind
};

const ITEM_USE = {
  bat: 'item_use_bat',
  hammer: 'item_use_hammer',
  blaster: 'item_use_blaster',
  bomb: 'item_use_bomb',
  heal: 'item_use_heal',
};

export function cueNames() {
  return Object.keys(CUES);
}

/**
 * Resolve a requested cue name plus options into a concrete cue and variant.
 * Returns null for an unknown name.
 */
export function resolveCue(name, opts = {}) {
  let target = name;
  let layer = null;
  if (name === 'hit') {
    target = opts.heavy ? 'hit_heavy' : 'hit_light';
    if (opts.confirm) layer = 'hit_confirm';
  } else if (name === 'ko') {
    target = opts.cause === 'ringout' ? 'ko_ringout' : 'ko_health';
  } else if (name === 'item_use') {
    target = ITEM_USE[opts.kind] || 'item_use_bat';
  }
  const cue = CUES[target];
  if (!cue) return null;
  let variant = null;
  if (cue.variants) {
    if (cue === CUES.ko_ringout) {
      variant = opts.dirY > 0.5 ? cue.variants[1] : cue.variants[0];
    } else {
      const k = typeof opts.intensity === 'number' ? opts.intensity : 0.65;
      let best = cue.variants[0];
      for (const v of cue.variants) {
        if (Math.abs(v.k - k) < Math.abs(best.k - k)) best = v;
      }
      variant = best;
    }
  }
  return { name: target, cue, variant, layer: layer ? CUES[layer] : null, layerName: layer };
}
