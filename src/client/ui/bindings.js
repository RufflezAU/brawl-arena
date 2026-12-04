// Reading and changing key / pad bindings.
//
// `input` owns the bindings (`createInput(settings)`):
//   bindings() -> { actions, actionLabels, keys:{action:[code]}, pad:{action:[PadBinding]},
//                   labels:{action:{keys:[str],pad:[str]}}, windows }
//   PadBinding  -> { kind:'button', index } | { kind:'axis', index, dir:-1|1 }
//   remap(action, binding, mode='replace') -> boolean   (a string is a key code; an object
//                                                        without `device` is a pad binding)
//   resetBindings()
// `input` cannot express an empty binding, so clearing (and the no-input fallback) writes
// the whole set to `settings.input.bindings`, which `input` follows through `onChange`.

import { ACTION_LIST, DEFAULT_KEYS, DEFAULT_PAD } from './data.js';
import { keyLabel, padLabel } from './dom.js';

const toArr = (v) => (v == null ? [] : Array.isArray(v) ? v.filter((x) => x != null) : [v]);

/** Canonical comparison key for a binding on either device. */
function bindingKey(device, b) {
  if (b == null) return '';
  if (device === 'keys') return typeof b === 'string' ? b : (b.code || JSON.stringify(b));
  if (typeof b === 'number') return `button:${b}`;
  if (typeof b === 'string') return b.toLowerCase();
  if (typeof b === 'object') {
    if (b.kind === 'axis' || b.axis != null) {
      return `axis:${b.index ?? b.axis}:${b.dir ?? b.direction ?? 1}`;
    }
    const index = b.index ?? b.button;
    if (index != null) return `button:${index}`;
    if (b.code) return b.code;
  }
  return JSON.stringify(b);
}

function sameBinding(device, a, b) {
  return bindingKey(device, a) === bindingKey(device, b);
}

/** Normalise `bindings()` (or a stored binding set) to `{ keys, pad, labels, actionLabels }`. */
export function normalizeBindings(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const keysSrc = raw.keys || raw.keyboard || null;
  const padSrc = raw.pad || raw.gamepad || null;
  const out = { keys: {}, pad: {}, labels: raw.labels || null, actionLabels: raw.actionLabels || null };
  for (const action of ACTION_LIST) {
    if (keysSrc || padSrc) {
      out.keys[action] = toArr(keysSrc?.[action]);
      out.pad[action] = toArr(padSrc?.[action]);
    } else if (raw[action] && typeof raw[action] === 'object' && !Array.isArray(raw[action])) {
      out.keys[action] = toArr(raw[action].keys ?? raw[action].keyboard);
      out.pad[action] = toArr(raw[action].pad ?? raw[action].gamepad);
    } else {
      out.keys[action] = toArr(raw[action]);
      out.pad[action] = [];
    }
  }
  return out;
}

function defaultBindings() {
  return {
    keys: Object.fromEntries(ACTION_LIST.map((a) => [a, toArr(DEFAULT_KEYS?.[a])])),
    pad: Object.fromEntries(ACTION_LIST.map((a) => [a, toArr(DEFAULT_PAD?.[a])])),
    labels: null,
    actionLabels: null,
  };
}

/** Bindings to display: the live input module first, then the stored set, then defaults. */
export function readBindings(api, model) {
  const live = normalizeBindings(safe(() => api?.input?.bindings?.()) || safe(() => api?.bindings?.()));
  if (live) return { ...live, source: 'input' };
  const base = defaultBindings();
  const saved = normalizeBindings(model?.get()?.input?.bindings);
  if (saved) {
    for (const a of ACTION_LIST) {
      base.keys[a] = saved.keys[a];
      base.pad[a] = saved.pad[a];
    }
    return { ...base, source: 'saved' };
  }
  return { ...base, source: 'defaults' };
}

/** Display strings for one action: the input module's own labels when it provides them. */
export function labelsFor(bindings, action) {
  const fromInput = bindings.labels?.[action];
  if (fromInput) {
    return {
      keys: toArr(fromInput.keys).filter(Boolean),
      pad: toArr(fromInput.pad).filter(Boolean),
    };
  }
  return {
    keys: (bindings.keys[action] || []).map(keyLabel),
    pad: (bindings.pad[action] || []).map(padLabel),
  };
}

function safe(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

function writeBindings(model, next) {
  model?.set({ input: { bindings: next } });
}

/**
 * Bind `value` to `action` on `device` ('keys' | 'pad').
 * `value` is a KeyboardEvent.code string or a `{ kind:'button', index }` pad binding.
 * Returns { ok, cleared } — `cleared` lists actions that lost this binding to it.
 */
export function remapBinding(api, model, action, device, value) {
  const before = readBindings(api, model);
  const input = api?.input;
  if (input && typeof input.remap === 'function') {
    const candidates = device === 'keys'
      ? [value, { device: 'key', code: value }]
      : [value, { device: 'pad', binding: value }];
    for (const candidate of candidates) {
      if (safe(() => input.remap(action, candidate, 'replace')) === false) continue;
      const now = normalizeBindings(safe(() => input.bindings?.()));
      if (now && (now[device][action] || []).some((b) => sameBinding(device, b, value))) {
        const cleared = ACTION_LIST.filter((other) => other !== action
          && (before[device][other] || []).some((b) => sameBinding(device, b, value))
          && !(now[device][other] || []).some((b) => sameBinding(device, b, value)));
        return { ok: true, cleared };
      }
    }
  }

  // No input module, or it refused: write the whole set; `input` follows settings.
  const next = { keys: { ...before.keys }, pad: { ...before.pad } };
  next[device][action] = [value];
  const cleared = [];
  for (const other of ACTION_LIST) {
    if (other === action) continue;
    const list = next[device][other] || [];
    const kept = list.filter((b) => !sameBinding(device, b, value));
    if (kept.length !== list.length) {
      next[device][other] = kept;
      cleared.push(other);
    }
  }
  writeBindings(model, next);
  const now = readBindings(api, model);
  return { ok: (now[device][action] || []).some((b) => sameBinding(device, b, value)), cleared };
}

export function clearBinding(api, model, action, device) {
  const before = readBindings(api, model);
  const next = { keys: { ...before.keys }, pad: { ...before.pad } };
  next[device][action] = [];
  writeBindings(model, next);
  return true;
}

export function resetBindings(api, model) {
  const input = api?.input;
  if (input && typeof input.resetBindings === 'function' && safe(() => input.resetBindings()) !== false) {
    return true;
  }
  writeBindings(model, defaultBindings());
  return true;
}

export function keysFor(api, model, action) {
  return readBindings(api, model).keys[action] || [];
}

export function menuKeys(api, model) {
  return keysFor(api, model, 'menu');
}

export function muteKeys(api, model) {
  return keysFor(api, model, 'mute');
}

export function rematchKeys(api, model) {
  return keysFor(api, model, 'rematch');
}
