// FALLBACK INPUT — used only while `src/client/input/**` (owned by `input`) is absent. Keyboard
// plus the reference Xbox pad preset, tap latching between polls, and `pollUi()` for the three
// menu actions that `ui` owns (menu / mute / rematch are never part of a simulation frame).

import { DEFAULT_KEYS, DEFAULT_PAD, ACTIONS, TUNING } from './data.js';

const DEADZONE = 0.25;

function cloneBindings() {
  return {
    actions: ACTIONS.slice(),
    keys: JSON.parse(JSON.stringify(DEFAULT_KEYS)),
    pad: JSON.parse(JSON.stringify(DEFAULT_PAD)),
    labels: {},
    windows: { jumpBuffer: TUNING.jumpBufferTicks, lateJumpGrace: TUNING.lateJumpGrace },
  };
}

export function createInput(settings) {
  const keys = new Set();
  const tap = { jump: false, attack: false, special: false };
  const uiPressed = { menu: false, mute: false, rematch: false };
  const listeners = new Set();
  let prev = { jump: false, attack: false, special: false };
  let bindings = cloneBindings();
  try {
    const saved = settings && (settings.input ? settings.input.bindings : null);
    if (saved && saved.keys) bindings = { ...bindings, ...saved };
  } catch { /* keep defaults */ }

  const actionOf = (code) => {
    for (const [action, codes] of Object.entries(bindings.keys)) if (codes.includes(code)) return action;
    return null;
  };

  function onKeyDown(e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const action = actionOf(e.code);
    if (action) {
      if (!keys.has(e.code)) {
        if (action === 'jump') tap.jump = true;
        else if (action === 'attack') tap.attack = true;
        else if (action === 'special') tap.special = true;
        else if (action in uiPressed) uiPressed[action] = true;
      }
      keys.add(e.code);
      if (/Arrow|Space/.test(e.code)) e.preventDefault();
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }
  function clearAll() {
    keys.clear();
    tap.jump = tap.attack = tap.special = false;
    prev = { jump: false, attack: false, special: false };
  }
  const onBlur = () => clearAll();
  const onVisibility = () => { if (document.hidden) clearAll(); };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('gamepaddisconnected', clearAll);

  const keyDown = (action) => (bindings.keys[action] || []).some((c) => keys.has(c));

  function pads() {
    try { return [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch { return []; }
  }

  function padState(g) {
    const out = {};
    for (const [action, list] of Object.entries(bindings.pad)) {
      let on = false;
      for (const b of list || []) {
        if (b.kind === 'button' && g.buttons[b.index] && g.buttons[b.index].pressed) on = true;
        else if (b.kind === 'axis' && Math.abs(g.axes[b.index] || 0) > 0.5 && Math.sign(g.axes[b.index]) === b.dir) on = true;
      }
      out[action] = on;
    }
    return out;
  }

  function poll() {
    const g = pads()[0];
    const pad = g ? padState(g) : {};
    let mx = (keyDown('right') || pad.right ? 1 : 0) - (keyDown('left') || pad.left ? 1 : 0);
    let my = (keyDown('up') || pad.up ? 1 : 0) - (keyDown('down') || pad.down ? 1 : 0);
    if (mx === 0 && g) {
      const ax = g.axes[0] || 0;
      if (Math.abs(ax) > DEADZONE) mx = Math.sign(ax) * Math.min(1, (Math.abs(ax) - DEADZONE) / (1 - DEADZONE));
    }
    const jump = keyDown('jump') || !!pad.jump;
    const attack = keyDown('attack') || !!pad.attack;
    const special = keyDown('special') || !!pad.special;
    const frame = {
      mx, my, jump, attack, special,
      jumpPressed: tap.jump || (jump && !prev.jump),
      attackPressed: tap.attack || (attack && !prev.attack),
      specialPressed: tap.special || (special && !prev.special),
      specialReleased: !special && prev.special,
    };
    tap.jump = tap.attack = tap.special = false;
    prev = { jump, attack, special };
    return frame;
  }

  function pollUi() {
    const out = { menu: uiPressed.menu, mute: uiPressed.mute, rematch: uiPressed.rematch };
    uiPressed.menu = uiPressed.mute = uiPressed.rematch = false;
    return out;
  }

  function persist() {
    for (const fn of listeners) { try { fn({ type: 'bindings' }); } catch { /* ignore */ } }
    if (!settings) return;
    if (typeof settings.setInputBindings === 'function') settings.setInputBindings(bindings);
    else if (typeof settings.set === 'function') settings.set('input.bindings', bindings);
  }

  function remap(action, binding, mode = 'replace') {
    if (!bindings.actions.includes(action)) return false;
    const isPad = typeof binding === 'object' && binding !== null && (binding.kind || binding.device === 'pad');
    const target = isPad ? bindings.pad : bindings.keys;
    const list = target[action] || (target[action] = []);
    const value = isPad
      ? (binding.kind ? binding : { kind: 'button', index: Number(binding.index ?? binding.button ?? 0) })
      : String(binding);
    // steal from any other action
    for (const [other, codes] of Object.entries(target)) {
      if (other === action) continue;
      const i = codes.findIndex((c) => JSON.stringify(c) === JSON.stringify(value));
      if (i >= 0) codes.splice(i, 1);
    }
    if (mode === 'add') { if (!list.some((c) => JSON.stringify(c) === JSON.stringify(value))) list.push(value); }
    else target[action] = [value];
    persist();
    return true;
  }

  return {
    poll,
    pollUi,
    bindings: () => bindings,
    remap,
    resetBindings() { bindings = cloneBindings(); persist(); },
    reset: clearAll,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    isPadConnected: () => pads().length > 0,
    windows: bindings.windows,
    dispose() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('gamepaddisconnected', clearAll);
    },
  };
}
