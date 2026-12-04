// verify-sim: re-verification of the fixes reported in #77 / #73. Run: node scratch/verify-sim/probe-fixes.mjs
import { createMatch, step, snapshot, restore, stateHash, makeInput, NO_INPUT } from '../../src/sim/index.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';
import { STAGES } from '../../src/sim/data/stages.js';

const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });
let bad = 0;
const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!c) bad++; };

// 1. -0 canonicalisation
{
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 3, startHealth: 100 }, slots: [{ fighterId: 'blaze', kind: 'human' }] });
  st.slots[0].vx = -0; st.slots[0].x = -0; st.slots[0].vy = -0;
  const h1 = stateHash(st);
  const h2 = stateHash(restore(JSON.parse(JSON.stringify(snapshot(st)))));
  ok('-0 survives snapshot/restore hashing', h1 === h2, `${h1} vs ${h2}`);
}

// 2. special_release observable for the whole recovery
{
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 3, startHealth: 100 }, slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  const seen = [];
  step(st, [press({ special: true }), NO_INPUT]); st.events.length = 0; seen.push(st.slots[0].action);
  for (let i = 0; i < 12; i++) { step(st, [press({ special: false }), NO_INPUT]); st.events.length = 0; seen.push(st.slots[0].action); }
  const rel = seen.filter((a) => a === 'special_release').length;
  ok('special_release is observable for the recovery', rel === FIGHTERS.blaze.moves.special.recovery,
    `${rel} ticks of special_release, data recovery ${FIGHTERS.blaze.moves.special.recovery}, sequence ${seen.join(',')}`);
}

// 3. attack cadence against the reference's 22-tick cooldown
for (const id of ['blaze', 'bruno', 'zip']) {
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 3, startHealth: 100 }, slots: [{ fighterId: id, kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  st.slots[1].x = 2000; // out of the way
  const starts = [];
  let prev = 0;
  for (let t = 0; t < 200; t++) {
    step(st, [press({ attack: true }), NO_INPUT]);
    st.events.length = 0;
    const id2 = st.slots[0].attackId;
    if (id2 !== prev) { starts.push(t); prev = id2; }
  }
  const gaps = starts.slice(1).map((v, i) => v - starts[i]);
  const gap = gaps.length ? gaps[0] : -1;
  const mv = FIGHTERS[id].moves.forward;
  ok(`${id} attack cadence`, gap === mv.cooldown || gap === mv.cooldown + 1,
    `every ${gap} ticks; data cooldown ${mv.cooldown}, action ${mv.startup + mv.active + mv.recovery}; reference 22`);
}

// 4. one-slot match ends
{
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 1, startHealth: 100 }, slots: [{ fighterId: 'blaze', kind: 'human' }] });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT]); st.events.length = 0; }
  st.slots[0].x = STAGES.plains.blast.right + 50;
  let end = null;
  for (let i = 0; i < 5; i++) { step(st, [NO_INPUT]); end = end || st.events.find((e) => e.type === 'match_end'); st.events.length = 0; }
  ok('one-slot match ends when the last stock is lost', st.phase === 'over' && !!end, `phase=${st.phase} match_end=${JSON.stringify(end)}`);
}

console.log(bad ? `\n${bad} FAILING` : '\nall re-verifications passed');
process.exitCode = bad ? 1 : 0;
