import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGE_IDS } from '../../src/sim/data/stages.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
let ring = 0, walk = 0, launched = 0, matches = 0;
const perStage = {};
for (const stageId of STAGE_IDS) {
  for (const level of [1, 5, 9]) {
    for (const seed of [1, 2, 3]) {
      matches++;
      const st = createMatch({ seed: seed * 31 + level, stageId, rules: { stocks: 3, startHealth: 100 },
        slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
      const bots = st.slots.map((s) => createBot(s.slot, level, 777 + s.slot));
      const lastHit = st.slots.map(() => -999);
      const stunned = st.slots.map(() => false);
      for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
        for (let i = 0; i < st.slots.length; i++) stunned[i] = st.slots[i].hitstunTicks > 0;
        step(st, bots.map((b) => b.think(st)));
        for (const e of st.events) {
          if (e.type === 'hit') lastHit[e.target] = st.tick;
          if (e.type === 'ko' && e.cause === 'ringout') {
            ring++;
            if (stunned[e.slot] || st.tick - lastHit[e.slot] <= 45) launched++;
            else { walk++; perStage[stageId] = (perStage[stageId] || 0) + 1; }
          }
        }
        st.events.length = 0;
      }
    }
  }
}
console.log(`${matches} matches: ${ring} ring-outs — ${launched} while stunned or within 45 ticks of a hit, ${walk} otherwise (${(100 * walk / Math.max(1, ring)).toFixed(1)}%)`);
console.log('walk-offs per stage', JSON.stringify(perStage));
