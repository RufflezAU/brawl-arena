// verify-sim: self-inflicted ring-outs. A ring-out counts as a walk-off when the fighter has
// not been hit since it last stood on the ground (land/respawn), i.e. nothing launched it.
import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGE_IDS } from '../../src/sim/data/stages.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
let ring = 0, walk = 0, matches = 0;
const perStage = {}, perLevel = {};
for (const stageId of STAGE_IDS) {
  for (const level of [1, 5, 9]) {
    for (const seed of [1, 2, 3]) {
      matches++;
      const st = createMatch({ seed: seed * 31 + level, stageId, rules: { stocks: 3, startHealth: 100 },
        slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
      const bots = st.slots.map((s) => createBot(s.slot, level, 777 + s.slot));
      const launched = st.slots.map(() => false);
      for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
        step(st, bots.map((b) => b.think(st)));
        for (const e of st.events) {
          if (e.type === 'hit') launched[e.target] = true;
          else if (e.type === 'land' || e.type === 'respawn') launched[e.slot] = false;
          else if (e.type === 'ko' && e.cause === 'ringout') {
            ring++;
            if (!launched[e.slot]) { walk++; perStage[stageId] = (perStage[stageId] || 0) + 1; perLevel[level] = (perLevel[level] || 0) + 1; }
          }
        }
        st.events.length = 0;
      }
    }
  }
}
console.log(`${matches} matches: ${ring} ring-outs, ${walk} with no hit since the fighter last stood on the ground (${(100 * walk / Math.max(1, ring)).toFixed(1)}%)`);
console.log('per stage', JSON.stringify(perStage));
console.log('per level', JSON.stringify(perLevel));
