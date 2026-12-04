export const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'menu', 'mute', 'rematch'];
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
export const DEFAULT_PAD = {
  left: [{ axis: 0, dir: -1 }, { button: 14 }],
  right: [{ axis: 0, dir: 1 }, { button: 15 }],
  up: [{ axis: 1, dir: -1 }, { button: 12 }],
  down: [{ axis: 1, dir: 1 }, { button: 13 }],
  jump: [{ button: 1 }],
  attack: [{ button: 0 }],
  special: [{ button: 2 }, { button: 3 }],
};
