// Acceptance step 5 — movement rules: double jumps, the late-jump grace window, one-way platform
// crossings in both directions, drop-through, fast fall, and immediate jump response.
//
// Scenario setup writes positions straight into contract-shaped state; every assertion is about
// what the simulation does next. Inputs go to slot 0 only; every other slot stays neutral.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  match,
  startFight,
  place,
  standOn,
  parkOthers,
  mainPlatform,
  slab,
  runHeld,
  mash,
  press,
  STAGES,
  FIGHTERS,
  TUNING,
  of,
  first,
} from './support/harness.mjs';
import { IDLE } from './support/inputs.mjs';
import { REF_FIGHTERS, refMover } from './support/reference.mjs';

const JUMP = { ...IDLE, jump: true };
const DOWN = { ...IDLE, my: -1 };

/** A two-fighter match in the fight phase: slot 0 is the subject, slot 1 is parked out of reach. */
function arena({ stageId = 'plains', fighterId = 'blaze', stocks = 3 } = {}) {
  const state = match({ stageId, fighters: [fighterId, 'bruno'], stocks });
  startFight(state);
  parkOthers(state);
  return state;
}

/**
 * Events up to the end of the first airtime: a `land`, or a `ko`/`respawn` when the fighter left
 * the arena instead of landing.
 */
function untilLand(events) {
  const out = [];
  for (const e of events) {
    out.push(e);
    if (e.type === 'land' || e.type === 'ko' || e.type === 'respawn') break;
  }
  return out;
}

/** Mash `held` until the fighter lands; returns how many extra jumps were granted before that. */
function mashUntilLand(state, held, maxTicks) {
  for (let t = 0; t < maxTicks; t += 2) {
    const run = mash(state, held, 2);
    const air = untilLand(run.events);
    const extra = of(air, 'jump').length + of(air, 'double_jump').length;
    if (of(air, 'land').length > 0) return extra;
  }
  return 0;
}

const airJumpsOf = (state) =>
  FIGHTERS[state.slots[0].fighterId].stats.airJumps ?? FIGHTERS[state.slots[0].fighterId].stats.maxJumps - 1;

/** Walk slot 0 off the right edge of the highest slab; returns the run that left the ground. */
function walkOffLedge(state) {
  const ledge = slab('plains');
  place(state, 0, { x: ledge.x + ledge.w - 4, y: ledge.y + ledge.h, onGround: true });
  let run = null;
  for (let t = 0; t < 60; t++) {
    run = runHeld(state, { ...IDLE, mx: 1 }, 1);
    if (!state.slots[0].onGround) break;
  }
  return run;
}

test('a jump responds on the tick it is pressed', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  standOn(state, 0, main.id);
  const y0 = state.slots[0].y;
  const run = press(state, JUMP, 1, 0);
  const jump = first(run.events, 'jump');
  assert.ok(jump, 'a jump event must be emitted');
  assert.equal(jump.step, 0, 'the jump event is on the press step');
  assert.ok(state.slots[0].vy > 0, 'the fighter is already rising on the press step');
  assert.ok(state.slots[0].y > y0, 'the fighter has left the ground on the press step');
  assert.equal(state.slots[0].onGround, false);
});

test('exactly one aerial jump per ground jump, however often jump is pressed', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  standOn(state, 0, main.id);
  const airJumps = airJumpsOf(state);

  // Press jump on every other step for three seconds: every airtime may hold at most `airJumps`
  // aerial jumps, and a press on the ground always starts a new one.
  const run = mash(state, JUMP, 180);
  const jumps = of(run.events, 'jump').length;
  const doubles = of(run.events, 'double_jump').length;
  assert.ok(jumps >= 2, `the mash must produce several ground jumps (got ${jumps})`);
  assert.ok(doubles >= 1, 'and at least one aerial jump');

  let inAir = 0;
  let peak = 0;
  for (const e of run.events) {
    if (e.type === 'jump') inAir = 0;
    else if (e.type === 'double_jump') inAir++;
    else if (e.type === 'land') inAir = 0;
    peak = Math.max(peak, inAir);
    assert.ok(inAir <= airJumps, `an airtime must never hold more than ${airJumps} aerial jumps`);
  }
  assert.equal(peak, airJumps, 'the limit is reached exactly, not exceeded');
});

test('a third jump press in the same airtime does nothing', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  standOn(state, 0, main.id);

  press(state, JUMP, 1, 20); // ground jump
  const first2 = press(state, JUMP, 1, 0); // the one aerial jump
  assert.equal(of(first2.events, 'double_jump').length, 1, 'the aerial jump happens');
  assert.ok(state.slots[0].vy > 0, 'and it launches upward');
  assert.equal(state.slots[0].jumpsLeft, 0, 'no aerial jumps remain');

  // Keep mashing until the fighter lands again: nothing may be granted in this airtime.
  const extra = mashUntilLand(state, JUMP, 120);
  assert.equal(extra, 0, `no further jump may be granted in the same airtime (got ${extra})`);
});

test('after walking off a ledge exactly one aerial jump is available', () => {
  const state = arena();
  walkOffLedge(state);
  assert.equal(state.slots[0].onGround, false, 'the fighter walked off the ledge');
  // Wait out the grace window so the first press is the aerial jump.
  runHeld(state, IDLE, TUNING.lateJumpGrace + 2);

  const run = mash(state, JUMP, 60);
  const firstAir = untilLand(run.events);
  assert.equal(of(firstAir, 'jump').length, 0, 'no ground jump happened');
  assert.equal(of(firstAir, 'double_jump').length, 1, 'exactly one aerial jump');
  assert.equal(state.slots[0].jumpsLeft, 0);
});

test('the late-jump grace window consumes the first jump and never grants an extra aerial jump', () => {
  const grace = TUNING.lateJumpGrace;
  assert.ok(Number.isInteger(grace) && grace >= 0, 'TUNING.lateJumpGrace must be an integer tick count');
  const airJumps = 1;

  // The window covers the `grace` steps after leaving the ground; step `grace` is already outside.
  for (const wait of [0, Math.floor(grace / 2), Math.max(0, grace - 1)]) {
    const state = arena();
    walkOffLedge(state);
    assert.equal(state.slots[0].onGround, false, 'the fighter must leave the ledge');
    if (wait > 0) runHeld(state, IDLE, wait);

    const press1 = press(state, JUMP, 1, 0);
    const jumps = of(press1.events, 'jump').length;
    const doubles = of(press1.events, 'double_jump').length;
    assert.equal(jumps + doubles, 1, `wait=${wait}: the press must produce exactly one jump`);
    assert.equal(jumps, 1, `wait=${wait}: a press inside the grace window is the ground jump`);
    assert.equal(doubles, 0, `wait=${wait}: and it is not an aerial jump`);

    // The window must never leave more than the normal single aerial jump available.
    assert.ok(state.slots[0].jumpsLeft <= airJumps,
      `wait=${wait}: at most ${airJumps} aerial jump may remain, got ${state.slots[0].jumpsLeft}`);

    // Mashing to the next landing may grant at most that one aerial jump, never two.
    const run = mash(state, JUMP, 120);
    const air = untilLand(run.events);
    const granted = of(air, 'jump').length + of(air, 'double_jump').length;
    assert.ok(granted <= airJumps, `wait=${wait}: the airtime granted ${granted} further jumps, limit ${airJumps}`);
    assert.ok(of(air, 'double_jump').length <= airJumps, `wait=${wait}: never more than one aerial jump`);
  }
});

test('outside the grace window the first jump in the air is the aerial jump, and only one', () => {
  const state = arena();
  walkOffLedge(state);
  runHeld(state, IDLE, TUNING.lateJumpGrace + 2);
  const press1 = press(state, JUMP, 1, 0);
  assert.equal(of(press1.events, 'double_jump').length, 1, 'past the window the press is the aerial jump');
  const more = mash(state, JUMP, 60);
  assert.equal(of(untilLand(more.events), 'double_jump').length, 0, 'and there is no second aerial jump');
});

test('one-way platforms: a fighter passes up through them and lands on top from above', () => {
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  // Start below the ledge, directly under its middle.
  place(state, 0, { x: ledge.x + ledge.w / 2, y: top - 60, onGround: false });

  const up = press(state, JUMP, 1, 0);
  assert.equal(of(up.events, 'jump').length + of(up.events, 'double_jump').length, 1);
  let passedAbove = false;
  let landed = false;
  for (let t = 0; t < 160 && !landed; t++) {
    const run = runHeld(state, IDLE, 1);
    if (state.slots[0].y > top + 2) passedAbove = true;
    if (passedAbove && state.slots[0].onGround) {
      landed = true;
      assert.equal(of(run.events, 'land').length, 1, 'landing emits one land event');
    }
  }
  assert.ok(passedAbove, 'the fighter must pass upward through the one-way ledge');
  assert.ok(landed, 'and then land on it');
  assert.equal(Math.abs(state.slots[0].y - top) < 0.001, true, `landing y must be the ledge top (${state.slots[0].y} vs ${top})`);
});

test('one-way platforms: a fighter stays on the ledge, and holding down drops through to the ground below', () => {
  const state = arena();
  const ledge = slab('plains');
  const top = ledge.y + ledge.h;
  const main = mainPlatform(state.stageId);
  const mainTop = main.y + main.h;

  // Without down, a fighter standing on the ledge stays on it.
  place(state, 0, { x: ledge.x + ledge.w / 2, y: top, onGround: true });
  runHeld(state, IDLE, 30);
  assert.equal(state.slots[0].onGround, true);
  assert.equal(state.slots[0].y, top);

  // A short down press drops through the ledge and the fighter comes to rest on the ground below.
  // (Holding down keeps dropping: with every platform one-way it falls through the ground too, as
  // the reference's `if(i.d&&f.g)f.drop=12` does.)
  const drop = press(state, DOWN, 1, 60);
  assert.ok(state.slots[0].y < top - 1, 'the fighter fell through the ledge');
  assert.equal(state.slots[0].onGround, true, 'and came to rest on the ground below');
  assert.equal(Math.abs(state.slots[0].y - mainTop) < 0.001, true,
    `resting y must be the ground top (${state.slots[0].y} vs ${mainTop})`);
  assert.ok(of(drop.events, 'land').length >= 1, 'a land event is emitted for the ground below');
  assert.equal(of(drop.events, 'ko').length, 0, 'and the fighter does not ring out');
});

test('a fighter under a ground body can jump up through it and land on top', () => {
  // Coordinator decision #107: every platform is one-way, as in the reference, so the main ground
  // of Battle Plains is passable from below.
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  assert.equal(main.oneWay, true, 'the main ground of Battle Plains is one-way');
  const body = FIGHTERS[state.slots[0].fighterId].body;
  const headOffset = (body.minY ?? 0) + body.h;

  // Start fully below the ground body and mash jump: the fighter must come up through it.
  place(state, 0, { x: main.x + main.w / 2, y: main.y - headOffset - 40, onGround: false });
  let above = false;
  let landed = false;
  for (let t = 0; t < 240 && !landed; t++) {
    const run = mash(state, JUMP, 2);
    if (state.slots[0].y > top + 2) above = true;
    if (above && state.slots[0].onGround) {
      landed = true;
      assert.equal(of(run.events, 'land').length >= 1, true, 'landing on the ground body emits a land event');
    }
  }
  assert.ok(above, 'the fighter must rise through the ground body');
  assert.ok(landed, 'and land on a platform');
  const restingOn = STAGES.plains.platforms.find((p) => Math.abs(p.y + p.h - state.slots[0].y) < 0.001);
  assert.ok(restingOn, `landing y ${state.slots[0].y} must be a platform top`);
  assert.ok(state.slots[0].y >= top - 0.001, 'and never below the ground body it came up through');
});

test('fast fall only applies while falling and speeds the descent', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;

  const fallTime = (held) => {
    place(state, 0, { x: main.x + main.w / 2, y: top + 300, vy: 0, onGround: false });
    let ticks = 0;
    for (; ticks < 400; ticks++) {
      runHeld(state, held, 1);
      if (state.slots[0].onGround) break;
    }
    return ticks;
  };
  const plain = fallTime(IDLE);
  const fast = fallTime(DOWN);
  assert.ok(fast < plain, `holding down must shorten the fall (${fast} vs ${plain} ticks)`);

  // Holding down while rising must not cancel the jump.
  place(state, 0, { x: main.x + main.w / 2, y: top, onGround: true });
  press(state, JUMP, 1, 0);
  const rising = state.slots[0].vy;
  const withDown = runHeld(state, DOWN, 1);
  assert.ok(rising > 0, 'the jump is rising');
  assert.ok(state.slots[0].vy > 0, 'fast fall must not cancel an upward jump on the first tick');
  assert.equal(of(withDown.events, 'jump').length + of(withDown.events, 'double_jump').length, 0);
});

test('movement timings match the reference prototype (repeated runs)', () => {
  const main = mainPlatform('plains');
  const top = main.y + main.h;
  // The oracle must see the whole arena, not just the ground: a rightward jump from the middle of
  // Battle Plains lands on the ledge above it, which is what sets the airtime and therefore the
  // peak air speed. Reference coordinates are y-down, so a platform's walkable top is -(y + h).
  const PLATFORMS = STAGES.plains.platforms.map((p) => [p.x, -(p.y + p.h), p.w]);
  const exact = (a, b, msg) => assert.ok(Math.abs(a - b) <= 1e-9, `${msg}: ${a} vs ${b}`);

  for (const fighterId of Object.keys(FIGHTERS)) {
    const ref = REF_FIGHTERS[fighterId];

    // --- ground run: steady speed and distance after 100 steps holding right, staying on the
    //     platform the whole time (the reference's ground speed is a 3.2 px/step fixed point) ---
    const startX = main.x + 10;
    const oracle = refMover(ref, { platforms: PLATFORMS, startX, startY: -top });
    for (let t = 0; t < 100; t++) oracle.tick({ r: true });
    const refSpeed = oracle.state.vx;
    const refDistance = oracle.state.x - startX;
    assert.equal(oracle.state.g, 1, 'the oracle run must stay on the platform');

    for (let rep = 0; rep < 3; rep++) {
      const state = arena({ fighterId });
      place(state, 0, { x: startX, y: top, onGround: true });
      const run = runHeld(state, { ...IDLE, mx: 1 }, 100);
      const s = state.slots[0];
      assert.equal(of(run.events, 'land').length, 0, `${fighterId}: the run must stay grounded`);
      exact(s.vx, refSpeed, `${fighterId}: steady ground speed`);
      exact(s.x - startX, refDistance, `${fighterId}: 100-step run distance`);
    }

    // --- air speed: jump from the platform centre and hold right for the whole airtime ---
    const airOracle = refMover(ref, { platforms: PLATFORMS, startX: main.x + main.w / 2, startY: -top });
    airOracle.tick({ u: true, r: true });
    let refAirPeak = 0;
    let refAirTicks = 0;
    for (let t = 0; t < 120; t++) {
      if (airOracle.state.g) break;
      airOracle.tick({ r: true });
      if (airOracle.state.g) break;
      refAirTicks++;
      refAirPeak = Math.max(refAirPeak, airOracle.state.vx);
    }
    for (let rep = 0; rep < 3; rep++) {
      const state = arena({ fighterId });
      place(state, 0, { x: main.x + main.w / 2, y: top, onGround: true });
      press(state, { ...IDLE, mx: 1, jump: true }, 1, 0);
      let airPeak = 0;
      let airTicks = 0;
      for (let t = 0; t < 120; t++) {
        if (state.slots[0].onGround) break;
        runHeld(state, { ...IDLE, mx: 1 }, 1);
        if (state.slots[0].onGround) break;
        airTicks++;
        airPeak = Math.max(airPeak, state.slots[0].vx);
      }
      exact(airPeak, refAirPeak, `${fighterId}: peak air speed`);
      assert.equal(airTicks, refAirTicks, `${fighterId}: airtime in steps`);
    }

    // --- ground jump: apex height and steps to apex ---
    const jumpOracle = refMover(ref, { platforms: PLATFORMS, startX: main.x + main.w / 2, startY: -top });
    jumpOracle.tick({ u: true });
    let refApex = 0;
    let refApexStep = 0;
    for (let t = 1; t < 200; t++) {
      jumpOracle.tick({});
      const h = -jumpOracle.state.y - top;
      if (h > refApex) {
        refApex = h;
        refApexStep = t;
      }
      if (jumpOracle.state.g) break;
    }

    for (let rep = 0; rep < 3; rep++) {
      const state = arena({ fighterId });
      place(state, 0, { x: main.x + main.w / 2, y: top, onGround: true });
      press(state, JUMP, 1, 0);
      let apex = 0;
      let apexStep = 0;
      for (let t = 1; t < 200; t++) {
        runHeld(state, IDLE, 1);
        const h = state.slots[0].y - top;
        if (h > apex) {
          apex = h;
          apexStep = t;
        }
        if (state.slots[0].onGround) break;
      }
      exact(apex, refApex, `${fighterId}: jump apex`);
      assert.equal(apexStep, refApexStep, `${fighterId}: steps to apex`);
    }

    // --- double jump: total height from a ground jump plus the aerial jump at the apex ---
    const dblOracle = refMover(ref, { platforms: PLATFORMS, startX: main.x + main.w / 2, startY: -top });
    dblOracle.tick({ u: true });
    for (let t = 1; t < 200; t++) {
      dblOracle.tick({});
      if (dblOracle.state.vy >= 0) break;
    }
    dblOracle.tick({ u: true });
    let refDouble = 0;
    for (let t = 0; t < 200; t++) {
      dblOracle.tick({});
      refDouble = Math.max(refDouble, -dblOracle.state.y - top);
      if (dblOracle.state.g) break;
    }

    for (let rep = 0; rep < 3; rep++) {
      const state = arena({ fighterId });
      place(state, 0, { x: main.x + main.w / 2, y: top, onGround: true });
      press(state, JUMP, 1, 0);
      for (let t = 0; t < 200; t++) {
        runHeld(state, IDLE, 1);
        if (state.slots[0].vy <= 0) break;
      }
      press(state, JUMP, 1, 0);
      let peak = 0;
      for (let t = 0; t < 300; t++) {
        runHeld(state, IDLE, 1);
        peak = Math.max(peak, state.slots[0].y - top);
        if (state.slots[0].onGround) break;
      }
      exact(peak, refDouble, `${fighterId}: double-jump peak`);
    }
  }
});
