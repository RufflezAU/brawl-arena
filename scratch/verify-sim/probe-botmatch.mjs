// verify-sim: full bot matches on all seven stages. Run: node scratch/verify-sim/probe-botmatch.mjs
import { createMatch, step, createBot, stateHash } from '../../src/sim/index.js';
import { STAGES, STAGE_IDS } from '../../src/sim/data/stages.js';

const ids = ['blaze', 'bruno', 'zip', 'mystic'];
let bad = 0;
for (const stageId of STAGE_IDS) {
  for (const level of [1, 5, 9]) {
    const st = createMatch({ seed: 1234 + level, stageId, rules: { stocks: 3, startHealth: 100 },
      slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
    const bots = st.slots.map((s) => createBot(s.slot, level, 777 + s.slot));
    const last = st.slots.map(() => ({ x: 0, y: 0, still: 0, maxStill: 0 }));
    let ringouts = 0, kos = 0, ticks = 0;
    for (let t = 0; t < 60 * 240 && st.phase !== 'over'; t++) {
      step(st, bots.map((b) => b.think(st)));
      ticks++;
      for (const e of st.events) { if (e.type === 'ko') { if (e.cause === 'ringout') ringouts++; else kos++; } }
      st.events.length = 0;
      st.slots.forEach((s, i) => {
        const d = Math.hypot(s.x - last[i].x, s.y - last[i].y);
        if (d < 0.5 && !s.eliminated) { last[i].still++; if (last[i].still > last[i].maxStill) last[i].maxStill = last[i].still; }
        else last[i].still = 0;
        last[i].x = s.x; last[i].y = s.y;
      });
    }
    const done = st.phase === 'over';
    const maxStill = Math.max(...last.map((l) => l.maxStill));
    const ok = done && maxStill < 600;
    if (!ok) bad++;
    console.log(`${ok ? 'ok  ' : 'BAD '} ${stageId.padEnd(8)} L${level} ${done ? 'ended' : 'NOT ENDED'} at tick ${ticks}  winner=${st.winner} draw=${st.draw}  ringouts=${ringouts} healthKos=${kos}  longestStill=${maxStill} ticks  hash=${stateHash(st)}`);
  }
}
console.log(bad ? `\n${bad} bad case(s)` : '\nall bot matches ended and no bot froze');
