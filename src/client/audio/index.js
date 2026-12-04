// createAudio(settings) -> { unlock, play, setMuted, setVolumes, startMusic, stopMusic }
//
// Presentation only: nothing here reads or writes simulation state, and every
// entry point is wrapped so a missing or broken AudioContext can never stall a
// frame. When audio is unavailable every method is a quiet no-op.
//
// Preload strategy: cues are rendered once, up front, into AudioBuffers with an
// OfflineAudioContext — that needs no user gesture, so the buffers are already
// in memory when the first play gesture unlocks the live context. play() then
// only starts a buffer source, which is what keeps the first hit on time. A cue
// that has no buffer yet (preload still running, or a live cue that needs a
// runtime duration) falls back to building its node graph at play time, so a
// cue is never dropped and never late.

import { CUES, resolveCue, cueNames } from './cues.js';
import { normalize } from './synth.js';
import { createMusic, trackIds } from './music.js';

const MAX_VOICES = 22;
const PRELOAD_RATE = 48000;
const MUSIC_LEVEL = 0.5; // music bus trim, below the effects
const GESTURES = ['pointerdown', 'mousedown', 'touchstart', 'keydown'];

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function num(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Accepts { audio:{music,sfx,muted} }, { audioVolume:{...} } or flat fields. */
function readVolumes(settings) {
  const raw = settings && typeof settings.get === 'function' ? settings.get() : settings;
  const s = raw || {};
  const a = s.audio || s.audioVolume || s.audioSettings || {};
  return {
    music: clamp(num(a.music ?? a.musicVolume ?? s.musicVolume ?? s.music, 0.6), 0, 1),
    sfx: clamp(num(a.sfx ?? a.effects ?? a.sfxVolume ?? s.sfxVolume ?? s.sfx, 0.8), 0, 1),
    muted: !!(a.muted ?? a.mute ?? s.muted ?? s.mute ?? false),
  };
}

export function createAudio(settings) {
  const initial = readVolumes(settings);
  const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
  const OAC = typeof window !== 'undefined'
    ? window.OfflineAudioContext || window.webkitOfflineAudioContext
    : null;

  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let duck = null;
  let music = null;
  let meters = null;

  let muted = initial.muted;
  let sfxVol = initial.sfx;
  let musicVol = initial.music;

  const buffers = new Map(); // 'name|variantKey' -> AudioBuffer
  const lastPlayed = new Map(); // cue name -> ctx time of last trigger
  const voices = []; // end times of live voices, for the voice cap
  const warned = new Set();

  let bounds = null; // { left, right, top, bottom } — blast box of the stage
  let listener = null; // { x, y } — camera centre
  let wantTrack = null;
  let preloadPromise = null;
  let disposed = false;

  /* ------------------------------------------------------------- graph */

  function build() {
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 1;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -8;
    limiter.knee.value = 6;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    master.connect(limiter);
    limiter.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = sfxVol;
    sfxBus.connect(master);

    duck = ctx.createGain();
    duck.gain.value = 1;
    duck.connect(master);
    musicBus = ctx.createGain();
    musicBus.gain.value = musicVol * MUSIC_LEVEL;
    musicBus.connect(duck);

    music = createMusic(ctx, musicBus);
  }

  function resumeQuietly() {
    try {
      if (ctx && ctx.state === 'suspended') {
        const p = ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
    } catch (e) { /* ignore */ }
  }

  /* ----------------------------------------------------------- preload */

  function bufferKey(name, variant) {
    return variant ? name + '|' + variant.key : name;
  }

  function renderOne(name, cue, variant) {
    const key = bufferKey(name, variant);
    if (buffers.has(key)) return Promise.resolve();
    const frames = Math.ceil((cue.dur + 0.06) * PRELOAD_RATE);
    const oc = new OAC(1, frames, PRELOAD_RATE);
    cue.render(oc, oc.destination, 0, variant || {});
    return oc.startRendering().then((buf) => {
      buffers.set(key, normalize(buf, cue.peak ?? 0.9));
    });
  }

  /** Render every non-live cue into a buffer. Runs once; safe to call early. */
  function preload() {
    if (preloadPromise) return preloadPromise;
    if (!OAC) {
      preloadPromise = Promise.resolve(false);
      return preloadPromise;
    }
    const jobs = [];
    for (const name of cueNames()) {
      const cue = CUES[name];
      if (cue.live) continue;
      for (const v of cue.variants || [null]) jobs.push([name, cue, v]);
    }
    // Sequential so each render yields to the event loop; a frame is never
    // blocked for more than one short offline render. One cue failing must not
    // cost the rest their buffers, so each render swallows its own error.
    preloadPromise = jobs
      .reduce(
        (chain, [name, cue, v]) => chain.then(() => renderOne(name, cue, v).catch(() => {})),
        Promise.resolve(),
      )
      .then(() => true, () => true);
    return preloadPromise;
  }

  /* ----------------------------------------------------------- spatial */

  function geometry(opts) {
    const b = opts.bounds || bounds;
    if (!b) return null;
    const halfW = Math.max(1, (b.right - b.left) / 2);
    const halfH = Math.max(1, (b.top - b.bottom) / 2);
    return {
      b,
      cx: (b.left + b.right) / 2,
      cy: (b.top + b.bottom) / 2,
      halfW,
      halfH,
      lx: listener ? listener.x : (b.left + b.right) / 2,
      ly: listener ? listener.y : (b.top + b.bottom) / 2,
    };
  }

  /**
   * Direction and distance for a cue.
   *   pan    — where it is, -1 (left) .. 1 (right)
   *   panTo  — where it travels to, so a pan sweep carries a direction
   *   rate   — pitch multiplier
   *   gain   — distance attenuation, floored so a cue never vanishes
   *   lp     — lowpass cutoff for far-away sources
   */
  function spatial(opts, name) {
    const out = { pan: 0, panTo: null, gain: 1, rate: 1, lp: 0, renderOpts: null };
    if (typeof opts.pan === 'number') out.pan = clamp(opts.pan, -1, 1);
    if (opts.duration) out.renderOpts = { dur: opts.duration };

    const g = geometry(opts);
    const hasX = typeof opts.x === 'number';
    const hasY = typeof opts.y === 'number';
    if (g && hasX && typeof opts.pan !== 'number') {
      out.pan = clamp(((opts.x - g.cx) / g.halfW) * 1.2, -1, 1);
    }
    let dist = 0;
    if (g && hasX && hasY) {
      dist = Math.hypot((opts.x - g.lx) / g.halfW, (opts.y - g.ly) / g.halfH);
      out.gain = Math.max(0.35, 1 / (1 + 0.55 * Math.max(0, dist - 0.35)));
      if (dist > 0.6) out.lp = 15000 - 7000 * Math.min(1, dist - 0.6);
    }
    if (typeof opts.rate === 'number') out.rate = clamp(opts.rate, 0.25, 4);
    if (typeof opts.pitch === 'number') out.rate *= clamp(opts.pitch, 0.5, 2);
    if (typeof opts.volume === 'number') out.gain *= clamp(opts.volume, 0, 1.5);

    if (name === 'ko_ringout' && (!g || !hasX)) {
      // No stage bounds known: fall back to the travel direction alone, so the
      // cue still says which way the stock left.
      const dirX = typeof opts.dirX === 'number' ? Math.sign(opts.dirX) : 0;
      const dirY = typeof opts.dirY === 'number' ? Math.sign(opts.dirY) : 0;
      out.pan = clamp(dirX * 0.5, -1, 1);
      out.panTo = clamp(dirX, -1, 1);
      out.rate *= Math.pow(2, dirY * 0.3) * Math.pow(2, dirX * 0.07);
    }

    if (name === 'ko_ringout' && g && hasX) {
      // A ring-out has to say where the stock went, not just that it went:
      //   side      -> pan at the crossing point, swept further in the travel
      //                direction, so a left exit slides off the left edge
      //   edge      -> pitch: a top exit is high, a bottom exit is low
      //   distance  -> how far past the blast line: lower, quieter, duller
      const y = hasY ? opts.y : g.cy;
      const yn = clamp((y - g.cy) / g.halfH, -1, 1);
      const over = Math.min(1, Math.hypot(
        Math.max(0, (opts.x - g.b.right) / g.halfW, (g.b.left - opts.x) / g.halfW),
        Math.max(0, (y - g.b.top) / g.halfH, (g.b.bottom - y) / g.halfH),
      ));
      out.rate *= Math.pow(2, yn * 0.42) * Math.pow(2, -0.1 * over);
      const dirX = typeof opts.dirX === 'number' && opts.dirX !== 0
        ? Math.sign(opts.dirX)
        : Math.sign(opts.x - g.cx);
      // The crossing point is at the boundary, so the pan is already at the
      // edge: start a little inside and slide outward in the travel direction,
      // which is what makes "it left on the left" audible rather than just
      // "it is on the left". A small pitch offset per side keeps the direction
      // readable on a mono speaker, where the pan is lost.
      const edge = clamp(((opts.x - g.cx) / g.halfW) * 1.2, -1, 1);
      out.pan = clamp(edge - dirX * 0.5, -1, 1);
      out.panTo = clamp(edge + dirX * 0.35, -1, 1);
      out.rate *= Math.pow(2, dirX * 0.07);
      out.gain = Math.max(0.6, 1 / (1 + 0.35 * over));
      out.lp = 16000 - 7000 * over;
    }
    return out;
  }

  /* -------------------------------------------------------------- voices */

  function admit(priority, now) {
    let live = 0;
    for (let i = 0; i < voices.length; i++) if (voices[i] > now) voices[live++] = voices[i];
    voices.length = live;
    if (live >= MAX_VOICES + 16) return false; // hard ceiling, protects the frame
    if (live >= MAX_VOICES + 8 && priority <= 2) return false;
    if (live >= MAX_VOICES && priority <= 1) return false;
    return true;
  }

  function emit(name, cue, variant, sp, t) {
    const key = bufferKey(name, variant);
    const buf = cue.live ? null : buffers.get(key);
    const g = ctx.createGain();
    g.gain.value = cue.gain * sp.gain;
    let tail = g;
    if (sp.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = sp.lp;
      tail.connect(f);
      tail = f;
    }
    let panner = null;
    if (ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(sp.pan, t);
      tail.connect(panner);
      tail = panner;
    }
    tail.connect(sfxBus);

    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(sp.rate, t);
      src.connect(g);
      src.start(t);
      const end = t + buf.duration / sp.rate;
      if (sp.panTo !== null && panner) panner.pan.linearRampToValueAtTime(sp.panTo, end);
      src.onended = () => {
        try {
          g.disconnect();
          tail.disconnect();
        } catch (e) { /* already gone */ }
      };
      voices.push(end);
    } else {
      const dur = (cue.dur + 0.06) / sp.rate;
      cue.render(ctx, g, t, Object.assign({}, variant || {}, sp.renderOpts || {}));
      voices.push(t + dur);
    }
    return true;
  }

  function duckMusic(priority, t) {
    if (!duck) return;
    const amount = priority >= 3 ? 0.45 : priority === 2 ? 0.7 : 1;
    if (amount >= 1) return;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setTargetAtTime(amount, t, 0.012);
    duck.gain.setTargetAtTime(1, t + 0.14, 0.22);
  }

  /* --------------------------------------------------------------- api */

  function playInner(name, opts) {
    if (!ctx || muted || disposed) return false;
    if (ctx.state !== 'running') {
      resumeQuietly();
      return false;
    }
    const r = resolveCue(name, opts);
    if (!r) {
      if (!warned.has(name)) {
        warned.add(name);
        console.debug('[audio] unknown cue:', name);
      }
      return false;
    }
    const now = ctx.currentTime;
    const last = lastPlayed.get(r.name);
    if (last !== undefined && now - last < (r.cue.minGap || 0.03)) return false;
    if (!admit(r.cue.priority || 1, now)) return false;
    lastPlayed.set(r.name, now);

    const t = now + 0.004;
    const ok = emit(r.name, r.cue, r.variant, spatial(opts, r.name), t);
    if (r.layer) {
      const sp = spatial(opts, r.layerName);
      sp.gain = Math.max(sp.gain, 0.9); // the confirm layer must not be lost to distance
      emit(r.layerName, r.layer, null, sp, t);
    }
    duckMusic(r.cue.priority || 1, t);
    return ok;
  }

  function unlock() {
    if (disposed) return Promise.resolve(false);
    if (!AC) return Promise.resolve(false);
    try {
      if (!ctx) build();
      resumeQuietly();
      if (wantTrack && music) music.start(wantTrack);
      return preload().then(() => ctx !== null && ctx.state === 'running', () => false);
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  function play(name, opts) {
    try {
      return playInner(name, opts || {});
    } catch (e) {
      return false;
    }
  }

  function setMuted(value) {
    muted = !!value;
    try {
      if (master) {
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now);
        master.gain.setTargetAtTime(muted ? 0 : 1, now, 0.015);
      }
    } catch (e) { /* ignore */ }
  }

  function setVolumes(v) {
    if (!v) return;
    if (typeof v.music === 'number' && Number.isFinite(v.music)) musicVol = clamp(v.music, 0, 1);
    if (typeof v.sfx === 'number' && Number.isFinite(v.sfx)) sfxVol = clamp(v.sfx, 0, 1);
    try {
      if (!ctx) return;
      const now = ctx.currentTime;
      musicBus.gain.setTargetAtTime(musicVol * MUSIC_LEVEL, now, 0.02);
      sfxBus.gain.setTargetAtTime(sfxVol, now, 0.02);
    } catch (e) { /* ignore */ }
  }

  function startMusic(trackId) {
    wantTrack = trackId || 'menu';
    try {
      if (ctx && music) music.start(wantTrack);
    } catch (e) { /* ignore */ }
  }

  function stopMusic() {
    wantTrack = null;
    try {
      if (music) music.stop();
    } catch (e) { /* ignore */ }
  }

  /* ------------------------------------------------------------- extras */

  function setBounds(b) {
    bounds = b && typeof b.left === 'number' ? b : null;
  }

  function setListener(l) {
    listener = l && typeof l.x === 'number' ? l : null;
  }

  function dispose() {
    disposed = true;
    removeGestureHooks();
    try {
      if (music) music.stop();
      if (ctx && ctx.close) ctx.close();
    } catch (e) { /* ignore */ }
    ctx = null;
    master = sfxBus = musicBus = duck = music = meters = null;
    buffers.clear();
  }

  /* --------------------------------------------- first-gesture unlock */

  function onGesture() {
    unlock().then((ok) => {
      if (ok) removeGestureHooks();
    });
  }

  function removeGestureHooks() {
    if (typeof window === 'undefined') return;
    for (const ev of GESTURES) window.removeEventListener(ev, onGesture, true);
  }

  if (typeof window !== 'undefined' && AC) {
    for (const ev of GESTURES) window.addEventListener(ev, onGesture, { capture: true, passive: true });
    // Rendering needs no gesture, so the buffers are ready before the first
    // press lands. A failure here is silent: play() falls back to live nodes.
    preload();
  }

  return {
    unlock,
    play,
    setMuted,
    setVolumes,
    startMusic,
    stopMusic,
    // Extras beyond the contract, all optional for callers:
    setBounds, // stage blast box, so play(name,{x,y}) can pan and attenuate
    setListener, // camera centre, so distance is measured from what is on screen
    whenReady: preload, // resolves once every cue has a rendered buffer
    isAvailable: () => !!AC,
    isUnlocked: () => !!ctx && ctx.state === 'running',
    cueNames,
    trackIds,
    debug: () => {
      const out = [];
      for (const [key, buf] of buffers) {
        const d = buf.getChannelData(0);
        let peak = 0;
        for (let i = 0; i < d.length; i++) {
          const a = Math.abs(d[i]);
          if (a > peak) peak = a;
        }
        out.push({ key, duration: buf.duration, peak });
      }
      return out;
    },
    // The direction/distance mapping a cue would get, for tests and tuning.
    debugSpatial: (name, opts) => spatial(opts || {}, name),
    // RMS of the master, music (after ducking) and effects buses. Created on
    // first use so a normal session never pays for the analysers.
    debugLevel: () => {
      if (!ctx) return null;
      if (!meters) {
        meters = {
          master: ctx.createAnalyser(),
          music: ctx.createAnalyser(),
          sfx: ctx.createAnalyser(),
        };
        master.connect(meters.master);
        duck.connect(meters.music);
        sfxBus.connect(meters.sfx);
      }
      const read = (an) => {
        const d = new Float32Array(an.fftSize);
        an.getFloatTimeDomainData(d);
        let s = 0;
        for (let i = 0; i < d.length; i++) s += d[i] * d[i];
        return Math.sqrt(s / d.length);
      };
      return {
        master: read(meters.master),
        music: read(meters.music),
        sfx: read(meters.sfx),
        duck: duck.gain.value,
      };
    },
    // Which concrete cue and variant a name+opts resolves to.
    debugCue: (name, opts) => {
      const r = resolveCue(name, opts || {});
      return r && { name: r.name, variant: r.variant ? r.variant.key : null, layer: r.layerName };
    },
    state: () => ({
      available: !!AC,
      unlocked: !!ctx && ctx.state === 'running',
      muted,
      music: musicVol,
      sfx: sfxVol,
      track: music ? music.trackId : wantTrack,
      preloaded: buffers.size,
      voices: voices.length,
    }),
    dispose,
  };
}
