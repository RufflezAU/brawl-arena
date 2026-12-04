// Input frames. The caller latches edges between ticks; the simulation only reads them.
//
// InputFrame = { mx, my, jump, attack, special,
//                jumpPressed, attackPressed, specialPressed, specialReleased }
// `mx`/`my` are -1..1 with y up, the rest are booleans.

export const NO_INPUT = Object.freeze({
  mx: 0,
  my: 0,
  jump: false,
  attack: false,
  special: false,
  jumpPressed: false,
  attackPressed: false,
  specialPressed: false,
  specialReleased: false,
});

function clampAxis(v) {
  if (v > 1) return 1;
  if (v < -1) return -1;
  return v === v ? v : 0;
}

/**
 * Build a complete InputFrame from a raw reading.
 *
 * `mx`/`my` are clamped to [-1, 1]. Each edge is taken from `raw` when that field is
 * present, and otherwise derived from `prev` (the previous frame's held state), so a caller
 * may either latch its own edges or hand over held booleans plus the previous frame.
 */
export function makeInput(raw, prev = NO_INPUT) {
  const jump = !!raw.jump;
  const attack = !!raw.attack;
  const special = !!raw.special;
  return {
    mx: clampAxis(raw.mx),
    my: clampAxis(raw.my),
    jump,
    attack,
    special,
    jumpPressed: raw.jumpPressed === undefined ? (jump && !prev.jump) : !!raw.jumpPressed,
    attackPressed: raw.attackPressed === undefined ? (attack && !prev.attack) : !!raw.attackPressed,
    specialPressed: raw.specialPressed === undefined ? (special && !prev.special) : !!raw.specialPressed,
    specialReleased: raw.specialReleased === undefined ? (!special && prev.special) : !!raw.specialReleased,
  };
}
