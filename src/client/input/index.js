// createInput(settings) -> { poll(), bindings(), remap(), reset(), onChange(), isPadConnected() }
//
// One input surface for keyboard and gamepad, polled once per simulation tick.
//
// Feel rules implemented here (the simulation owns everything else):
//  * Tap latching: a press that starts and ends between two polls still produces one
//    held tick plus its pressed edge, so a tap is never lost. Pads are sampled on every
//    animation frame as well as on every poll for the same reason.
//  * Pressed edges are distinct from held state, per action, and never repeat while held.
//  * Aim ('up' / 'down') is reported through `my` from held or latched aim bindings and
//    is independent of the jump edge, so Up + Attack always aims up even when the same
//    key is also bound to jump.
//  * Jump presses carry `jumpSeq` / `jumpAge` so `simcore` can apply the jump buffer and
//    the late-jump grace window without a second copy of the jump logic (see jumpWindow.js).
//  * Stuck inputs are cleared on window blur, on tab hide and on gamepad disconnect.
//
// InputFrame (the contract's fields, plus press bookkeeping for the simulation):
//   { mx:-1..1, my:-1..1, jump, attack, special,
//     jumpPressed, attackPressed, specialPressed, specialReleased,
//     jumpSeq, jumpAge, attackSeq, attackAge, specialSeq, specialAge }
// `my` is +1 for up. The extra fields are plain JSON and are ignored by the simulation
// unless `simcore` opts into them. `menu` / `mute` / `rematch` are UI actions and are
// read with `pollUi()`, never from the frame.

import * as controlsData from '../../sim/data/controls.js';
import * as tuningData from '../../sim/data/tuning.js';
import {
  FALLBACK_ACTIONS,
  applyRemap,
  cloneBindings,
  defaultBindings,
  labelBindings,
  normaliseBindings,
} from './bindings.js';

export { jumpBuffered, jumpFresh, lateJumpGraceOpen, attackBuffered } from './jumpWindow.js';
export { describeKey, describePad } from './bindings.js';

/** Stick travel below this contributes nothing to the analog axes. */
export const AXIS_DEADZONE = 0.25;
/** Stick travel above this counts as holding a direction (and latches a press). */
export const AXIS_PRESS = 0.5;

const SCROLL_CODES = /^(Arrow|Space)/;

/**
 * Actions that belong to the shell UI, not to the simulation. They stay in `bindings()`
 * so the settings screen can show and remap them, but `poll()` never reports them;
 * `pollUi()` hands their pressed edges to whoever owns the screens.
 */
export const UI_ACTIONS = new Set(['menu', 'mute', 'rematch']);

// TUNED: fallbacks used only if `data` has not defined the windows yet; 4 ticks (~66 ms)
// of jump buffer and 3 ticks (50 ms) of late-jump grace match the reference's instant
// jump feel without letting a walk-off turn into a free aerial.
const FALLBACK_JUMP_BUFFER = 4;
const FALLBACK_LATE_JUMP_GRACE = 3;

function resolveEnv(env) {
  const e = env || {};
  const win = e.window ?? (typeof window !== 'undefined' ? window : null);
  // Bound on purpose: calling a detached `requestAnimationFrame` throws in browsers.
  const raf = e.requestAnimationFrame
    ?? (win && typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null);
  const caf = e.cancelAnimationFrame
    ?? (win && typeof win.cancelAnimationFrame === 'function' ? win.cancelAnimationFrame.bind(win) : null);
  return {
    window: win,
    document: e.document ?? (win ? win.document : null),
    navigator: e.navigator ?? (win ? win.navigator : null),
    requestAnimationFrame: raf,
    cancelAnimationFrame: caf,
  };
}

function isTypingTarget(target) {
  if (!target || !target.tagName) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable === true;
}

function settingsRoot(settings) {
  if (!settings || typeof settings !== 'object') return null;
  if (typeof settings.get === 'function') {
    try {
      const value = settings.get();
      if (value && typeof value === 'object') return value;
    } catch {
      // A settings store that cannot read yet simply has no stored bindings.
    }
  }
  return settings;
}

function readStoredBindings(settings) {
  const root = settingsRoot(settings);
  if (!root) return null;
  const input = root.input && typeof root.input === 'object' ? root.input : root;
  const stored = input.bindings ?? (input.keys || input.pad ? input : null);
  if (!stored || typeof stored !== 'object') return null;
  return stored;
}

function persistBindings(settings, bindings) {
  if (!settings || typeof settings !== 'object') return;
  const payload = { keys: bindings.keys, pad: bindings.pad };
  try {
    if (typeof settings.setInputBindings === 'function') settings.setInputBindings(payload);
    else if (typeof settings.set === 'function') settings.set({ input: { bindings: payload } });
    else if (settings.input && typeof settings.input === 'object') settings.input.bindings = payload;
    else settings.input = { bindings: payload };
  } catch (err) {
    // Settings belong to another module; a failure there must not break remapping.
    console.warn('[input] could not persist bindings', err);
  }
}

export function createInput(settings, env) {
  const e = resolveEnv(env);
  const actions = Array.isArray(controlsData.ACTIONS) && controlsData.ACTIONS.length
    ? controlsData.ACTIONS.slice()
    : FALLBACK_ACTIONS.slice();
  const jumpBuffer = Number.isFinite(tuningData.TUNING?.jumpBuffer)
    ? tuningData.TUNING.jumpBuffer
    : FALLBACK_JUMP_BUFFER;
  const lateJumpGrace = Number.isFinite(tuningData.TUNING?.lateJumpGrace)
    ? tuningData.TUNING.lateJumpGrace
    : FALLBACK_LATE_JUMP_GRACE;

  const defaults = defaultBindings(
    actions, controlsData.DEFAULT_KEYS, controlsData.DEFAULT_PAD, controlsData.PAD_JUMP_ALSO,
  );
  let bindings = normaliseBindings(readStoredBindings(settings), defaults);
  // normaliseBindings keys off the base action list; keep the action list authoritative.
  for (const action of actions) {
    if (!bindings.keys[action]) bindings.keys[action] = [];
    if (!bindings.pad[action]) bindings.pad[action] = [];
  }

  const keyDown = new Set();
  const keyLatch = {};
  const padLatch = {};
  const uiLatch = {};
  const prev = {};
  const padHeld = {};
  for (const action of actions) {
    keyLatch[action] = false;
    padLatch[action] = false;
    uiLatch[action] = false;
    prev[action] = false;
    padHeld[action] = false;
  }
  let jumpSeq = 0;
  let jumpAge = -1;
  let attackSeq = 0;
  let attackAge = -1;
  let specialSeq = 0;
  let specialAge = -1;

  let padIndex = Number.isInteger(settingsRoot(settings)?.input?.padIndex)
    ? settingsRoot(settings).input.padIndex
    : null;
  let padConnected = false;
  let padId = '';
  let currentPad = null;
  let rafHandle = 0;
  let disposed = false;
  const listeners = new Set();

  function emit(event) {
    for (const fn of [...listeners]) {
      try {
        fn(event);
      } catch (err) {
        console.error('[input] onChange listener failed', err);
      }
    }
  }

  // `prev` is deliberately kept: whatever was held before the reset must still produce
  // its release edge on the next poll, so a charge is let go instead of sticking.
  function clearInputState() {
    keyDown.clear();
    for (const action of actions) {
      keyLatch[action] = false;
      padLatch[action] = false;
      uiLatch[action] = false;
      padHeld[action] = false;
    }
    jumpAge = -1;
    attackAge = -1;
    specialAge = -1;
  }

  function reset(reason = 'manual') {
    clearInputState();
    emit({ type: 'reset', reason });
  }

  // ---- gamepad -------------------------------------------------------------

  function readPads() {
    if (!e.navigator || typeof e.navigator.getGamepads !== 'function') return [];
    try {
      return [...e.navigator.getGamepads()].filter(Boolean);
    } catch {
      // Some browsers throw when the Gamepad API is blocked by policy.
      return [];
    }
  }

  function pickPad() {
    const pads = readPads();
    if (!pads.length) return null;
    if (padIndex != null) {
      const match = pads.find((p) => p.index === padIndex);
      if (match) return match;
    }
    return pads[0];
  }

  function axisMagnitude(pad, binding) {
    const v = pad.axes?.[binding.index];
    if (typeof v !== 'number') return 0;
    const dead = binding.threshold ?? AXIS_DEADZONE;
    const signed = v * binding.dir;
    if (signed <= dead) return 0;
    return Math.min(1, (signed - dead) / (1 - dead));
  }

  function padDirectionHeld(pad, action) {
    for (const b of bindings.pad[action]) {
      if (b.kind === 'button') {
        const btn = pad.buttons?.[b.index];
        if (btn && (btn.pressed || btn.value > 0.5)) return true;
      } else {
        const v = pad.axes?.[b.index];
        if (typeof v === 'number' && v * b.dir > (b.threshold ?? AXIS_PRESS)) return true;
      }
    }
    return false;
  }

  function samplePad() {
    const pad = pickPad();
    currentPad = pad;
    const id = pad ? pad.id || '' : '';
    const index = pad ? pad.index : padIndex;
    // One disconnect when the pad we were reading goes away or is replaced, one connect
    // when a new one takes over: consumers see a single event per real change.
    if (padConnected && id !== padId) {
      padConnected = false;
      for (const action of actions) padHeld[action] = false;
      emit({ type: 'pad', connected: false, index: padIndex, id: padId });
      emit({ type: 'reset', reason: 'pad-disconnect' });
    }
    if (!pad) {
      padId = '';
      return;
    }
    if (!padConnected) {
      padConnected = true;
      padId = id;
      if (padIndex == null) padIndex = pad.index;
      emit({ type: 'pad', connected: true, index, id });
    }
    for (const action of actions) {
      const held = padDirectionHeld(pad, action);
      if (held && !padHeld[action]) {
        if (UI_ACTIONS.has(action)) uiLatch[action] = true;
        else padLatch[action] = true;
      }
      padHeld[action] = held;
    }
  }

  function onPadConnected(ev) {
    if (padIndex == null && Number.isInteger(ev?.gamepad?.index)) padIndex = ev.gamepad.index;
    samplePad(); // emits the connect event itself; no second event here
  }

  function onPadDisconnected(ev) {
    const index = ev?.gamepad?.index ?? null;
    // Only the pad we are reading can strand inputs; any other one just changes the list.
    if (index == null || padIndex == null || index !== padIndex) {
      samplePad();
      return;
    }
    padIndex = null;
    clearInputState();
    samplePad(); // emits the disconnect and reset events when the pad is really gone
  }

  // ---- keyboard ------------------------------------------------------------

  function onKeyDown(ev) {
    if (isTypingTarget(ev.target)) return;
    const code = ev.code;
    if (!code) return;
    if (SCROLL_CODES.test(code) && !ev.ctrlKey && !ev.metaKey && !ev.altKey) ev.preventDefault();
    if (ev.repeat) return;
    keyDown.add(code);
    for (const action of actions) {
      if (!bindings.keys[action].includes(code)) continue;
      if (UI_ACTIONS.has(action)) uiLatch[action] = true;
      else keyLatch[action] = true;
    }
  }

  function onKeyUp(ev) {
    if (ev.code) keyDown.delete(ev.code);
  }

  function onBlur() {
    reset('blur');
  }

  function onVisibility() {
    if (e.document && e.document.hidden) reset('hidden');
  }

  // ---- poll ----------------------------------------------------------------

  function keyHeld(action) {
    const codes = bindings.keys[action];
    for (let i = 0; i < codes.length; i++) if (keyDown.has(codes[i])) return true;
    return false;
  }

  function analogAxis(pad, posAction, negAction) {
    let pos = 0;
    let neg = 0;
    for (const b of bindings.pad[posAction]) if (b.kind === 'axis') pos = Math.max(pos, axisMagnitude(pad, b));
    for (const b of bindings.pad[negAction]) if (b.kind === 'axis') neg = Math.max(neg, axisMagnitude(pad, b));
    return pos > 0 || neg > 0 ? pos - neg : 0;
  }

  function poll() {
    samplePad();
    const held = {};
    const pressed = {};
    const released = {};
    const tapped = {};
    const tappedKey = {};
    for (const action of actions) {
      if (UI_ACTIONS.has(action)) continue;
      const keyTap = keyLatch[action];
      const tap = keyTap || padLatch[action];
      const h = tap || keyHeld(action) || padHeld[action];
      tapped[action] = tap;
      tappedKey[action] = keyTap;
      held[action] = h;
      pressed[action] = tap || (h && !prev[action]);
      released[action] = !h && prev[action];
      keyLatch[action] = false;
      padLatch[action] = false;
      prev[action] = h;
    }

    if (pressed.jump) {
      jumpSeq++;
      jumpAge = 0;
    } else if (jumpAge >= 0) jumpAge++;
    if (pressed.attack) {
      attackSeq++;
      attackAge = 0;
    } else if (attackAge >= 0) attackAge++;
    if (pressed.special) {
      specialSeq++;
      specialAge = 0;
    } else if (specialAge >= 0) specialAge++;

    // Keys win, then the analog stick, then digital pad directions (D-pad).
    const keyX = (keyHeld('right') || tappedKey.right ? 1 : 0) - (keyHeld('left') || tappedKey.left ? 1 : 0);
    const keyY = (keyHeld('up') || tappedKey.up ? 1 : 0) - (keyHeld('down') || tappedKey.down ? 1 : 0);
    let mx = keyX;
    let my = keyY;
    const pad = currentPad;
    if (pad) {
      if (mx === 0) {
        const analog = analogAxis(pad, 'right', 'left');
        mx = analog !== 0
          ? analog
          : (padHeld.right || tapped.right ? 1 : 0) - (padHeld.left || tapped.left ? 1 : 0);
      }
      if (my === 0) {
        // Aim stays digital: it selects a discrete move, so a half tilt must not flip it.
        my = (padHeld.up || tapped.up ? 1 : 0) - (padHeld.down || tapped.down ? 1 : 0);
      }
    }

    return {
      mx,
      my,
      jump: !!held.jump,
      attack: !!held.attack,
      special: !!held.special,
      jumpPressed: !!pressed.jump,
      attackPressed: !!pressed.attack,
      specialPressed: !!pressed.special,
      specialReleased: !!released.special,
      jumpSeq,
      jumpAge,
      attackSeq,
      attackAge,
      specialSeq,
      specialAge,
    };
  }

  /**
   * Pressed edges for the menu / mute / rematch actions, consumed on read. These never
   * reach the simulation frame: `ui` owns those keys and may either poll this or read
   * `bindings()` and listen for keys itself.
   */
  function pollUi() {
    const out = {};
    for (const action of UI_ACTIONS) {
      out[action] = !!uiLatch[action];
      uiLatch[action] = false;
    }
    return out;
  }

  // ---- public surface ------------------------------------------------------

  function bindingsView() {
    const copy = cloneBindings(bindings);
    return {
      actions: actions.slice(),
      actionLabels: { ...(controlsData.ACTION_LABELS || {}) },
      keys: copy.keys,
      pad: copy.pad,
      labels: labelBindings(copy, {
        buttons: controlsData.PAD_BUTTON_LABELS,
        axes: controlsData.PAD_AXIS_LABELS,
      }),
      windows: { jumpBuffer, lateJumpGrace },
    };
  }

  function remap(action, binding, mode = 'replace') {
    if (disposed) return false;
    if (!actions.includes(action)) return false;
    const next = cloneBindings(bindings);
    if (!applyRemap(next, action, binding, mode)) return false;
    bindings = next;
    clearInputState();
    persistBindings(settings, bindings);
    emit({ type: 'bindings', action, bindings: bindingsView() });
    return true;
  }

  function resetBindings() {
    bindings = cloneBindings(defaults);
    clearInputState();
    persistBindings(settings, bindings);
    emit({ type: 'bindings', action: null, bindings: bindingsView() });
  }

  function onChange(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // A settings store can also be written from elsewhere (the settings screen); follow it
  // so bindings changed there take effect without a reload.
  let unsubscribeSettings = null;
  if (settings && typeof settings.onChange === 'function') {
    unsubscribeSettings = settings.onChange((next) => {
      const stored = readStoredBindings({ get: () => next });
      if (!stored) return;
      const candidate = normaliseBindings(stored, defaults);
      if (JSON.stringify(candidate) === JSON.stringify(bindings)) return;
      bindings = candidate;
      clearInputState();
      emit({ type: 'bindings', action: null, bindings: bindingsView() });
    });
  }

  function frameLoop() {
    if (disposed) return;
    samplePad();
    rafHandle = e.requestAnimationFrame(frameLoop);
  }

  if (e.window?.addEventListener) {
    e.window.addEventListener('keydown', onKeyDown);
    e.window.addEventListener('keyup', onKeyUp);
    e.window.addEventListener('blur', onBlur);
    e.window.addEventListener('gamepadconnected', onPadConnected);
    e.window.addEventListener('gamepaddisconnected', onPadDisconnected);
  }
  if (e.document?.addEventListener) {
    e.document.addEventListener('visibilitychange', onVisibility);
  }
  if (e.requestAnimationFrame) rafHandle = e.requestAnimationFrame(frameLoop);

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (e.window?.removeEventListener) {
      e.window.removeEventListener('keydown', onKeyDown);
      e.window.removeEventListener('keyup', onKeyUp);
      e.window.removeEventListener('blur', onBlur);
      e.window.removeEventListener('gamepadconnected', onPadConnected);
      e.window.removeEventListener('gamepaddisconnected', onPadDisconnected);
    }
    if (e.document?.removeEventListener) e.document.removeEventListener('visibilitychange', onVisibility);
    if (rafHandle && e.cancelAnimationFrame) e.cancelAnimationFrame(rafHandle);
    if (typeof unsubscribeSettings === 'function') unsubscribeSettings();
    listeners.clear();
  }

  return {
    poll,
    pollUi,
    bindings: bindingsView,
    remap,
    resetBindings,
    reset,
    onChange,
    isPadConnected: () => padConnected,
    padId: () => padId,
    dispose,
    windows: { jumpBuffer, lateJumpGrace },
  };
}
