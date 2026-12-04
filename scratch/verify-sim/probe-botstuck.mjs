import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
const st = createMatch({ seed: 1235, stageId: 'crystal', rules: { stocks: 3, startHealth: 100 },
  slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
const bots = st.slots.map((s) => createBot(s.slot, 1, 777 + s.slot));
const last = st.slots.map(() => ({ x: 0, y: 0, still: 0 }));
let reported = 0;
for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
  step(st, bots.map((b) => b.think(st)));
  st.events.length = 0;
  st.slots.forEach((s, i) => {
    const d = Math.hypot(s.x - last[i].x, s.y - last[i].y);
    if (d < 0.5 && !s.eliminated) last[i].still++; else last[i].still = 0;
    last[i].x = s.x; last[i].y = s.y;
    if (last[i].still === 600 && reported < 3) {
      reported++;
      const p = STAGES.crystal.platforms.filter((q) => s.x >= q.x - 8 && s.x <= q.x + q.w + 8)
        .map((q) => `${q.id}[${q.x}..${q.x + q.w}] top=${q.y + q.h} oneWay=${q.oneWay}`).join(' | ');
      console.log(`slot ${i} (${s.fighterId}) frozen at tick ${st.tick}: x=${s.x.toFixed(1)} y=${s.y.toFixed(1)} onGround=${s.onGround} groundId=${s.groundId} action=${s.action} stocks=${s.stocks} health=${s.health.toFixed(0)}`);
      console.log(`   platforms under that x: ${p}`);
      console.log(`   frame: ${JSON.stringify(bots[i].think(st))}`);
    }
  });
}
