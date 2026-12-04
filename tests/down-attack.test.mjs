// The grounded Down+Attack rule (coordinator decision #127, implemented by `simcore` in #131).
//
// With every platform one-way (#107) a grounded Down press drops through the floor, so the
// reference's own down sweep could never be performed on the ground. The sim now suppresses the
// drop while a down-aimed attack owns the press. These tests assert both halves, plus the item
// extension the coordinator kept in #132.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  match,
  startFight,
  place,
  give,
  slab,
  mainPlatform,
  runHeld,
  press,
  FIGHTERS,
  of,
  first,
} from './support/harness.mjs';
import { IDLE } from './support/inputs.mjs';

const DOWN = { ...IDLE, my: -1 };
const DOWN_ATTACK = { ...IDLE, my: -1, attack: true };

function arena() {
  const state = match({ fighters: ['blaze', 'bruno'] });
  startFight(state);
  return state;
}

test('a grounded Down+Attack performs the down sweep and stays on the platform', () => {
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  const x = ledge.x + 40;
  place(state, 0, { x, y: top, facing: 1 });
  // Target hurtbox centre inside the down hitbox rect.
  place(state, 1, { x: x + 20, y: top });
  state.slots[1].health = 100;

  const move = FIGHTERS.blaze.moves.down;
  const run = press(state, DOWN_ATTACK, 1, move.startup + move.active + 4);
  const s = state.slots[0];
  assert.equal(s.action, 'attack_down', 'the press starts the down sweep');
  assert.equal(s.onGround, true, 'and the fighter stays grounded');
  assert.ok(Math.abs(s.y - top) < 1e-9, `y ${s.y} must stay on the platform top ${top}`);
  const hit = first(run.events, 'hit');
  assert.ok(hit, 'the sweep lands inside its window');
  assert.equal(hit.target, 1);
});

test('Down alone still drops through, and from the main ground it costs the stock', () => {
  // From a slab: a short Down press drops to the ground below.
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  const main = mainPlatform('plains');
  place(state, 0, { x: ledge.x + ledge.w / 2, y: top, onGround: true });
  place(state, 1, { x: main.x + main.w - 20, y: main.y + main.h });
  press(state, DOWN, 1, 60);
  assert.ok(state.slots[0].y < top - 1, 'the fighter fell through the slab');
  assert.equal(state.slots[0].onGround, true, 'and came to rest on the ground below');

  // From the main ground: holding Down drops out of the stage, as the reference does. The window is
  // short enough that the respawned fighter does not fall out a second time.
  const state2 = arena();
  place(state2, 0, { x: main.x + main.w / 2, y: main.y + main.h, onGround: true });
  place(state2, 1, { x: main.x + main.w - 20, y: main.y + main.h });
  const run = runHeld(state2, DOWN, 45);
  const kos = of(run.events, 'ko').filter((e) => e.slot === 0);
  assert.equal(kos.length, 1, 'holding Down on the main ground rings the fighter out once');
  assert.equal(kos[0].cause, 'ringout');
  assert.equal(state2.slots[0].stocks, 2, 'and it costs exactly one stock');
});

test('Down held past the sweep drops again', () => {
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  place(state, 0, { x: ledge.x + ledge.w / 2, y: top, facing: 1 });
  place(state, 1, { x: mainPlatform('plains').x + 20, y: mainPlatform('plains').y + mainPlatform('plains').h });
  const move = FIGHTERS.blaze.moves.down;
  // Start the sweep, then keep Down held through and past its startup + active window.
  runHeld(state, DOWN_ATTACK, 1);
  const held = runHeld(state, DOWN, move.startup + move.active + 30);
  assert.ok(state.slots[0].y < top - 1, `the fighter must drop once the sweep is over (y ${state.slots[0].y})`);
  assert.equal(of(held.events, 'ko').length, 0, 'and it lands on the ground below, not out of the stage');
});

test('a blaster aimed down from the ground fires without dropping through', () => {
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  const main = mainPlatform('plains');
  place(state, 0, { x: ledge.x + ledge.w / 2, y: top, facing: 1 });
  place(state, 1, { x: main.x + 20, y: main.y + main.h });
  give(state, 0, 'blaster');

  const run = runHeld(state, DOWN_ATTACK, 60);
  const shots = of(run.events, 'projectile_spawn');
  assert.ok(shots.length >= 4, `the blaster keeps firing while aimed down (${shots.length} shots)`);
  assert.equal(state.slots[0].onGround, true, 'and the fighter stays on the platform');
  assert.ok(Math.abs(state.slots[0].y - top) < 1e-9, `y ${state.slots[0].y} must stay on the platform top`);
  assert.equal(of(run.events, 'ko').length, 0, 'no stock is lost');
});
