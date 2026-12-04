// Full-screen flash governor.
//
// Several KOs can land in the same frame, or within a few frames of each other, in an
// eight-player scramble. Stacking one flash per KO is exactly the pattern the W3C
// "three flashes or below" guidance warns about, so this governor makes flashing a
// rate-limited, coalescing resource:
//
//   - a request only *starts* a pulse if no pulse started within `minInterval` and fewer
//     than `maxPerSecond` pulses started in the last second;
//   - a request inside the cooldown raises the live pulse's target only while it is still
//     rising, so there is no second rising edge and no sustained glow;
//   - peak alpha is capped at `maxAlpha` no matter how many requests arrive.
//
// Pure JavaScript, no DOM, no timers: update(dt) is driven by the presentation clock.

export const FLASH_DEFAULTS = {
  maxAlpha: 0.12,     // peak opacity of the overlay
  minInterval: 0.8,   // seconds between two pulse starts
  maxPerSecond: 2,    // hard ceiling on pulse starts in any 1 s window
  rise: 0.045,        // seconds from 0 to peak
  decay: 12,          // 1/s exponential fall-off after the peak
};

export function createFlashGovernor(opts = {}) {
  const cfg = { ...FLASH_DEFAULTS, ...opts };
  let t = 0;
  let alpha = 0;
  let target = 0;
  let lastStart = -Infinity;
  const starts = [];   // start times still inside the 1 s window
  let total = 0;
  let peak = 0;
  let rejected = 0;
  let coalesced = 0;

  function prune() {
    while (starts.length && t - starts[0] > 1) starts.shift();
  }

  /**
   * Ask for a flash of relative strength (0..1+).
   * @returns {boolean} true when a new pulse started, false when it was coalesced or
   *                    rate-limited.
   */
  function request(strength = 1) {
    prune();
    const want = Math.min(cfg.maxAlpha, Math.max(0, strength) * cfg.maxAlpha);
    if (want <= 0) return false;
    if (t - lastStart < cfg.minInterval) {
      // Inside the cooldown: fold into the live pulse, and only while it is still
      // rising (`target > alpha`) — re-raising a decaying pulse would hold the overlay
      // lit instead of letting it fall, which is worse than the flash it prevents.
      if (target > alpha) target = Math.max(target, want);
      coalesced++;
      return false;
    }
    if (starts.length >= cfg.maxPerSecond) {
      rejected++;
      return false;
    }
    starts.push(t);
    lastStart = t;
    total++;
    target = want;
    return true;
  }

  /** Advance and return the overlay alpha for this frame. */
  function update(dt) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    t += d;
    prune();
    if (target > alpha) {
      alpha = Math.min(target, alpha + (cfg.maxAlpha / cfg.rise) * d);
      if (alpha >= target) target = 0;   // peak reached: fall from here
    } else if (alpha > 0) {
      alpha *= Math.exp(-cfg.decay * d);
      if (alpha < 0.002) { alpha = 0; target = 0; }
    }
    if (alpha > peak) peak = alpha;
    return alpha;
  }

  return {
    request,
    update,
    reset() {
      alpha = 0; target = 0; lastStart = -Infinity; starts.length = 0;
    },
    get alpha() { return alpha; },
    get time() { return t; },
    config: cfg,
    /** Measurements for the accessibility check. */
    stats() {
      prune();
      return {
        pulsesStarted: total,
        pulsesInLastSecond: starts.length,
        peakAlpha: peak,
        coalesced,
        rateLimited: rejected,
      };
    },
  };
}
