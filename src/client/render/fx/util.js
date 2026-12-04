// Small presentation helpers shared by the fx modules. No simulation state is read or
// written here; everything is deterministic given the presentation rng.

/** xorshift32 presentation rng; accepts a caller-supplied rng function. */
export function makeRng(src) {
  if (typeof src === 'function') return src;
  let s = (typeof src === 'number' ? src : 0x9e3779b9) >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17; s >>>= 0;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

function srgbToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

/**
 * Writes linear-light r,g,b (0..1) for a colour given as 0xRRGGBB or '#rgb'/'#rrggbb'
 * into `out` (length >= 3). Never allocates. Unparseable input falls back.
 */
export function colorOf(c, out, fallback = 0xffffff) {
  let v = fallback;
  if (typeof c === 'number' && Number.isFinite(c)) {
    v = c;
  } else if (typeof c === 'string') {
    const s = c.trim();
    if (s.charCodeAt(0) === 35 /* # */) {
      const h = s.slice(1);
      const parsed = h.length === 3
        ? parseInt(h[0] + h[0] + h[1] + h[1] + h[2] + h[2], 16)
        : parseInt(h.slice(0, 6), 16);
      if (Number.isFinite(parsed)) v = parsed;
    }
  }
  out[0] = srgbToLinear(((v >> 16) & 255) / 255);
  out[1] = srgbToLinear(((v >> 8) & 255) / 255);
  out[2] = srgbToLinear((v & 255) / 255);
  return out;
}

export const ITEM_COLORS = {
  heal: 0x7dff9a,
  bat: 0xffd08a,
  hammer: 0xffb347,
  blaster: 0x7df9ff,
  gun: 0x7df9ff,
  bomb: 0xff7a3c,
};

export const WHITE = 0xffffff;

/** Clamp helper (kept local so fx modules stay dependency-free). */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
