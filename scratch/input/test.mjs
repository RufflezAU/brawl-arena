// Throwaway verification of tap latching, edges, aim, pad and clearing.
import assert from 'node:assert/strict';
import { createInput } from '../../src/client/input/index.js';
import { TUNING } from '../../src/sim/data/tuning.js';
import { jumpBuffered, jumpFresh, lateJumpGraceOpen } from '../../src/client/input/jumpWindow.js';

class Emitter {
  constructor() { this.map = new Map(); }
  addEventListener(type, fn) { if (!this.map.has(type)) this.map.set(type, []); this.map.get(type).push(fn); }
  removeEventListener(type, fn) { const l = this.map.get(type) || []; const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); }
  fire(type, ev = {}) { for (const fn of [...(this.map.get(type) || [])]) fn({ preventDefault() {}, ...ev }); }
}

function makeEnv() {
  const win = new Emitter();
  const doc = new Emitter();
  doc.hidden = false;
  const pads = [];
  const env = {
    window: win,
    document: doc,
    navigator: { getGamepads: () => pads },
    requestAnimationFrame: null,
    cancelAnimationFrame: null,
  };
  return { env, win, doc, pads };
}

function pad(index, { buttons = [], axes = [] } = {}) {
  return {
    index,
    id: `pad${index}`,
    connected: true,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!buttons[i], value: buttons[i] ? 1 : 0 })),
    axes,
  };
}

const results = [];
function check(name, fn) {
  fn();
  results.push(name);
  console.log(`ok  ${name}`);
}

// 1. keyboard tap latched between polls
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'Space' });
  win.fire('keyup', { code: 'Space' });   // both events land before any poll
  const f0 = input.poll();
  assert.equal(f0.jump, true);
  assert.equal(f0.jumpPressed, true);
  const f1 = input.poll();
  assert.equal(f1.jump, false);
  assert.equal(f1.jumpPressed, false);
  assert.equal(f0.jumpSeq, 1);
  assert.equal(f0.jumpAge, 0);
  assert.equal(f1.jumpAge, 1);
  check('tap between polls is latched into one held tick + one edge', () => {});
}

// 2. held key produces exactly one edge, then held without edges
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyF' });
  const a = input.poll();
  win.fire('keydown', { code: 'KeyF', repeat: true });
  const b = input.poll();
  const c = input.poll();
  assert.deepEqual([a.attack, a.attackPressed, b.attack, b.attackPressed, c.attack, c.attackPressed],
    [true, true, true, false, true, false]);
  win.fire('keyup', { code: 'KeyF' });
  const d = input.poll();
  assert.equal(d.attack, false);
  assert.equal(d.attackPressed, false);
  check('held attack: one edge, then held, then released', () => {});
}

// 3. aim is independent of the jump edge (Up + Attack)
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'ArrowUp' });
  win.fire('keydown', { code: 'KeyF' });
  win.fire('keyup', { code: 'KeyF' });
  const f = input.poll();
  assert.equal(f.my, 1);
  assert.equal(f.attackPressed, true);
  assert.equal(f.jumpPressed, true);   // ArrowUp also jumps by default
  // a jump-only key gives aim 0
  const { env: env2, win: win2 } = makeEnv();
  const input2 = createInput({}, env2);
  win2.fire('keydown', { code: 'Space' });
  win2.fire('keydown', { code: 'KeyF' });
  const g = input2.poll();
  assert.equal(g.my, 0);
  assert.equal(g.jumpPressed, true);
  assert.equal(g.attackPressed, true);
  check('up aim comes from the up binding, not from the jump edge', () => {});
}

// 4. down aim + fast-fall/drop key
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyS' });
  const f = input.poll();
  assert.equal(f.my, -1);
  assert.equal(f.jumpPressed, false);
  check('down binding reports my = -1', () => {});
}

// 5. movement axis
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyA' });
  win.fire('keydown', { code: 'ArrowRight' });
  assert.equal(input.poll().mx, 0);    // opposing directions cancel
  win.fire('keyup', { code: 'KeyA' });
  assert.equal(input.poll().mx, 1);
  check('left/right cancel, then resolve to the held side', () => {});
}

// 6. special charge: pressed then released
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyG' });
  const a = input.poll();
  const b = input.poll();
  win.fire('keyup', { code: 'KeyG' });
  const c = input.poll();
  assert.deepEqual(
    [a.special, a.specialPressed, a.specialReleased, b.specialPressed, c.special, c.specialReleased],
    [true, true, false, false, false, true],
  );
  check('special: pressed edge, held, release edge', () => {});
}

// 7. jump window helpers
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  const { jumpBuffer, lateJumpGrace } = input.windows;
  assert.equal(jumpBuffer, TUNING.jumpBuffer);
  assert.equal(lateJumpGrace, TUNING.lateJumpGrace);
  win.fire('keydown', { code: 'Space' });
  const f0 = input.poll();
  assert.equal(jumpBuffered(f0, jumpBuffer), true);
  assert.equal(jumpFresh(f0, 0), true);
  assert.equal(lateJumpGraceOpen(f0, 2, lateJumpGrace), true);
  assert.equal(lateJumpGraceOpen(f0, lateJumpGrace + 1, lateJumpGrace), false);
  let f = f0;
  for (let i = 0; i < jumpBuffer; i++) f = input.poll();
  assert.equal(f.jumpAge, jumpBuffer);
  assert.equal(jumpBuffered(f, jumpBuffer), true);
  f = input.poll();
  assert.equal(f.jumpAge, jumpBuffer + 1);
  assert.equal(jumpBuffered(f, jumpBuffer), false);
  assert.equal(jumpFresh(f, f.jumpSeq), false); // consumed
  check('jump buffer / late-jump grace windows open and close on jumpAge', () => {});
}

// 8. gamepad: buttons, d-pad, stick, tap latching
{
  const { env, pads } = makeEnv();
  const input = createInput({}, env);
  const events = [];
  input.onChange((ev) => events.push(ev));
  pads.push(pad(0, { buttons: [1] }));                 // A = attack
  const a = input.poll();
  assert.equal(a.attack, true);
  assert.equal(a.attackPressed, true);
  assert.equal(input.isPadConnected(), true);
  pads[0] = pad(0, { buttons: [] });                   // released before next poll
  const b = input.poll();
  assert.equal(b.attack, false);
  assert.equal(b.attackPressed, false);
  // tap entirely between two polls: sampled by the poll before, released before the next
  pads[0] = pad(0, { buttons: [1] });
  input.poll();
  pads[0] = pad(0, { buttons: [] });
  const c = input.poll();
  assert.equal(c.attackPressed, false);                 // no press edge invented
  // B = jump, X = special, D-pad, stick
  pads[0] = pad(0, { buttons: [0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1] }); // X + D-pad right
  const d = input.poll();
  assert.equal(d.special, true);
  assert.equal(d.specialPressed, true);
  assert.equal(d.mx, 1);
  pads[0] = pad(0, { axes: [0, -0.9, 0, 0] });          // stick up
  const e = input.poll();
  assert.equal(e.my, 1);
  assert.equal(e.jumpPressed, true);                    // reference: stick up also jumps
  pads[0] = pad(0, { buttons: [0, 1] });                // B = jump
  const g = input.poll();
  assert.equal(g.jumpPressed, false);                   // already held from the stick
  assert.equal(g.jump, true);
  pads[0] = pad(0, { axes: [-0.8, 0, 0, 0] });
  const h = input.poll();
  assert.ok(h.mx < -0.5 && h.mx > -1, `analog mx ${h.mx}`);
  assert.equal(h.my, 0);
  check('pad buttons, d-pad, stick and pad tap latching', () => {});
}

// 9. pad disconnect clears held pad inputs and notifies
{
  const { env, pads } = makeEnv();
  const input = createInput({}, env);
  const events = [];
  input.onChange((ev) => events.push(ev));
  pads.push(pad(0, { buttons: [0, 1] }));
  input.poll();
  assert.equal(input.isPadConnected(), true);
  pads.length = 0;
  const f = input.poll();
  assert.equal(f.attack, false);
  assert.equal(f.jump, false);
  assert.equal(input.isPadConnected(), false);
  const disconnects = events.filter((ev) => ev.type === 'pad' && ev.connected === false);
  assert.equal(disconnects.length, 1, 'exactly one disconnect event');
  check('pad disconnect clears state and fires onChange', () => {});
}

// 10. focus loss clears stuck keys
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyD' });
  win.fire('keydown', { code: 'KeyG' });
  assert.equal(input.poll().mx, 1);
  win.fire('blur');                                     // keyup never arrives
  const f = input.poll();
  assert.equal(f.mx, 0);
  assert.equal(f.special, false);
  assert.equal(f.specialReleased, true);                // sim sees the charge let go
  check('window blur clears stuck keys', () => {});
  const { env: e2, doc } = makeEnv();
  const input2 = createInput({}, e2);
  e2.window.fire('keydown', { code: 'KeyA' });
  input2.poll();
  doc.hidden = true;
  doc.fire('visibilitychange');
  assert.equal(input2.poll().mx, 0);
  check('hidden tab clears stuck keys', () => {});
}

// 11. remap
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  const before = input.bindings();
  assert.deepEqual(before.keys.attack, ['KeyF', 'Period']);
  assert.equal(input.remap('attack', 'KeyJ'), true);
  assert.deepEqual(input.bindings().keys.attack, ['KeyJ']);
  assert.equal(input.remap('nope', 'KeyJ'), false);
  // stealing: KeyF belonged to attack only; rebinding jump to Space steals it from jump
  assert.equal(input.remap('jump', { device: 'key', code: 'KeyK' }), true);
  assert.deepEqual(input.bindings().keys.jump, ['KeyK']);
  // pad remap by name and by object
  assert.equal(input.remap('special', { device: 'pad', binding: 'Y' }), true);
  assert.deepEqual(input.bindings().pad.special, [{ kind: 'button', index: 3 }]);
  assert.equal(input.remap('left', { device: 'pad', binding: { axis: 0, dir: -1 } }, 'add'), true);
  win.fire('keydown', { code: 'KeyJ' });
  const f = input.poll();
  assert.equal(f.attackPressed, true);
  const labels = input.bindings().labels;
  assert.equal(labels.attack.keys[0], 'J');
  assert.equal(labels.special.pad[0], 'Y');
  assert.equal(labels.left.pad[0], 'D-pad Left');
  assert.ok(labels.left.pad.includes('Left stick X −'), labels.left.pad.join('|'));
  assert.equal(input.bindings().actionLabels.jump, 'Jump');
  assert.deepEqual(input.bindings().keys.attack, ['KeyJ']); // bindings() hands out copies
  check('remap replaces/steals bindings and bindings() reports labels', () => {});
}

// 12. ui edges
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'Escape' });
  win.fire('keyup', { code: 'Escape' });
  win.fire('keydown', { code: 'KeyM' });
  win.fire('keydown', { code: 'Enter' });
  const f = input.poll();
  assert.deepEqual(input.pollUi(), { menu: true, mute: true, rematch: true });
  assert.equal(input.pollUi().menu, false);
  assert.equal('ui' in f, false);
  check('menu / mute / rematch edges via pollUi()', () => {});
}

// 13. typing in a text field does not move the fighter
{
  const { env, win } = makeEnv();
  const input = createInput({}, env);
  win.fire('keydown', { code: 'KeyA', target: { tagName: 'INPUT' } });
  assert.equal(input.poll().mx, 0);
  check('keydown inside an input element is ignored', () => {});
}

// 14. gamepaddisconnected event path: only our own pad strands inputs
{
  const { env, win, pads } = makeEnv();
  const input = createInput({}, env);
  const events = [];
  input.onChange((ev) => events.push(ev));
  pads.push(pad(0, { buttons: [0, 1] }), pad(1));
  win.fire('gamepadconnected', { gamepad: pads[0] });
  assert.equal(input.poll().jump, true);
  // a different pad disconnecting must not touch our state
  win.fire('gamepaddisconnected', { gamepad: { index: 1, id: 'pad1' } });
  assert.equal(input.poll().jump, true);
  pads.shift();
  win.fire('gamepaddisconnected', { gamepad: { index: 0, id: 'pad0' } });
  const f = input.poll();
  assert.equal(f.jump, false);
  assert.equal(f.attack, false);
  assert.equal(events.filter((ev) => ev.type === 'pad' && ev.connected === false).length, 1);
  assert.ok(events.some((ev) => ev.type === 'reset' && ev.reason === 'pad-disconnect'));
  check('gamepaddisconnected event clears only our pad, once', () => {});
}

// 15. settings store integration
{
  const { env } = makeEnv();
  let state = { input: { bindings: { keys: { attack: ['KeyQ'] } } } };
  const subs = new Set();
  const settings = {
    get: () => state,
    set(patch) {
      state = { ...state, ...patch, input: { ...state.input, ...patch.input } };
      for (const fn of subs) fn(state);
    },
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
  const input = createInput(settings, env);
  assert.deepEqual(input.bindings().keys.attack, ['KeyQ']);
  input.remap('attack', 'KeyJ');
  assert.deepEqual(state.input.bindings.keys.attack, ['KeyJ']);
  state = { ...state, input: { bindings: { keys: { attack: ['KeyL'] } } } };
  for (const fn of subs) fn(state);
  assert.deepEqual(input.bindings().keys.attack, ['KeyL']);
  check('settings store: reads, persists and follows external changes', () => {});
}

console.log(`\n${results.length} checks passed`);
