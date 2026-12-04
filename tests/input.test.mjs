// Input surface regression tests — the tap-latching and pad behaviour `input` verified in Chromium,
// rebuilt as a permanent `node --test` check against a stubbed environment.
//
// `createInput(settings, env)` takes its window, document, navigator and animation-frame hooks from
// `env`, so these tests drive the real module with fake DOM events and a stubbed Gamepad API. They
// cover the feel rules the prompt asks for: a tap between two polls is never lost, aim comes from
// the up/down bindings and not from the jump edge, and stuck inputs clear on blur or pad
// disconnect. A physical pad and a real focus loss are not covered here — see
// docs/VERIFICATION.md.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createInput } from '../src/client/input/index.js';
import { TUNING } from '../src/sim/data/tuning.js';
import { ACTIONS, DEFAULT_KEYS } from '../src/sim/data/controls.js';

/** A stub environment: fake window/document event targets, a pad list and a manual frame loop. */
function makeEnv() {
  const winListeners = new Map();
  const docListeners = new Map();
  let pads = [];
  let rafCallback = null;

  const add = (map) => (type, fn) => {
    if (!map.has(type)) map.set(type, []);
    map.get(type).push(fn);
  };
  const remove = (map) => (type, fn) => {
    const list = map.get(type) ?? [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
  };
  const fire = (map, type, ev) => {
    for (const fn of [...(map.get(type) ?? [])]) fn(ev);
  };

  const win = {
    addEventListener: add(winListeners),
    removeEventListener: remove(winListeners),
    document: null,
  };
  const doc = {
    addEventListener: add(docListeners),
    removeEventListener: remove(docListeners),
    hidden: false,
    visibilityState: 'visible',
  };
  win.document = doc;

  const env = {
    window: win,
    document: doc,
    navigator: { getGamepads: () => pads },
    requestAnimationFrame: (cb) => {
      rafCallback = cb;
      return 1;
    },
    cancelAnimationFrame: () => {},
  };

  const key = (type, code, extra = {}) => fire(winListeners, type, {
    code,
    target: { tagName: 'BODY' },
    preventDefault() {},
    repeat: false,
    ...extra,
  });

  return {
    env,
    keyDown: (code, extra) => key('keydown', code, extra),
    keyUp: (code) => key('keyup', code),
    blur: () => fire(winListeners, 'blur', {}),
    padConnected: (index = 0) => fire(winListeners, 'gamepadconnected', { gamepad: { index } }),
    padDisconnected: (index = 0) => fire(winListeners, 'gamepaddisconnected', { gamepad: { index } }),
    visibility: (hidden) => {
      doc.hidden = hidden;
      fire(docListeners, 'visibilitychange', {});
    },
    setPads: (list) => {
      pads = list;
    },
    frame: () => rafCallback && rafCallback(16),
    input: () => createInput({}, env),
  };
}

/** A stub pad: 17 buttons, four axes. */
function pad({ axes = [0, 0, 0, 0], buttons = {} } = {}) {
  const list = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  for (const [i, on] of Object.entries(buttons)) list[i] = { pressed: !!on, value: on ? 1 : 0 };
  return { id: 'stub pad', index: 0, connected: true, axes, buttons: list };
}

test('a tap that starts and ends between two polls yields one held tick plus its edge', () => {
  const e = makeEnv();
  const input = e.input();

  e.keyDown('Space');
  e.keyUp('Space'); // both events land before the next poll
  const first = input.poll();
  assert.equal(first.jump, true, 'the tap is latched as held for one poll');
  assert.equal(first.jumpPressed, true, 'and carries its pressed edge');
  assert.equal(first.jumpSeq, 1);
  assert.equal(first.jumpAge, 0);

  const second = input.poll();
  assert.equal(second.jump, false, 'nothing is held afterwards');
  assert.equal(second.jumpPressed, false, 'and the edge does not repeat');
  assert.equal(second.jumpSeq, 1);
  assert.equal(second.jumpAge, 1);
});

test('a held key stays held without repeating its edge, and releases cleanly', () => {
  const e = makeEnv();
  const input = e.input();
  e.keyDown('KeyD');
  assert.equal(input.poll().mx, 1);
  const held = input.poll();
  assert.equal(held.mx, 1, 'still held');
  assert.equal(held.jumpPressed, false);
  e.keyUp('KeyD');
  assert.equal(input.poll().mx, 0, 'released');
});

test('aim comes from the up/down bindings, not from the jump edge', () => {
  const e = makeEnv();
  const input = e.input();
  e.keyDown('ArrowUp');
  e.keyDown('KeyF');
  const frame = input.poll();
  assert.equal(frame.my, 1, 'Up aims up');
  assert.equal(frame.attackPressed, true, 'and Attack still presses');
  assert.equal(frame.jumpPressed, true, 'the same key also jumps, as in the reference');
});

test('default keyboard bindings match the prompt', () => {
  const e = makeEnv();
  const input = e.input();
  const { keys } = input.bindings();
  const has = (action, code) => keys[action].includes(code);

  assert.ok(has('left', 'KeyA') && has('left', 'ArrowLeft'));
  assert.ok(has('right', 'KeyD') && has('right', 'ArrowRight'));
  assert.ok(has('jump', 'KeyW') && has('jump', 'ArrowUp') && has('jump', 'Space'));
  assert.ok(has('down', 'KeyS') && has('down', 'ArrowDown'));
  assert.ok(has('attack', 'KeyF') && has('attack', 'Period'));
  assert.ok(has('special', 'KeyG') && has('special', 'Slash'));
  assert.ok(has('menu', 'Escape'));
  assert.ok(has('mute', 'KeyM'));
  assert.ok(has('rematch', 'Enter'));
  assert.deepEqual(Object.keys(keys).sort(), [...ACTIONS].sort());

  // The same defaults come from the data module the client reads.
  for (const action of ACTIONS) {
    for (const code of DEFAULT_KEYS[action] ?? []) assert.ok(has(action, code), `${action} must bind ${code}`);
  }
});

test('the pad preset moves on the stick or the D-pad, with A attack, X special and B jump', () => {
  const e = makeEnv();
  const input = e.input();
  const { pad: padBindings } = input.bindings();
  const kinds = (action) => padBindings[action].map((b) => b.kind);
  assert.ok(kinds('left').includes('axis') && kinds('right').includes('axis'), 'the stick moves');
  assert.ok(kinds('left').includes('button') && kinds('right').includes('button'), 'and so does the D-pad');
  assert.ok(padBindings.attack.some((b) => b.kind === 'button' && b.index === 0), 'A attacks');
  assert.ok(padBindings.special.some((b) => b.kind === 'button' && b.index === 2), 'X is special');
  assert.ok(padBindings.jump.some((b) => b.kind === 'button' && b.index === 1), 'B jumps');

  e.setPads([pad({ axes: [1, 0, 0, 0] })]);
  assert.equal(input.poll().mx, 1, 'stick right moves right');

  e.setPads([pad({ axes: [0, -1, 0, 0] })]);
  const up = input.poll();
  assert.equal(up.my, 1, 'stick up aims up');
  assert.equal(up.jump, true, 'and jumps, as the reference pad preset does');

  e.setPads([pad({ buttons: { 14: true, 0: true } })]);
  const leftAttack = input.poll();
  assert.equal(leftAttack.mx, -1, 'D-pad left moves left');
  assert.equal(leftAttack.attack, true, 'while A attacks');

  e.setPads([pad({ buttons: { 12: true, 1: true } })]);
  const upJump = input.poll();
  assert.equal(upJump.my, 1, 'D-pad up aims up');
  assert.equal(upJump.jump, true, 'while B jumps');
});

test('blur clears a held key and still emits the release edge', () => {
  const e = makeEnv();
  const input = e.input();
  const events = [];
  input.onChange((ev) => events.push(ev));

  e.keyDown('KeyD');
  e.keyDown('KeyG');
  assert.equal(input.poll().mx, 1);

  e.blur();
  assert.ok(events.some((ev) => ev.type === 'reset' && ev.reason === 'blur'), 'a reset/blur is emitted');
  const after = input.poll();
  assert.equal(after.mx, 0, 'the held direction is cleared');
  assert.equal(after.special, false, 'the held special is cleared');
  assert.equal(after.specialReleased, true, 'and its release edge still fires, so a charge is let go');
});

test('a hidden tab clears stuck inputs', () => {
  const e = makeEnv();
  const input = e.input();
  const events = [];
  input.onChange((ev) => events.push(ev));
  e.keyDown('KeyA');
  assert.equal(input.poll().mx, -1);
  e.visibility(true);
  assert.ok(events.some((ev) => ev.type === 'reset' && ev.reason === 'hidden'));
  assert.equal(input.poll().mx, 0);
});

test('a pad disconnect clears the frame and reports it once', () => {
  const e = makeEnv();
  const input = e.input();
  const events = [];
  input.onChange((ev) => events.push(ev));

  e.setPads([pad({ buttons: { 15: true } })]);
  assert.equal(input.poll().mx, 1, 'the pad is driving the frame');
  assert.equal(input.isPadConnected(), true);

  e.setPads([]);
  e.padDisconnected(0);
  const frame = input.poll();
  assert.equal(frame.mx, 0, 'the frame is cleared');
  assert.equal(input.isPadConnected(), false);
  const disconnects = events.filter((ev) => ev.type === 'pad' && ev.connected === false);
  const resets = events.filter((ev) => ev.type === 'reset' && ev.reason === 'pad-disconnect');
  assert.equal(disconnects.length, 1, 'exactly one pad disconnect event');
  assert.equal(resets.length, 1, 'and exactly one reset');
});

test('remapping replaces a binding, reports it and takes effect', () => {
  const e = makeEnv();
  const input = e.input();
  const events = [];
  input.onChange((ev) => events.push(ev));

  assert.equal(input.remap('attack', 'KeyJ'), true);
  const { keys } = input.bindings();
  assert.ok(keys.attack.includes('KeyJ'), 'the new code is bound');
  assert.equal(keys.attack.includes('KeyF'), false, 'and the old one is gone');
  assert.ok(events.some((ev) => ev.type === 'bindings'), 'a bindings change is emitted');

  e.keyDown('KeyJ');
  assert.equal(input.poll().attack, true, 'the new binding works');
  e.keyUp('KeyJ');
  e.keyDown('KeyF');
  assert.equal(input.poll().attack, false, 'the old binding no longer does');

  input.resetBindings();
  assert.ok(input.bindings().keys.attack.includes('KeyF'), 'reset restores the defaults');
});

test('menu, mute and rematch never reach the simulation frame', () => {
  const e = makeEnv();
  const input = e.input();
  e.keyDown('Escape');
  e.keyDown('KeyM');
  e.keyDown('Enter');
  const frame = input.poll();
  assert.equal('menu' in frame, false);
  assert.equal('mute' in frame, false);
  assert.equal('rematch' in frame, false);
  assert.equal(frame.jump, false);

  const ui = input.pollUi();
  assert.equal(ui.menu, true, 'the UI poll sees the menu edge');
  assert.equal(ui.mute, true);
  assert.equal(ui.rematch, true);
  assert.equal(input.pollUi().menu, false, 'and the edge is consumed');
});

test('the jump window helpers read the simulation tuning', () => {
  const e = makeEnv();
  const input = e.input();
  assert.equal(input.windows.jumpBuffer, TUNING.jumpBufferTicks);
  assert.equal(input.windows.lateJumpGrace, TUNING.lateJumpGrace);
});
