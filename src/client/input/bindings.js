// Binding model for the input module: pure data, no DOM.
//
// A binding set is { keys: { action: [KeyboardEvent.code] },
//                    pad:  { action: [PadBinding] } }
// PadBinding is { kind:'button', index } or { kind:'axis', index, dir:-1|1 }.
//
// Directional actions ('left','right','up','down') feed the aim axes; 'up' is the
// launcher aim and is deliberately separate from 'jump' so an up-attack never depends
// on a jump edge.

export const FALLBACK_ACTIONS = [
  'left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'menu', 'mute', 'rematch',
];

// Source controls from the design reference. W / Up / Space jump; W / Up also aim up.
export const FALLBACK_KEYS = {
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

// Reference gamepad preset on the standard Xbox layout: stick or D-pad moves,
// A attacks, X (or Y, as in the reference) is special, B jumps. Start opens the menu
// so a pad-only player can pause; the reference had no pad menu, so this is additive.
export const FALLBACK_PAD = {
  left: [{ kind: 'axis', index: 0, dir: -1 }, { kind: 'button', index: 14 }],
  right: [{ kind: 'axis', index: 0, dir: 1 }, { kind: 'button', index: 15 }],
  up: [{ kind: 'axis', index: 1, dir: -1 }, { kind: 'button', index: 12 }],
  down: [{ kind: 'axis', index: 1, dir: 1 }, { kind: 'button', index: 13 }],
  jump: [{ kind: 'button', index: 1 }],
  attack: [{ kind: 'button', index: 0 }],
  special: [{ kind: 'button', index: 2 }, { kind: 'button', index: 3 }],
  menu: [{ kind: 'button', index: 9 }],
  mute: [],
  rematch: [],
};

export const PAD_BUTTON_NAMES = {
  0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT',
  8: 'Back', 9: 'Start', 10: 'LS', 11: 'RS',
  12: 'D-Pad ↑', 13: 'D-Pad ↓', 14: 'D-Pad ←', 15: 'D-Pad →', 16: 'Home',
};

const PAD_NAME_TO_INDEX = new Map(
  Object.entries(PAD_BUTTON_NAMES).map(([i, n]) => [n.toLowerCase().replace(/[^a-z0-9]/g, ''), Number(i)]),
);
PAD_NAME_TO_INDEX.set('dpadup', 12).set('dpaddown', 13).set('dpadleft', 14).set('dpadright', 15);

const AXIS_ALIASES = new Map([
  ['stickleft', { index: 0, dir: -1 }], ['stickright', { index: 0, dir: 1 }],
  ['stickup', { index: 1, dir: -1 }], ['stickdown', { index: 1, dir: 1 }],
]);

const KEY_LABELS = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Space: 'Space', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab', Backspace: 'Bksp',
  Period: '.', Slash: '/', Comma: ',', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
  ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift', ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl',
  AltLeft: 'L-Alt', AltRight: 'R-Alt', CapsLock: 'Caps', Delete: 'Del',
};

export function describeKey(code) {
  if (typeof code !== 'string' || !code) return '';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3);
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num${code.slice(6)}`;
  return code;
}

export function describePad(binding, labels) {
  if (!binding) return '';
  if (binding.kind === 'axis') {
    const name = labels?.axes?.[binding.index];
    if (name) return `${name} ${binding.dir < 0 ? '−' : '+'}`;
    if (binding.index === 0) return binding.dir < 0 ? 'Stick ←' : 'Stick →';
    if (binding.index === 1) return binding.dir < 0 ? 'Stick ↑' : 'Stick ↓';
    return `Axis ${binding.index}${binding.dir < 0 ? '−' : '+'}`;
  }
  return labels?.buttons?.[binding.index] ?? PAD_BUTTON_NAMES[binding.index] ?? `Button ${binding.index}`;
}

function padBindingFrom(value) {
  if (value == null) return null;
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 0 ? { kind: 'button', index: value } : null;
  }
  if (typeof value === 'string') {
    const key = value.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (AXIS_ALIASES.has(key)) return { kind: 'axis', ...AXIS_ALIASES.get(key) };
    if (PAD_NAME_TO_INDEX.has(key)) return { kind: 'button', index: PAD_NAME_TO_INDEX.get(key) };
    return null;
  }
  if (typeof value !== 'object') return null;
  // `{ index, dir }` and `{ index, dir, threshold }` are axis bindings; `{ index }` /
  // `{ button }` / `{ kind:'button' }` are buttons.
  const isAxis = value.kind === 'axis' || value.axis != null || value.dir != null
    || value.direction != null || value.threshold != null;
  if (isAxis) {
    const index = Number(value.index ?? value.axis);
    const dir = Number(value.dir ?? value.direction ?? 1);
    if (!Number.isInteger(index) || index < 0 || (dir !== 1 && dir !== -1)) return null;
    const threshold = Number(value.threshold);
    return Number.isFinite(threshold) && threshold > 0 && threshold < 1
      ? { kind: 'axis', index, dir, threshold }
      : { kind: 'axis', index, dir };
  }
  const index = Number(value.index ?? value.button);
  if (!Number.isInteger(index) || index < 0) return null;
  return { kind: 'button', index };
}

/**
 * Read a pad binding list in any of the shapes in play: the data module's
 * `{ buttons:[…], axes:[{index,dir,threshold}] }`, a plain array, or one binding.
 */
export function padListFrom(raw) {
  const items = [];
  if (raw == null) return items;
  if (Array.isArray(raw)) items.push(...raw);
  else if (typeof raw === 'object' && (Array.isArray(raw.buttons) || Array.isArray(raw.axes))) {
    items.push(...(raw.buttons ?? []), ...(raw.axes ?? []));
  } else items.push(raw);
  const out = [];
  for (const item of items) {
    const b = padBindingFrom(item);
    if (b && !out.some((x) => samePadBinding(x, b))) out.push(b);
  }
  return out;
}

function samePadBinding(a, b) {
  return a.kind === b.kind && a.index === b.index && (a.kind === 'button' || a.dir === b.dir);
}

function padKey(binding) {
  return binding.kind === 'button' ? `b${binding.index}` : `a${binding.index}:${binding.dir}`;
}

/** Merge a partial binding set over a base, dropping invalid and duplicate entries. */
export function normaliseBindings(partial, base) {
  const out = cloneBindings(base);
  if (!partial || typeof partial !== 'object') return out;
  for (const action of Object.keys(out.keys)) {
    const keys = partial.keys?.[action];
    if (Array.isArray(keys)) out.keys[action] = dedupe(keys.filter((k) => typeof k === 'string' && k));
    const pad = partial.pad?.[action];
    if (pad != null) out.pad[action] = padListFrom(pad);
  }
  return out;
}

function dedupe(list) {
  const out = [];
  for (const item of list) if (!out.includes(item)) out.push(item);
  return out;
}

export function cloneBindings(b) {
  const keys = {};
  const pad = {};
  for (const action of Object.keys(b.keys)) {
    keys[action] = b.keys[action].slice();
    pad[action] = b.pad[action].map((x) => ({ ...x }));
  }
  return { keys, pad };
}

/**
 * Default binding set for a list of actions, tolerant of data-module gaps.
 * `jumpAlso` is the data module's extra jump sources (D-pad up, stick up) — the same
 * physical inputs as `up`, kept here so remapping `up` cannot move the jump.
 */
export function defaultBindings(actions, keys, pad, jumpAlso) {
  const list = Array.isArray(actions) && actions.length ? actions : FALLBACK_ACTIONS;
  const out = { keys: {}, pad: {} };
  for (const action of list) {
    out.keys[action] = dedupe((keys?.[action] ?? FALLBACK_KEYS[action] ?? []).filter((k) => typeof k === 'string'));
    const raw = pad?.[action] ?? FALLBACK_PAD[action] ?? [];
    const bindings = padListFrom(raw);
    if (action === 'jump' && jumpAlso) {
      for (const b of padListFrom(jumpAlso)) {
        if (!bindings.some((x) => samePadBinding(x, b))) bindings.push(b);
      }
    }
    out.pad[action] = bindings;
  }
  return out;
}

/**
 * Take a binding for `action` from a remap request. A request may name a device
 * explicitly ({ device:'key'|'pad', ... }) or be inferred from its shape:
 * a code string is a key, a number / {button} / {axis,dir} is a pad binding.
 * `mode` 'replace' (default) swaps the device's list for that action, 'add' appends.
 * Returns null when the request cannot be understood.
 */
export function applyRemap(bindings, action, request, mode = 'replace') {
  if (!bindings.keys[action] || request == null) return null;
  let device = null;
  let value = request;
  if (typeof request === 'object' && !Array.isArray(request) && request.device) {
    device = request.device === 'pad' ? 'pad' : request.device === 'key' ? 'key' : null;
    if (!device) return null;
    value = request.binding ?? request.code ?? request.button ?? request;
    if (device === 'key' && typeof value !== 'string') return null;
    if (device === 'pad' && typeof value === 'string' && !PAD_NAME_TO_INDEX.has(
      value.toLowerCase().replace(/[^a-z0-9]/g, '')) && !AXIS_ALIASES.has(
      value.toLowerCase().replace(/[^a-z0-9]/g, ''))) return null;
  }
  if (device == null) device = typeof request === 'string' ? 'key' : 'pad';

  if (device === 'key') {
    const codes = (Array.isArray(value) ? value : [value]).filter((k) => typeof k === 'string' && k);
    if (!codes.length) return null;
    const next = mode === 'add' ? dedupe([...bindings.keys[action], ...codes]) : dedupe(codes);
    bindings.keys[action] = next;
    // A code belongs to one action only: steal it from anywhere else.
    for (const other of Object.keys(bindings.keys)) {
      if (other === action) continue;
      bindings.keys[other] = bindings.keys[other].filter((k) => !next.includes(k));
    }
    return bindings;
  }

  const list = padListFrom(value);
  if (!list.length) return null;
  bindings.pad[action] = mode === 'add'
    ? list.reduce((acc, b) => (acc.some((x) => samePadBinding(x, b)) ? acc : [...acc, b]), bindings.pad[action])
    : list;
  for (const other of Object.keys(bindings.pad)) {
    if (other === action) continue;
    const taken = new Set(bindings.pad[action].map(padKey));
    bindings.pad[other] = bindings.pad[other].filter((b) => !taken.has(padKey(b)));
  }
  return bindings;
}

export function labelBindings(bindings, labels) {
  const out = {};
  for (const action of Object.keys(bindings.keys)) {
    out[action] = {
      keys: bindings.keys[action].map(describeKey),
      pad: bindings.pad[action].map((b) => describePad(b, labels)),
    };
  }
  return out;
}
