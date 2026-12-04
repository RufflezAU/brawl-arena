// verify-sim: count ring-outs that were not preceded by a hit (self-inflicted walk-offs).
// Run: node scratch/verify-sim/probe-walkoff.mjs
import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGE_IDS } from '../../src/sim/data/stages.js';

const ids = ['blaze', 'bruno', 'zip', 'mystic'];
let totalRing = 0, totalWalk = 0, worst = { walk: 0 };
for (const stageId of STAGE_IDS) {
  for (const level of [1, 5, 9]) {
    for (const seed of [1, 2, 3]) {
      const st = createMatch({ seed: seed * 31 + level, stageId, rules: { stocks: 3, startHealth: 100 },
        slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
      const bots = st.slots.map((s) => createBot(s.slot, level, 777 + s.slot));
      const lastHit = st.slots.map(() => -999);
      let ring = 0, walk = 0;
      for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
        step(st, bots.map((b) => b.think(st)));
        for (const e of st.events) {
          if (e.type === 'hit') lastHit[e.target] = st.tick;
          if (e.type === 'ko' && e.cause === 'ringout') {
            ring++;
            if (st.tick - lastHit[e.slot] > 90) walk++;
          }
        }
        st.events.length = 0;
      }
      totalRing += ring; totalWalk += walk;
      if (walk > worst.walk) worst = { walk, stageId, level, seed };
    }
  }
}
console.log(`63 matches: ${totalRing} ring-outs, ${totalWalk} with no hit in the previous 90 ticks (self-inflicted) = ${(100 * totalWalk / Math.max(1, totalRing)).toFixed(1)}%`);
console.log('worst case', JSON.stringify(worst));
