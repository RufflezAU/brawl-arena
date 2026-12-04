// verify-sim: damage fidelity probe. Run: node scratch/verify-sim/probe-damage.mjs
// Compares the damage the simulation applies against the reference's
//   hit(): dmg *= 1.4; kb = (4 + pct*0.13 + dmg*0.3) * m / weight
// and against data's own convention (fighters.js header, board #38 point 3):
//   move.damage and projectile.damage ALREADY include the fighter's TY.d, so only
//   TUNING.damageScale (1.4) may be applied.
import { createMatch, step, makeInput, NO_INPUT } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';
import { ITEMS } from '../../src/sim/data/items.js';

const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });

function two(a, b) {
  const st = createMatch({
    seed: 7, stageId: 'plains', rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: a, kind: 'human' }, { fighterId: b, kind: 'human' }],
  });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  const top = STAGES.plains.platforms[0].y + STAGES.plains.platforms[0].h;
  const [p, q] = st.slots;
  p.x = 400; p.y = top; p.vx = 0; p.vy = 0; p.onGround = true; p.facing = 1; p.invulnTicks = 0;
  q.x = 430; q.y = top; q.vx = 0; q.vy = 0; q.onGround = true; q.invulnTicks = 0;
  return st;
}

let bad = 0;
const row = (label, measured, expected) => {
  const ok = Math.abs(measured - expected) < 1e-9;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'BAD '} ${label.padEnd(34)} measured ${measured.toFixed(4)}  expected ${expected.toFixed(4)}`);
};

console.log('melee forward, target Bruno (weight 1.3), reference = 6 * TY.d * 1.4');
for (const id of Object.keys(FIGHTERS)) {
  const st = two(id, 'bruno');
  let hit = null;
  for (let i = 0; i < 30; i++) {
    step(st, [press({ attack: i === 0 }), NO_INPUT]);
    const h = st.events.find((e) => e.type === 'hit');
    if (h) hit = h;
    st.events.length = 0;
  }
  row(`${id} forward`, hit.damage, 6 * FIGHTERS[id].stats.damageScale * 1.4);
}

console.log('\nspecial shot (uncharged), reference = 4 * TY.d * 1.4');
for (const id of Object.keys(FIGHTERS)) {
  const st = two(id, 'bruno');
  st.slots[1].x = 700;
  step(st, [press({ special: true }), NO_INPUT]); st.events.length = 0;
  step(st, [press({ special: false }), NO_INPUT]); st.events.length = 0;
  let hit = null;
  for (let i = 0; i < 60; i++) {
    step(st, [NO_INPUT, NO_INPUT]);
    const h = st.events.find((e) => e.type === 'hit');
    if (h) hit = h;
    st.events.length = 0;
  }
  row(`${id} special`, hit.damage, 4 * FIGHTERS[id].stats.damageScale * 1.4);
}

console.log('\nweapon swings by Blaze, reference = 6 * 1 * 1.4 * ITEMS[kind].damageMult');
for (const [label, item] of [['unarmed', null], ['bat', 'bat'], ['hammer', 'hammer']]) {
  const st = two('blaze', 'bruno');
  if (item) { st.slots[0].heldItem = item; st.slots[0].itemAmmo = ITEMS[item].uses; }
  let hit = null;
  for (let i = 0; i < 40; i++) {
    step(st, [press({ attack: i === 0 }), NO_INPUT]);
    const h = st.events.find((e) => e.type === 'hit');
    if (h) hit = h;
    st.events.length = 0;
  }
  row(`${label} swing`, hit.damage, 6 * 1.4 * (item ? ITEMS[item].damageMult : 1));
}

console.log('\nblaster shot and bomb, reference has no fighter scale');
{
  const st = two('bruno', 'bruno');
  st.slots[0].heldItem = 'blaster'; st.slots[0].itemAmmo = 14;
  let hit = null;
  for (let i = 0; i < 40; i++) {
    step(st, [press({ attack: true }), NO_INPUT]);
    const h = st.events.find((e) => e.type === 'hit');
    if (h) hit = h;
    st.events.length = 0;
  }
  row('blaster shot', hit ? hit.damage : NaN, 3 * 1.4);
}

console.log(bad ? `\n${bad} mismatching row(s)` : '\nall rows match the reference');
process.exitCode = bad ? 1 : 0;
