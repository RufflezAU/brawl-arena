// Throwaway: recovery scenarios on the real sim. Each case puts one live bot in
// a specific bad position and reports whether it gets back onto a platform.
import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';

const cases = [
  { name: 'below a solid lip (plains main, left)', stage: 'plains', x: 200, y: -520, vx: -2, vy: -4 },
  { name: 'below a lip, further out', stage: 'plains', x: 120, y: -560, vx: -3, vy: -6 },
  { name: 'under the stage, within jump reach', stage: 'plains', x: 480, y: -580, vx: 0, vy: -3 },
  { name: 'under the stage, near the lip', stage: 'plains', x: 300, y: -580, vx: 0, vy: -3 },
  { name: 'deep under the stage (out of jump reach)', stage: 'plains', x: 480, y: -610, vx: 0, vy: -3 },
  { name: 'over a wide gap (isles, between mains)', stage: 'isles', x: 480, y: -470, vx: 0, vy: -2 },
  { name: 'launched far left (citadel)', stage: 'citadel', x: 120, y: -700, vx: -6, vy: 2 },
  { name: 'launched far right (forge)', stage: 'forge', x: 2200, y: -700, vx: 6, vy: 2 },
  { name: 'high above a one-way ledge (towers p4)', stage: 'towers', x: 480, y: -100, vx: 3, vy: 0 },
  { name: 'deep under a ledge (neon)', stage: 'neon', x: 1000, y: -900, vx: 0, vy: -6 },
  { name: 'under a ground body, mid-stage (citadel)', stage: 'citadel', x: 900, y: -1000, vx: 0, vy: -4 },
];

function run(c) {
  const state = createMatch({
    seed: 11,
    stageId: c.stage,
    rules: { stocks: 3, startHealth: 100 },
    slots: ['blaze', 'bruno', 'zip', 'mystic'].map((fighterId) => ({ fighterId, kind: 'bot' })),
  });
  for (let i = 1; i < state.slots.length; i++) {
    state.slots[i].stocks = 0;
    state.slots[i].eliminated = true;
    state.slots[i].spectator = true;
  }
  state.phase = 'fight';
  state.countdown = 0;
  const s = state.slots[0];
  s.x = c.x;
  s.y = c.y;
  s.vx = c.vx;
  s.vy = c.vy;
  s.onGround = false;
  s.groundId = null;
  s.jumpsLeft = 2;
  s.hitstunTicks = 0;
  s.invulnTicks = 0;
  const bot = createBot(0, 9, 11);
  const plats = STAGES[c.stage].platforms.map((p) => ({ id: p.id, x0: p.x, x1: p.x + p.w, top: p.y + p.h }));
  let landedOn = null;
  let landedTick = -1;
  let ringout = false;
  for (let t = 0; t < 400; t++) {
    step(state, [bot.think(state)]);
    for (const ev of state.events) if (ev.type === 'ko' && ev.slot === 0) ringout = true;
    state.events.length = 0;
    if (ringout) break;
    if (s.onGround && !landedOn) {
      const p = plats.find((q) => s.x >= q.x0 - 8 && s.x <= q.x1 + 8 && Math.abs(q.top - s.y) < 1);
      landedOn = p ? p.id : 'unknown';
      landedTick = state.tick;
      break;
    }
  }
  return { landedOn, landedTick, ringout, stocks: s.stocks };
}

for (const c of cases) {
  const r = run(c);
  console.log(
    `${c.name.padEnd(46)} -> ${r.ringout ? 'RINGOUT' : 'landed ' + r.landedOn} @tick ${r.landedTick} (stocks ${r.stocks})`,
  );
}
