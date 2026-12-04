import { createMatch, step } from '../../src/sim/index.js';
import { createBot } from './bots-debug.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
const st = createMatch({ seed: 1235, stageId: 'crystal', rules: { stocks: 3, startHealth: 100 },
  slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
const bots = st.slots.map((s) => createBot(s.slot, 1, 777 + s.slot));
for (let t = 0; t < 3190; t++) { step(st, bots.map((b) => b.think(st))); st.events.length = 0; }
globalThis.__dbgSlot = 3;
for (let i = 0; i < 6; i++) {
  const f = bots[3].think(st);
  console.log('frame', i, 'mx', f.mx, 'my', f.my, 'attack', f.attack, '| x', st.slots[3].x.toFixed(2), 'facing', st.slots[3].facing);
  step(st, bots.map((b) => b.think(st)));
  st.events.length = 0;
}
