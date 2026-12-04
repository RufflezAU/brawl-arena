// verify-sim: is qa's failing late-jump-grace test a real rule break or a stale ledge pick?
// `STAGES.plains.platforms.find(p => p.oneWay)` returned a thin slab before #107 and returns
// the main ground body now, so `walkOffLedge` walks off the floor instead of a ledge.
import { createMatch, step, makeInput, NO_INPUT } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { TUNING } from '../../src/sim/data/tuning.js';

const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });
function arena() {
  const st = createMatch({ seed: 1, stageId: 'plains', rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }] });
  while (st.phase !== 'fight') { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  st.slots[1].x = 900; st.slots[1].y = 0; st.events.length = 0;
  return st;
}
function run(ledge, wait) {
  const st = arena();
  const s = st.slots[0];
  const top = ledge.y + ledge.h;
  s.x = ledge.x + ledge.w + 2; s.y = top; s.vx = 0; s.vy = 0; s.onGround = true; s.groundId = ledge.id;
  // walk off the lip
  for (let i = 0; i < 40 && s.onGround; i++) { step(st, [press({ mx: 1 }), NO_INPUT]); st.events.length = 0; }
  for (let i = 0; i < wait; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  const first = [];
  step(st, [press({ jump: true }), NO_INPUT]); first.push(...st.events.map((e) => e.type)); st.events.length = 0;
  // mash until the next land event, as qa's untilLand does
  const air = [];
  let landed = false;
  for (let t = 0; t < 120 && !landed; t++) {
    step(st, [press({ jump: true }), NO_INPUT]);
    for (const e of st.events) { air.push(e.type); if (e.type === 'land') landed = true; }
    st.events.length = 0;
  }
  const granted = air.filter((t) => t === 'jump' || t === 'double_jump').length;
  const doubles = air.filter((t) => t === 'double_jump').length;
  return { first: first.filter((t) => t === 'jump' || t === 'double_jump'), granted, doubles, landed, stocks: s.stocks, jumpsLeft: s.jumpsLeft, y: +s.y.toFixed(1) };
}

const slab = STAGES.plains.platforms.find((p) => p.h <= 20);
const ground = STAGES.plains.platforms.find((p) => p.h > 20);
console.log('TUNING.lateJumpGrace =', TUNING.lateJumpGrace);
for (const [label, ledge] of [['thin slab p1', slab], ['main ground p0 (what find(oneWay) returns now)', ground]]) {
  for (const wait of [0, Math.floor(TUNING.lateJumpGrace / 2), Math.max(0, TUNING.lateJumpGrace - 1)]) {
    const r = run(ledge, wait);
    console.log(`${label.padEnd(46)} wait=${wait}  firstPress=${JSON.stringify(r.first)}  further=${r.granted} (double_jump ${r.doubles})  landed=${r.landed}  stocks=${r.stocks}  jumpsLeft=${r.jumpsLeft}  y=${r.y}`);
  }
}
