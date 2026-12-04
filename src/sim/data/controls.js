// src/sim/data/controls.js
// Action list and default bindings, from the design reference Brawl_Arena_Online.html
// (`read()` for keyboard and gamepad, and the `keydown` handler for menu/mute/rematch).
//
// Keyboard codes are `KeyboardEvent.code` strings. Pad bindings use the standard Xbox
// Gamepad API mapping: button 0 A, 1 B, 2 X, 3 Y, 8 View, 9 Menu, 12-15 D-pad up/down/left/
// right, axes 0 and 1 the left stick.
//
// The reference derives up-aim and jump from the same key (`K.KeyW || K.ArrowUp`), which is
// why `up` and `jump` share `KeyW` and `ArrowUp` here while `jump` additionally has `Space`.
// Directional attacks must come from the `up`/`down` aim independently of the jump edge.
//
// Pure data: no functions, no imports, no randomness.

export const ACTIONS = [
  'left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'menu', 'mute', 'rematch',
];

// Labels for the remap screen.
export const ACTION_LABELS = {
  left: 'Move left',
  right: 'Move right',
  up: 'Aim up',
  down: 'Aim down / drop through',
  jump: 'Jump',
  attack: 'Attack',
  special: 'Special (hold to charge)',
  menu: 'Menu',
  mute: 'Mute',
  rematch: 'Quick rematch',
};

// ref read(): `l: K.KeyA || K.ArrowLeft`, `r: K.KeyD || K.ArrowRight`,
// `u: K.KeyW || K.ArrowUp || K.Space`, `d: K.KeyS || K.ArrowDown`,
// `a: K.KeyF || K.Period`, `b: K.KeyG || K.Slash`; ref keydown: Escape menu, KeyM mute,
// Enter rematch.
export const DEFAULT_KEYS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['KeyW', 'ArrowUp', 'Space'],
  attack: ['KeyF', 'Period'],
  special: ['KeyG', 'Slash'],
  menu: ['Escape'],
  mute: ['KeyM'],
  rematch: ['Enter'],
};

// ref read(): `ax < -.4 || B(14)`, `ax > .4 || B(15)`, `ay < -.6 || B(12) || B(1)`,
// `ay > .6 || B(13)`, `a: B(0)`, `b: B(2) || B(3)`.
// Each action lists its buttons and its stick directions; `dir` is the sign of the axis
// value that counts as held and `threshold` is the reference's dead zone.
export const DEFAULT_PAD = {
  left: { buttons: [14], axes: [{ index: 0, dir: -1, threshold: 0.4 }] },
  right: { buttons: [15], axes: [{ index: 0, dir: 1, threshold: 0.4 }] },
  up: { buttons: [12], axes: [{ index: 1, dir: -1, threshold: 0.6 }] },
  down: { buttons: [13], axes: [{ index: 1, dir: 1, threshold: 0.6 }] },
  jump: { buttons: [1], axes: [] }, // B, plus the reference's D-pad up and stick up on jump
  attack: { buttons: [0], axes: [] }, // A
  special: { buttons: [2, 3], axes: [] }, // X, and Y as the reference also binds it
  menu: { buttons: [9], axes: [] }, // TUNED: the reference has no pad menu; Start is standard
  mute: { buttons: [], axes: [] }, // TUNED: unbound on the pad, reachable from the menu
  rematch: { buttons: [8], axes: [] }, // TUNED: the reference has no pad rematch; View is free
};

// ref read(): jump is also `B(12)` (D-pad up) and `ay < -.6` (stick up), the same physical
// inputs as `up`. Kept separate here so a remap of `up` cannot silently move the jump.
export const PAD_JUMP_ALSO = {
  buttons: [12],
  axes: [{ index: 1, dir: -1, threshold: 0.6 }],
};

// Standard Xbox labels, for showing the active bindings.
export const PAD_BUTTON_LABELS = {
  0: 'A',
  1: 'B',
  2: 'X',
  3: 'Y',
  4: 'LB',
  5: 'RB',
  6: 'LT',
  7: 'RT',
  8: 'View',
  9: 'Menu',
  10: 'L3',
  11: 'R3',
  12: 'D-pad Up',
  13: 'D-pad Down',
  14: 'D-pad Left',
  15: 'D-pad Right',
};

export const PAD_AXIS_LABELS = {
  0: 'Left stick X',
  1: 'Left stick Y',
  2: 'Right stick X',
  3: 'Right stick Y',
};
