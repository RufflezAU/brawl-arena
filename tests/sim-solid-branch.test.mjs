// Direct coverage for the `oneWay: false` branch in `src/sim/match.js` (side push-out and head
// bonk). No shipped arena has a solid platform since coordinator decision #107, so this exercises
// the branch with a synthetic stage and removes it again — `simcore`'s coverage from #123, landed
// as a permanent test.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createMatch, step, NO_INPUT, makeInput } from '../src/sim/index.js';
import { STAGES } from '../src/sim/data/stages.js';
import { FIGHTERS } from '../src/sim/data/fighters.js';

const ID = '__solid_branch_test';

STAGES[ID] = {
  id: ID,
  name: 'solid branch test',
  size: 'compact',
  platforms: [
    { id: 's0', x: 0, y: 0, w: 200, h: 100, oneWay: false },
    // a one-way walkway flush with the body's left face, so a fighter can walk into the face
    { id: 'w0', x: -300, y: 0, w: 300, h: 10, oneWay: true },
  ],
  spawns: [{ x: 100, y: 150 }],
  blast: { left: -800, right: 800, top: 800, bottom: -800 },
  view: { minX: -400, maxX: 400, minY: -400, maxY: 400, pad: { x: 0, y: 0 } },
  theme: {},
};

function fresh() {
  const s = createMatch({
    seed: 1,
    stageId: ID,
    rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }],
  });
  while (s.phase !== 'fight') step(s, [NO_INPUT, NO_INPUT]);
  s.slots[1].x = 700;
  s.slots[1].y = 700;
  s.events.length = 0;
  return s;
}

const box = FIGHTERS.blaze.bodyVsProjectile;
const halfW = box.w / 2;

test('a solid platform pushes a fighter out sideways and stops it at the face', () => {
  const s = fresh();
  const f = s.slots[0];
  f.x = -60;
  f.y = 10;
  f.vx = 0;
  f.vy = 0;
  f.onGround = true;
  f.groundId = 'w0';
  let maxX = -Infinity;
  for (let i = 0; i < 60; i++) {
    step(s, [makeInput({ mx: 1 }), NO_INPUT]);
    maxX = Math.max(maxX, f.x);
  }
  assert.ok(maxX <= -halfW + 1e-9, `the fighter must stop at the face (max x ${maxX}, face ${-halfW})`);
  assert.equal(f.vx, 0, 'and its horizontal velocity is cleared');
});

test('a solid platform blocks a fighter from below (head bonk)', () => {
  const s = fresh();
  const f = s.slots[0];
  f.x = 100;
  f.y = -80;
  f.vx = 0;
  f.vy = 0;
  f.onGround = false;
  f.groundId = null;
  f.jumpsLeft = 2;
  f.lateJumpTicks = 0;
  step(s, [makeInput({ jump: true }), NO_INPUT]);
  let maxHead = -Infinity;
  for (let i = 0; i < 40; i++) {
    step(s, [NO_INPUT, NO_INPUT]);
    maxHead = Math.max(maxHead, f.y + box.h);
  }
  assert.ok(maxHead <= 1e-9, `the head must not pass the underside (highest head y ${maxHead})`);
});

test('a solid platform still catches a fighter landing on its top', () => {
  const s = fresh();
  const f = s.slots[0];
  f.x = 100;
  f.y = 200;
  f.vx = 0;
  f.vy = 0;
  f.onGround = false;
  f.groundId = null;
  for (let i = 0; i < 60 && !f.onGround; i++) step(s, [NO_INPUT, NO_INPUT]);
  assert.equal(f.onGround, true);
  assert.equal(f.groundId, 's0');
  assert.ok(Math.abs(f.y - 100) < 1e-9, `resting y ${f.y} must be the solid top (100)`);
});

test('a solid platform is not drop-through', () => {
  const s = fresh();
  const f = s.slots[0];
  f.x = 100;
  f.y = 100;
  f.vx = 0;
  f.vy = 0;
  f.onGround = true;
  f.groundId = 's0';
  for (let i = 0; i < 40; i++) step(s, [makeInput({ my: -1 }), NO_INPUT]);
  assert.equal(f.onGround, true, 'holding down must not drop through a solid platform');
  assert.ok(Math.abs(f.y - 100) < 1e-9, `y ${f.y} must stay on the solid top`);
});

test('the synthetic stage is removed again', () => {
  delete STAGES[ID];
  assert.equal(STAGES[ID], undefined);
});
