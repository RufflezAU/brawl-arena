// Settings model. Prefers shell's `api.settings` store; falls back to localStorage so
// the UI is usable (and testable) on its own.

const STORAGE_KEY = 'brawl.settings.v1';

export const DEFAULT_SETTINGS = Object.freeze({
  profile: { name: '' },
  graphics: { tier: 'auto', pixelRatioCap: 2, shadows: false, bloom: true },
  audio: { music: 0.6, sfx: 0.8, muted: false },
  accessibility: { reducedMotion: null, screenShake: true, flashes: true },
  last: { fighterId: null, stageId: null, stocks: 3, botLevel: 2 },
  input: { bindings: null },
  debug: { practiceOverlay: false },
});

export const GRAPHICS_TIERS = ['auto', 'low', 'medium', 'high', 'ultra'];
export const PIXEL_RATIO_CAPS = [1, 1.5, 2];

function prefersReducedMotion() {
  try {
    return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

function deepMerge(base, patch) {
  const out = Array.isArray(base) ? base.slice() : { ...base };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base && typeof base[k] === 'object') {
      out[k] = deepMerge(base[k], v);
    } else if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

function readStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeStorage(settings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch { /* private mode / quota: settings simply do not persist */ }
}

export function createSettingsModel(api) {
  const store = api && api.settings;
  const listeners = new Set();
  let current = deepMerge(DEFAULT_SETTINGS, (store && safeGet(store)) || readStorage() || {});

  function safeGet(s) {
    try {
      return s.get();
    } catch {
      return null;
    }
  }

  // First load: honour the browser's reduced-motion preference instead of guessing.
  let reducedSource = 'saved';
  if (typeof current.accessibility.reducedMotion !== 'boolean') {
    current.accessibility.reducedMotion = prefersReducedMotion();
    reducedSource = 'browser';
  }

  function get() {
    return current;
  }

  function notify(changed) {
    for (const fn of listeners) {
      try {
        fn(current, changed);
      } catch (err) {
        console.error('[ui] settings listener failed', err);
      }
    }
  }

  function set(patch) {
    const before = JSON.stringify(current);
    current = deepMerge(current, patch);
    const changed = diffPaths(JSON.parse(before), current);
    if (!changed.length) return current;
    if (store && typeof store.set === 'function') {
      try {
        store.set(patch);
      } catch (err) {
        console.warn('[ui] api.settings.set failed, persisting locally', err);
        writeStorage(current);
      }
    } else {
      writeStorage(current);
    }
    notify(changed);
    return current;
  }

  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  if (store && typeof store.onChange === 'function') {
    try {
      store.onChange((next) => {
        if (!next) return;
        const merged = deepMerge(DEFAULT_SETTINGS, next);
        const changed = diffPaths(current, merged);
        if (!changed.length) return;
        current = merged;
        notify(changed);
      });
    } catch { /* store is optional */ }
  }

  return {
    get,
    set,
    onChange,
    reducedMotionSource: () => reducedSource,
    storageKey: STORAGE_KEY,
  };
}

function diffPaths(a, b, prefix = '', out = []) {
  for (const key of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
    const path = prefix ? `${prefix}.${key}` : key;
    const av = a?.[key];
    const bv = b?.[key];
    if (av && bv && typeof av === 'object' && typeof bv === 'object') diffPaths(av, bv, path, out);
    else if (JSON.stringify(av) !== JSON.stringify(bv)) out.push(path);
  }
  return out;
}
