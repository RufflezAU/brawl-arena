import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
const ids = ['blaze', 'bruno', 'zip', 'mystic'];
const st = createMatch({ seed: 1235, stageId: 'crystal', rules: { stocks: 3, startHealth: 100 },
  slots: ids.map((fighterId) => ({ fighterId, kind: 'bot' })) });
const bots = st.slots.map((s) => createBot(s.slot, 1, 777 + s.slot));
for (let t = 0; t < 3200; t++) { step(st, bots.map((b) => b.think(st))); st.events.length = 0; }
const s = st.slots[3];
console.log('before', { x: s.x, y: s.y, vx: s.vx, vy: s.vy, onGround: s.onGround, groundId: s.groundId, action: s.action, hitstop: s.hitstopTicks, hitstun: s.hitstunTicks, drop: s.dropTicks, facing: s.facing });
for (let i = 0; i < 8; i++) {
  const f = bots[3].think(st);
  step(st, bots.map((b) => b.think(st)));
  st.events.length = 0;
  console.log(i, 'mx', f.mx, 'my', f.my, 'jump', f.jump, '->', 'x', s.x.toFixed(3), 'y', s.y.toFixed(3), 'vx', s.vx.toFixed(3), 'vy', s.vy.toFixed(3), 'onGround', s.onGround, 'groundId', s.groundId, 'action', s.action, 'actionTick', s.actionTick, 'actionTotal', s.actionTotal, 'hitstop', s.hitstopTicks);
}
const p7 = STAGES.crystal.platforms.find((q) => q.id === 'p7');
console.log('p7', JSON.stringify(p7), 'footHalfWidth 8 -> stands while', p7.x - 8, '<= x <=', p7.x + p7.w + 8);
