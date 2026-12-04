// verify-sim: coordinator #127 — a grounded Down+Attack must perform the down sweep and must
// not drop the fighter through the floor. Run: node scratch/verify-sim/probe-downattack.mjs
import { createMatch, step, makeInput, NO_INPUT } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';

const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });
let bad = 0;
const ok = (n, c, d = '') => { console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`); if (!c) bad++; };

function arena() {
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  while (st.phase !== 'fight') { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  st.slots[1].x = 900; st.slots[1].y = 0; st.events.length = 0;
  return st;
}
function onGroundAt(ledge) {
  const st = arena();
  const s = st.slots[0];
  const top = ledge.y + ledge.h;
  s.x = ledge.x + ledge.w / 2; s.y = top; s.vx = 0; s.vy = 0; s.onGround = true; s.groundId = ledge.id;
  for (let i = 0; i < 5; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  return st;
}

const slab = STAGES.plains.platforms.find((p) => p.h <= 20);
const ground = STAGES.plains.platforms.find((p) => p.h > 20);

for (const [label, ledge] of [['slab', slab], ['main ground', ground]]) {
  const top = ledge.y + ledge.h;
  // 1. grounded Down+Attack performs the down sweep and stays put
  {
    const st = onGroundAt(ledge);
    const s = st.slots[0];
    let sawDown = false, sawActive = false, minY = s.y, left = false;
    for (let i = 0; i < 20; i++) {
      step(st, [press({ my: -1, attack: i === 0 }), NO_INPUT]);
      st.events.length = 0;
      if (s.action === 'attack_down') sawDown = true;
      if (s.actionStage === 'active') sawActive = true;
      if (s.y < top - 1) left = true;
      minY = Math.min(minY, s.y);
    }
    ok(`${label}: grounded Down+Attack enters attack_down, opens its window and never drops`,
      sawDown && sawActive && !left, `attack_down ${sawDown}, active ${sawActive}, dropped ${left}, minY ${minY.toFixed(1)} vs top ${top}`);
  }
  // 2. Down alone still drops
  {
    const st = onGroundAt(ledge);
    const s = st.slots[0];
    let dropped = false;
    for (let i = 0; i < 30; i++) {
      step(st, [press({ my: -1 }), NO_INPUT]);
      st.events.length = 0;
      if (s.y < top - 1) { dropped = true; break; }
    }
    ok(`${label}: Down alone still drops through`, dropped, `y ${s.y.toFixed(1)} vs top ${top}`);
  }
  // 3. Down held after the attack ends drops again
  {
    const st = onGroundAt(ledge);
    const s = st.slots[0];
    const total = FIGHTERS.blaze.moves.down.startup + FIGHTERS.blaze.moves.down.active + FIGHTERS.blaze.moves.down.recovery;
    for (let i = 0; i < total + 2; i++) { step(st, [press({ my: -1, attack: i === 0 }), NO_INPUT]); st.events.length = 0; }
    const yAfter = s.y;
    let dropped = false;
    for (let i = 0; i < 30; i++) {
      step(st, [press({ my: -1 }), NO_INPUT]);
      st.events.length = 0;
      if (s.y < top - 1) { dropped = true; break; }
    }
    ok(`${label}: Down held after the swing ends drops again`, dropped, `y after swing ${yAfter.toFixed(1)}, then ${s.y.toFixed(1)} vs top ${top}`);
  }
}
console.log(bad ? `\n${bad} FAILING` : '\nall Down+Attack checks passed');
process.exitCode = bad ? 1 : 0;
