// Seeded gameplay randomness. The whole generator state is the single uint32 `state.rng`,
// so a snapshot carries it and a replay reproduces every roll.

/** Advance `state.rng` and return a float in [0, 1). mulberry32. */
export function nextRandom(state) {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
