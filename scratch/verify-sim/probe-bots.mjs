// verify-sim: bots determinism + snapshot/restore round-trip probe.
// Run: node scratch/verify-sim/probe-bots.mjs
import { createBot } from '../../src/sim/bots.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { ITEMS } from '../../src/sim/data/items.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';

// A deterministic fake world in the contract's state shape. No sim needed: the bot only
// reads public slot fields, items, projectiles and the stage.
function world(tick) {
  const stage = STAGES.plains;
  const ground = stage.platforms[0];
  const top = ground.y + ground.h;
  return {
    tick,
    phase: 'fight',
    stageId: 'plains',
    slots: [
      {
        slot: 0, fighterId: 'blaze', kind: 'bot', stocks: 3, health: 100 - (tick % 40), eliminated: false,
        spectator: false, x: 300 + ((tick * 3) % 200), y: top, vx: 3, vy: 0, facing: 1, onGround: true,
        jumpsLeft: 2, action: 'idle', actionTick: 0, actionTotal: 0, charge01: 0, invulnTicks: 0,
        hitstunTicks: 0, heldItem: null, itemAmmo: 0, respawnTicks: 0,
      },
      {
        slot: 1, fighterId: 'bruno', kind: 'human', stocks: 3, health: 100, eliminated: false,
        spectator: false, x: 520 - ((tick * 2) % 150), y: top, vx: -2, vy: 0, facing: -1, onGround: true,
        jumpsLeft: 2, action: 'idle', actionTick: 0, actionTotal: 0, charge01: 0, invulnTicks: 0,
        hitstunTicks: 0, heldItem: null, itemAmmo: 0, respawnTicks: 0,
      },
    ],
    projectiles: [],
    items: [
      { id: 1, kind: 'bomb', x: 420, y: top + ITEMS.bomb.size || top + 10, state: 'idle', fuseTicks: 0, ammo: 0 },
      { id: 2, kind: 'blaster', x: 600, y: top + 10, state: 'idle', fuseTicks: 0, ammo: 0 },
    ],
    events: [],
  };
}

function run(bot, from, to, collect) {
  for (let t = from; t < to; t++) collect.push(JSON.stringify(bot.think(world(t))));
}

// 1. same seed, same world -> identical frames
const a = createBot(0, 5, 12345);
const b = createBot(0, 5, 12345);
const fa = [], fb = [];
run(a, 0, 400, fa);
run(b, 0, 400, fb);
let diff = 0;
for (let i = 0; i < fa.length; i++) if (fa[i] !== fb[i]) diff++;
console.log(`determinism: ${fa.length} frames, ${diff} differing`);

// 2. snapshot/restore round trip
const c = createBot(0, 5, 12345);
const fc = [];
run(c, 0, 400, fc);
const snap = JSON.parse(JSON.stringify(c.snapshot()));
const d = createBot(0, 5, 999); // different seed: restore must overwrite everything
d.restore(snap);
const fd = [];
run(d, 400, 800, fd);
const e = createBot(0, 5, 12345);
const fe = [];
run(e, 0, 800, fe);
let drift = 0;
for (let i = 0; i < fd.length; i++) if (fd[i] !== fe[400 + i]) drift++;
console.log(`snapshot/restore: ${fd.length} frames after restore, ${drift} differ from an uninterrupted run`);

// 3. item field names the bot reads
console.log('ITEMS.bomb.throwSpeedX =', ITEMS.bomb.throwSpeedX, ' ITEMS.bomb.throw =', JSON.stringify(ITEMS.bomb.throw));
console.log('ITEMS.bomb.fuseTicks =', ITEMS.bomb.fuseTicks, ' ITEMS.blaster.projectile.speed =', ITEMS.blaster.projectile && ITEMS.blaster.projectile.speed);
console.log('FIGHTERS.blaze.stats keys =', Object.keys(FIGHTERS.blaze.stats).join(','));
