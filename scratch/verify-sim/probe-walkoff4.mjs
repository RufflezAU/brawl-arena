import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGE_IDS } from '../../src/sim/data/stages.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
let ring = 0, walked = 0, jumpedOff = 0, matches = 0;
const perStage = {};
for (const stageId of STAGE_IDS) {
  for (const level of [1, 5, 9]) {
    for (const seed of [1, 2, 3]) {
      matches++;
      const st = createMatch({ seed: seed * 31 + level, stageId, rules: { stocks: 3, startHealth: 100 },
        slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
      const bots = st.slots.map((s) => createBot(s.slot, level, 777 + s.slot));
      const launched = st.slots.map(() => false);
      const jumped = st.slots.map(() => false);
      for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
        step(st, bots.map((b) => b.think(st)));
        for (const e of st.events) {
          if (e.type === 'hit') launched[e.target] = true;
          else if (e.type === 'jump' || e.type === 'double_jump') jumped[e.slot] = true;
          else if (e.type === 'land' || e.type === 'respawn') { launched[e.slot] = false; jumped[e.slot] = false; }
          else if (e.type === 'ko' && e.cause === 'ringout') {
            ring++;
            if (!launched[e.slot]) {
              if (jumped[e.slot]) jumpedOff++; else walked++;
              perStage[stageId] = (perStage[stageId] || 0) + 1;
            }
          }
        }
        st.events.length = 0;
      }
    }
  }
}
console.log(`${matches} matches: ${ring} ring-outs; ${walked + jumpedOff} self-inflicted (${(100 * (walked + jumpedOff) / Math.max(1, ring)).toFixed(1)}%) = ${walked} walked off a ledge with no jump, ${jumpedOff} jumped off and never recovered`);
console.log('self-inflicted per stage', JSON.stringify(perStage));
