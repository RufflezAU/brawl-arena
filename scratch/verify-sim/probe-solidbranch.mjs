// verify-sim: run simcore's proposed solid-branch coverage (#123) from my scratch to confirm
// the `oneWay: false` branch is still live and behaves, since no shipped arena reaches it.
import { createMatch, step, NO_INPUT, makeInput } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';

const ID = '__solid_branch_test';
STAGES[ID] = {
  id: ID, name: 'solid branch test', size: 'compact',
  platforms: [
    { id: 's0', x: 0, y: 0, w: 200, h: 100, oneWay: false },
    { id: 'w0', x: -300, y: 0, w: 300, h: 10, oneWay: true },
  ],
  spawns: [{ x: 100, y: 150 }],
  blast: { left: -800, right: 800, top: 800, bottom: -800 },
  view: { minX: -400, maxX: 400, minY: -400, maxY: 400, pad: { x: 0, y: 0 } },
  theme: {},
};
function fresh() {
  const s = createMatch({ seed: 1, stageId: ID, rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  while (s.phase !== 'fight') step(s, [NO_INPUT, NO_INPUT]);
  s.slots[1].x = 700; s.slots[1].y = 700; s.events.length = 0;
  return s;
}
const box = FIGHTERS.blaze.bodyVsProjectile;
const halfW = box.w / 2;
const checks = [];
const check = (name, ok, detail) => checks.push({ name, ok, detail });

{ const s = fresh(); const f = s.slots[0];
  f.x = -60; f.y = 10; f.vx = 0; f.vy = 0; f.onGround = true; f.groundId = 'w0';
  let maxX = -Infinity;
  for (let i = 0; i < 60; i++) { step(s, [makeInput({ mx: 1 }), NO_INPUT]); maxX = Math.max(maxX, f.x); }
  check('side push-out', maxX <= -halfW + 1e-9 && f.vx === 0, `max x ${maxX}, vx ${f.vx}`);
}
{ const s = fresh(); const f = s.slots[0];
  f.x = 100; f.y = -80; f.vx = 0; f.vy = 0; f.onGround = false; f.groundId = null;
  f.jumpsLeft = 2; f.lateJumpTicks = 0;
  step(s, [makeInput({ jump: true }), NO_INPUT]);
  let maxHead = -Infinity;
  for (let i = 0; i < 40; i++) { step(s, [NO_INPUT, NO_INPUT]); maxHead = Math.max(maxHead, f.y + box.h); }
  check('head bonk', maxHead <= 1e-9, `highest head y ${maxHead}`);
}
{ const s = fresh(); const f = s.slots[0];
  f.x = 100; f.y = 200; f.vx = 0; f.vy = 0; f.onGround = false; f.groundId = null;
  for (let i = 0; i < 60 && !f.onGround; i++) step(s, [NO_INPUT, NO_INPUT]);
  check('lands on a solid top', f.onGround && f.groundId === 's0' && Math.abs(f.y - 100) < 1e-9, `onGround ${f.onGround} groundId ${f.groundId} y ${f.y}`);
}
{ const s = fresh(); const f = s.slots[0];
  f.x = 100; f.y = 100; f.vx = 0; f.vy = 0; f.onGround = true; f.groundId = 's0';
  for (let i = 0; i < 40; i++) step(s, [makeInput({ my: -1 }), NO_INPUT]);
  check('solid body is not drop-through', f.onGround && Math.abs(f.y - 100) < 1e-9, `y ${f.y}`);
}
delete STAGES[ID];
let bad = 0;
for (const c of checks) { if (!c.ok) bad++; console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name} — ${c.detail}`); }
console.log(bad ? `${bad} FAILED` : 'ALL SOLID-BRANCH CHECKS PASSED');
