// Throwaway: determinism and bot snapshot/restore round-trip on the real sim.
import { createMatch, step, stateHash, snapshot, restore, createBot } from '../../src/sim/index.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';

const IDS = Object.keys(FIGHTERS);

function mk(stageId, seed) {
  const slots = IDS.map((fighterId) => ({ fighterId, kind: 'bot' }));
  const state = createMatch({ seed, stageId, rules: { stocks: 3, startHealth: 100 }, slots });
  const bots = slots.map((_, i) => createBot(i, 5, seed));
  return { state, bots };
}

function frames(m, ticks, record) {
  for (let t = 0; t < ticks; t++) {
    const inputs = m.bots.map((b) => b.think(m.state));
    if (record) record.push(JSON.stringify(inputs));
    step(m.state, inputs);
    m.state.events.length = 0;
  }
}

const a = mk('plains', 42);
const ra = [];
frames(a, 900, ra);
const b = mk('plains', 42);
const rb = [];
frames(b, 900, rb);
let diff = 0;
for (let i = 0; i < ra.length; i++) if (ra[i] !== rb[i]) diff++;
console.log(`determinism: ${ra.length} frames, ${diff} differing, hash ${stateHash(a.state) === stateHash(b.state) ? 'equal' : 'DIFFERENT'}`);

const c = mk('citadel', 77);
frames(c, 300);
const savedState = snapshot(c.state);
const savedBots = c.bots.map((x) => x.snapshot());
const ref = [];
frames(c, 400, ref);

const d = mk('citadel', 77);
frames(d, 300);
d.state = restore(savedState);
d.bots.forEach((x, i) => x.restore(savedBots[i]));
const test = [];
frames(d, 400, test);
let rdiff = 0;
for (let i = 0; i < ref.length; i++) if (ref[i] !== test[i]) rdiff++;
console.log(`snapshot/restore: ${ref.length} frames after restore, ${rdiff} differ from an uninterrupted run`);
console.log(`final hashes ${stateHash(c.state) === stateHash(d.state) ? 'equal' : 'DIFFERENT'}`);
