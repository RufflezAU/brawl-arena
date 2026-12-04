// Persistent settings. One object, deep-merged in place so every consumer can hold a reference
// to a section (`settings.audio`, `settings.graphics`, ...) and still see updates.
//
// Key names are the ones `ui` publishes (#21) and `audio` / `input` read:
//   graphics{tier,pixelRatioCap,bloom}  audio{music,sfx,muted}
//   accessibility{reducedMotion,screenShake,flashes}  profile{name}
//   last{fighterId,stageId,stocks,botLevel}  input{bindings}

const KEY = 'brawl.settings.v1';

function prefersReducedMotion() {
  try { return !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

function defaults() {
  return {
    // Dynamic shadows are not offered: measured against a real caster they change 0 pixels on the
    // baked, unlit stages (see docs/VERIFICATION.md §4). `measureShadows()` stays as the diagnostic.
    graphics: { tier: 'auto', pixelRatioCap: 2, bloom: true },
    audio: { music: 0.6, sfx: 0.8, muted: false },
    accessibility: { reducedMotion: prefersReducedMotion(), screenShake: true, flashes: true },
    profile: { name: '' },
    last: { fighterId: 'blaze', stageId: 'plains', stocks: 3, botLevel: 2 },
    input: { bindings: null },
    debug: { overlay: false },
  };
}

function isPlain(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function merge(target, patch) {
  const changed = [];
  for (const [k, v] of Object.entries(patch || {})) {
    if (isPlain(v) && isPlain(target[k])) {
      changed.push(...merge(target[k], v).map((p) => k + '.' + p));
    } else if (target[k] !== v) {
      target[k] = v;
      changed.push(k);
    }
  }
  return changed;
}

function setPath(target, path, value) {
  const parts = String(path).split('.');
  let node = target;
  for (let i = 0; i < parts.length - 1; i++) {
    if (!isPlain(node[parts[i]])) node[parts[i]] = {};
    node = node[parts[i]];
  }
  const last = parts[parts.length - 1];
  const before = node[last];
  node[last] = value;
  return before !== value ? [parts.join('.')] : [];
}

export function createSettings() {
  const state = defaults();
  const listeners = new Set();
  let storageOk = true;

  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw) merge(state, JSON.parse(raw));
  } catch {
    storageOk = false;
  }
  // `graphics.shadows` was removed after measuring that it changes no pixels on the baked stages
  // (#169); drop the key a browser may still have stored so the schema stays what it says.
  if (state.graphics && 'shadows' in state.graphics) {
    delete state.graphics.shadows;
    persist();
  }

  function persist() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      storageOk = false;
    }
  }

  function notify(changed) {
    for (const fn of listeners) {
      try { fn(state, changed); } catch (err) { console.warn('[settings] listener failed', err); }
    }
  }

  const api = {
    get: () => state,
    /** `set(patchObject)` or `set('a.b', value)`. Deep-merges, persists, notifies. */
    set(patch, value) {
      const changed = typeof patch === 'string' ? setPath(state, patch, value) : merge(state, patch);
      if (changed.length) { persist(); notify(changed); }
      return changed;
    },
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reset() {
      const fresh = defaults();
      const changed = merge(state, fresh);
      persist();
      notify(changed);
    },
    setInputBindings(bindings) {
      return api.set('input.bindings', bindings || null);
    },
    get storageOk() { return storageOk; },
    key: KEY,
  };

  // Live section handles, so `settings.audio.muted` style reads work directly.
  for (const section of Object.keys(state)) {
    Object.defineProperty(api, section, { get: () => state[section], enumerable: true });
  }
  return api;
}
