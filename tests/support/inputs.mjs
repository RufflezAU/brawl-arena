// Deterministic input-script helpers for the simulation tests.
//
// Tests never use Math.random: every scripted input comes from the tiny LCG below, so a failing
// test can be replayed exactly. Frames are built with explicit latched edges (the simulation only
// reads them), which keeps the tests independent of whether `makeInput` derives edges itself.

/** Small deterministic PRNG (64-bit LCG, Park-Miller style) used only by tests. */
export function lcg(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * A latch that turns held buttons into pressed/released edges exactly like a caller between ticks:
 * `pressed` is true on the first tick a button is held, `released` on the first tick it is not.
 */
export function latcher() {
  const prev = { jump: false, attack: false, special: false };
  return (held) => {
    const frame = {
      mx: held.mx ?? 0,
      my: held.my ?? 0,
      jump: !!held.jump,
      attack: !!held.attack,
      special: !!held.special,
      jumpPressed: !!held.jump && !prev.jump,
      attackPressed: !!held.attack && !prev.attack,
      specialPressed: !!held.special && !prev.special,
      specialReleased: !held.special && prev.special,
    };
    prev.jump = frame.jump;
    prev.attack = frame.attack;
    prev.special = frame.special;
    return frame;
  };
}

/** A neutral held state. */
export const IDLE = Object.freeze({ mx: 0, my: 0, jump: false, attack: false, special: false });

/**
 * Generate a per-slot input script: an array of held states, one per tick.
 * Segments are chosen by the seeded PRNG so a script is reproducible from its seed.
 *
 * @param {number} seed
 * @param {number} ticks
 * @param {{up:number, down:number}} aimSign +1 when my=+1 means up, -1 when my=-1 means up
 * @param {number} slots how many independent slot scripts to produce
 */
export function randomScript(seed, ticks, aimSign = { up: 1, down: -1 }, slots = 1) {
  const rand = lcg(seed);
  const out = [];
  for (let s = 0; s < slots; s++) {
    const script = [];
    let held = { ...IDLE };
    let left = 0;
    for (let t = 0; t < ticks; t++) {
      if (left <= 0) {
        left = 4 + Math.floor(rand() * 30);
        const r = rand();
        held = {
          mx: r < 0.35 ? -1 : r < 0.7 ? 1 : 0,
          my: rand() < 0.2 ? aimSign.up : rand() < 0.15 ? aimSign.down : 0,
          jump: rand() < 0.3,
          attack: rand() < 0.35,
          special: rand() < 0.25,
        };
      }
      left--;
      script.push({ ...held });
    }
    out.push(script);
  }
  return out;
}

/** Turn a held-state script into edge-latched frames. */
export function toFrames(script) {
  const latch = latcher();
  return script.map((h) => latch(h));
}

/** Hold `held` for `ticks` ticks and return the edge-latched frames. */
export function hold(held, ticks) {
  return toFrames(Array.from({ length: ticks }, () => held));
}
