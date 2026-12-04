// verify-sim: acceptance item "one-way platform crossings" after coordinator #107
// (every platform one-way, as in the reference). Run: node scratch/verify-sim/probe-oneway.mjs
import { createMatch, step, makeInput, NO_INPUT } from '../../src/sim/index.js';
import { STAGES, STAGE_IDS } from '../../src/sim/data/stages.js';

const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });
let bad = 0;
const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!c) bad++; };

// 1. every platform in every stage is one-way
{
  const solids = [];
  for (const id of STAGE_IDS) for (const p of STAGES[id].platforms) if (!p.oneWay) solids.push(`${id}.${p.id}`);
  ok('every platform is oneWay', solids.length === 0, solids.length ? solids.join(', ') : `${STAGE_IDS.length} stages checked`);
}

// 2. a fighter under a ground body can jump up through it and land on top
for (const id of STAGE_IDS) {
  const st = createMatch({ seed: 3, stageId: id, rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  const p = STAGES[id].platforms[0]; // the main ground body
  const top = p.y + p.h;
  const s = st.slots[0];
  s.x = p.x + p.w / 2; s.y = p.y - 40; s.vx = 0; s.vy = 0; s.onGround = false; s.groundId = null; s.jumpsLeft = 2;
  let landed = false;
  for (let i = 0; i < 120; i++) {
    step(st, [press({ jump: i === 0 || i === 18 }), NO_INPUT]);
    st.events.length = 0;
    if (s.onGround && Math.abs(s.y - top) < 1e-6) { landed = true; break; }
  }
  ok(`${id}: rise through the main ground body and land on top`, landed, `y=${s.y.toFixed(1)} top=${top.toFixed(1)} onGround=${s.onGround}`);
}

// 3. and it still lands on it from above, and does not fall through when standing still
{
  const st = createMatch({ seed: 3, stageId: 'plains', rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  const p = STAGES.plains.platforms[0];
  const top = p.y + p.h;
  const s = st.slots[0];
  s.x = p.x + p.w / 2; s.y = top + 80; s.vx = 0; s.vy = 0; s.onGround = false;
  let landed = false;
  for (let i = 0; i < 60; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; if (s.onGround && Math.abs(s.y - top) < 1e-6) { landed = true; break; } }
  ok('plains: still lands on the ground body from above', landed, `y=${s.y.toFixed(1)} top=${top.toFixed(1)}`);
}

console.log(bad ? `\n${bad} FAILING` : '\nall one-way checks passed');
process.exitCode = bad ? 1 : 0;
