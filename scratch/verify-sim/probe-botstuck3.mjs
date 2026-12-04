import { createMatch, step, createBot } from '../../src/sim/index.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
const st = createMatch({ seed: 1235, stageId: 'crystal', rules: { stocks: 3, startHealth: 100 },
  slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
const bots = st.slots.map((s) => createBot(s.slot, 1, 777 + s.slot));
for (let t = 0; t < 3190; t++) { step(st, bots.map((b) => b.think(st))); st.events.length = 0; }
const s = st.slots[3];
for (let i = 0; i < 8; i++) {
  const f = bots[3].think(st);
  const snap = bots[3].snapshot();
  step(st, bots.map((b) => b.think(st)));
  st.events.length = 0;
  console.log(i, 'tick', st.tick, 'mx', f.mx, 'jump', f.jump, 'plan', JSON.stringify(snap.plan), 'x', s.x.toFixed(2), 'onGround', s.onGround, 'groundId', s.groundId);
}
