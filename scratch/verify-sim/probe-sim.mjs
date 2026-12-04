// verify-sim: determinism + rules probe against src/sim/index.js.
// Run: node scratch/verify-sim/probe-sim.mjs
// Nothing here edits the simulation; it only calls the public API and, for the rules
// probes, sets up initial conditions on a state it created itself.
import * as sim from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { SLOT_KEYS, PROJECTILE_KEYS, ITEM_KEYS } from '../../src/sim/snapshot.js';

const { createMatch, step, snapshot, restore, stateHash, makeInput, NO_INPUT } = sim;

let fails = 0;
const ok = (name, cond, detail = '') => {
  console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? ' — ' + detail : ''}`);
  if (!cond) fails++;
};

function mulberry32(a) {
  let s = a | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SLOTS4 = [
  { fighterId: 'blaze', kind: 'human' },
  { fighterId: 'bruno', kind: 'human' },
  { fighterId: 'zip', kind: 'human' },
  { fighterId: 'mystic', kind: 'human' },
];
const SLOTS8 = ['blaze', 'bruno', 'zip', 'mystic', 'blaze', 'bruno', 'zip', 'mystic']
  .map((fighterId) => ({ fighterId, kind: 'human' }));

function mkInputFrame(rnd) {
  const r = rnd();
  return makeInput({
    mx: r < 0.4 ? -1 : r < 0.8 ? 1 : 0,
    my: rnd() < 0.2 ? 1 : rnd() < 0.2 ? -1 : 0,
    jump: rnd() < 0.3,
    attack: rnd() < 0.35,
    special: rnd() < 0.25,
  });
}

// ---------------------------------------------------------------- determinism
{
  const N = 900;
  const runOnce = (seed) => {
    const st = createMatch({ seed, stageId: 'neon', rules: { stocks: 3, startHealth: 100 }, slots: SLOTS4 });
    const rnd = mulberry32(seed ^ 0x5eed);
    const hashes = [];
    for (let t = 0; t < N; t++) {
      step(st, [0, 1, 2, 3].map(() => mkInputFrame(rnd)));
      st.events.length = 0;
      hashes.push(stateHash(st));
    }
    return hashes;
  };
  const a = runOnce(4242);
  const b = runOnce(4242);
  let firstDiff = -1;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { firstDiff = i; break; }
  ok('determinism: two runs, same seed + same inputs, identical hashes', firstDiff < 0,
    firstDiff < 0 ? `${a.length} ticks, last hash ${a[a.length - 1]}` : `first divergence at tick ${firstDiff}`);

  const st = createMatch({ seed: 4242, stageId: 'neon', rules: { stocks: 3, startHealth: 100 }, slots: SLOTS4 });
  const rnd = mulberry32(4242 ^ 0x5eed);
  const inputs = [];
  for (let t = 0; t < N; t++) inputs.push([0, 1, 2, 3].map(() => mkInputFrame(rnd)));
  let roundTripFails = 0;
  let contDiff = -1;
  let restored = null;
  let missingKeys = new Set();
  for (let t = 0; t < N; t++) {
    step(st, inputs[t]);
    st.events.length = 0;
    const snap = JSON.parse(JSON.stringify(snapshot(st)));
    if (stateHash(restore(snap)) !== stateHash(st)) roundTripFails++;
    if (t === 300) restored = restore(JSON.parse(JSON.stringify(snapshot(st))));
    // every live field must be carried by the snapshot key lists
    if (t % 50 === 0) {
      for (const k of Object.keys(st)) if (!(k in snap)) missingKeys.add('state.' + k);
      for (const s of st.slots) for (const k of Object.keys(s)) if (!SLOT_KEYS.includes(k)) missingKeys.add('slot.' + k);
      for (const p of st.projectiles) for (const k of Object.keys(p)) if (!PROJECTILE_KEYS.includes(k)) missingKeys.add('projectile.' + k);
      for (const it of st.items) for (const k of Object.keys(it)) if (!ITEM_KEYS.includes(k)) missingKeys.add('item.' + k);
    }
  }
  const fresh = createMatch({ seed: 4242, stageId: 'neon', rules: { stocks: 3, startHealth: 100 }, slots: SLOTS4 });
  const rnd2 = mulberry32(4242 ^ 0x5eed);
  for (let t = 0; t < N; t++) {
    step(fresh, [0, 1, 2, 3].map(() => mkInputFrame(rnd2)));
    fresh.events.length = 0;
    if (t > 300 && restored) {
      step(restored, inputs[t]);
      restored.events.length = 0;
      if (stateHash(restored) !== stateHash(fresh) && contDiff < 0) contDiff = t;
    }
  }
  ok('snapshot/restore: hash identical after a JSON round trip, every tick', roundTripFails === 0, `${roundTripFails} failing ticks of ${N}`);
  ok('snapshot/restore: a restored state continues identically', contDiff < 0, contDiff < 0 ? 'no divergence' : `diverged at tick ${contDiff}`);
  ok('snapshot covers every live field', missingKeys.size === 0, missingKeys.size ? [...missingKeys].join(', ') : 'no field outside the snapshot key lists');
}

// ---------------------------------------------------------------- rules helpers
function twoSlotMatch(stageId = 'plains') {
  const st = createMatch({
    seed: 7, stageId, rules: { stocks: 3, startHealth: 100 },
    slots: [{ fighterId: 'blaze', kind: 'human' }, { fighterId: 'bruno', kind: 'human' }],
  });
  for (let i = 0; i < 400 && st.phase !== 'fight'; i++) { step(st, [NO_INPUT, NO_INPUT]); st.events.length = 0; }
  return st;
}
const idle = () => [NO_INPUT, NO_INPUT];
const press = (o) => makeInput({ mx: 0, my: 0, jump: false, attack: false, special: false, ...o });

// ---------------------------------------------------------------- one stock per KO
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  const s0 = st.slots[0];
  const before = s0.stocks;
  s0.x = stage.blast.right + 50;
  const evs = [];
  for (let i = 0; i < 5; i++) { step(st, idle()); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  const kos = evs.filter((e) => e.type === 'ko' && e.slot === 0).length;
  const lost = evs.filter((e) => e.type === 'stock_lost' && e.slot === 0).length;
  ok('one stock per ring-out', s0.stocks === before - 1 && kos === 1 && lost === 1,
    `stocks ${before}->${s0.stocks}, ko events ${kos}, stock_lost events ${lost}`);
}

// ---------------------------------------------------------------- invulnerability and hit dedup
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  const top = stage.platforms[0].y + stage.platforms[0].h;
  const [a, b] = st.slots;
  a.x = 400; a.y = top; a.vx = 0; a.vy = 0; a.facing = 1; a.onGround = true;
  b.x = 430; b.y = top; b.vx = 0; b.vy = 0; b.onGround = true;
  b.invulnTicks = 120;
  const hits = [];
  for (let i = 0; i < 30; i++) {
    step(st, [press({ attack: i === 0 }), NO_INPUT]);
    hits.push(...st.events.filter((e) => e.type === 'hit').map((e) => ({ ...e })));
    st.events.length = 0;
  }
  ok('respawn invulnerability blocks hits', hits.length === 0, `${hits.length} hit events while invulnerable`);

  const st2 = twoSlotMatch();
  const [a2, b2] = st2.slots;
  a2.x = 400; a2.y = top; a2.vx = 0; a2.vy = 0; a2.facing = 1; a2.onGround = true;
  b2.x = 430; b2.y = top; b2.vx = 0; b2.vy = 0; b2.onGround = true;
  b2.invulnTicks = 0;
  const hits2 = [];
  for (let i = 0; i < 30; i++) {
    step(st2, [press({ attack: i === 0 }), NO_INPUT]);
    hits2.push(...st2.events.filter((e) => e.type === 'hit').map((e) => ({ ...e })));
    st2.events.length = 0;
  }
  ok('one attack resolves exactly one hit per target', hits2.length === 1, `${hits2.length} hit events over the whole active window`);
}

// ---------------------------------------------------------------- late-jump grace
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  const p = stage.platforms.find((q) => q.h <= 20) || stage.platforms[0];
  const top = p.y + p.h;
  const s = st.slots[0];
  s.x = p.x + p.w + 2; s.y = top; s.vx = 0; s.vy = 0; s.onGround = true; s.jumpsLeft = 2;
  let off = 0;
  for (let i = 0; i < 20 && s.onGround; i++) { step(st, [press({ mx: 1 }), NO_INPUT]); st.events.length = 0; off++; }
  const jumps = [];
  for (let i = 0; i < 7; i++) { step(st, [press({ jump: true }), NO_INPUT]); jumps.push(...st.events.map((e) => e.type)); st.events.length = 0; }
  const doubleJumps = jumps.filter((t) => t === 'double_jump').length;
  const jumpsTotal = jumps.filter((t) => t === 'jump' || t === 'double_jump').length;
  ok('late-jump grace never grants an extra aerial jump', doubleJumps <= 1 && jumpsTotal <= 2,
    `left the ledge after ${off} ticks, jump events ${jumpsTotal}, double_jump ${doubleJumps}, jumpsLeft ${s.jumpsLeft}`);
}

// ---------------------------------------------------------------- one-way platforms both ways
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  const p = stage.platforms.find((q) => q.h <= 20);
  const top = p.y + p.h;
  const s = st.slots[0];
  const ground = stage.platforms[0];
  s.x = p.x + p.w / 2; s.y = ground.y + ground.h; s.vx = 0; s.vy = 0; s.onGround = true;
  let landedAbove = false;
  for (let i = 0; i < 120; i++) {
    step(st, [press({ jump: i % 20 === 0 }), NO_INPUT]);
    st.events.length = 0;
    if (s.onGround && Math.abs(s.y - top) < 1e-6) { landedAbove = true; break; }
  }
  ok('one-way platform: pass up through it and land on top', landedAbove, `y=${s.y} top=${top}`);

  // stand on it directly, let any buffered jump expire, then hold down
  const st2 = twoSlotMatch();
  const s2 = st2.slots[0];
  s2.x = p.x + p.w / 2; s2.y = top; s2.vx = 0; s2.vy = 0; s2.onGround = true; s2.jumpsLeft = 2;
  for (let i = 0; i < 10; i++) { step(st2, idle()); st2.events.length = 0; }
  let dropped = false;
  for (let i = 0; i < 30; i++) {
    step(st2, [press({ my: -1 }), NO_INPUT]);
    st2.events.length = 0;
    if (s2.onGround && s2.y < top - 1) { dropped = true; break; }
  }
  ok('one-way platform: drop through from above', dropped, `y=${s2.y} top=${top}`);
}

// ---------------------------------------------------------------- simultaneous final-stock KOs -> draw
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  for (const s of st.slots) s.stocks = 1;
  st.slots[0].x = stage.blast.left - 50;
  st.slots[1].x = stage.blast.right + 50;
  const evs = [];
  for (let i = 0; i < 5; i++) { step(st, idle()); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  const end = evs.find((e) => e.type === 'match_end');
  ok('simultaneous final-stock KOs produce an explicit draw',
    !!end && (end.winner === null || end.winner === undefined) && end.draw === true && st.phase === 'over',
    `match_end ${JSON.stringify(end)} phase=${st.phase} winner=${JSON.stringify(st.winner)}`);
}

// ---------------------------------------------------------------- charge release and charge_ready
{
  const st = twoSlotMatch();
  st.slots[1].invulnTicks = 9999;
  const evs = [];
  for (let i = 0; i < 70; i++) { step(st, [press({ special: true }), NO_INPUT]); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  step(st, [press({ special: false }), NO_INPUT]);
  evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0;
  const spawned = evs.filter((e) => e.type === 'projectile_spawn').length;
  const ready = evs.filter((e) => e.type === 'charge_ready').length;
  const release = evs.filter((e) => e.type === 'charge_release').length;
  ok('full charge: charge_ready once, release fires exactly one projectile',
    spawned === 1 && ready === 1 && release === 1,
    `projectile_spawn ${spawned}, charge_ready ${ready}, charge_release ${release}`);

  const st2 = twoSlotMatch();
  st2.slots[1].invulnTicks = 9999;
  const evs2 = [];
  step(st2, [press({ special: true }), NO_INPUT]); evs2.push(...st2.events.map((e) => ({ ...e }))); st2.events.length = 0;
  step(st2, [press({ special: false }), NO_INPUT]); evs2.push(...st2.events.map((e) => ({ ...e }))); st2.events.length = 0;
  ok('tap special fires the base shot', evs2.filter((e) => e.type === 'projectile_spawn').length === 1,
    `projectile_spawn ${evs2.filter((e) => e.type === 'projectile_spawn').length}`);
}

// ---------------------------------------------------------------- projectile expiry
{
  const st = twoSlotMatch();
  st.slots[1].invulnTicks = 9999; // nothing for the shot to hit
  const evs = [];
  step(st, [press({ special: true }), NO_INPUT]); st.events.length = 0;
  step(st, [press({ special: false }), NO_INPUT]); st.events.length = 0;
  for (let i = 0; i < 200; i++) { step(st, idle()); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  const expired = evs.filter((e) => e.type === 'projectile_expire').length;
  ok('projectile expires on its own lifetime', expired === 1 && st.projectiles.length === 0,
    `projectile_expire ${expired}, live projectiles ${st.projectiles.length}`);
}

// ---------------------------------------------------------------- held fire
{
  const st = twoSlotMatch();
  st.slots[1].invulnTicks = 9999;
  const s = st.slots[0];
  s.heldItem = 'blaster';
  s.itemAmmo = 14;
  const evs = [];
  for (let i = 0; i < 60; i++) { step(st, [press({ attack: true }), NO_INPUT]); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  const shots = evs.filter((e) => e.type === 'projectile_spawn').length;
  ok('blaster held fire shoots repeatedly and spends the magazine', shots >= 5 && s.itemAmmo < 14,
    `${shots} shots in 60 ticks, ammo left ${s.itemAmmo}, heldItem ${s.heldItem}`);
}

// ---------------------------------------------------------------- simultaneous pickup claim
{
  const st = twoSlotMatch();
  const stage = STAGES[st.stageId];
  const top = stage.platforms[0].y + stage.platforms[0].h;
  const [a, b] = st.slots;
  a.x = 400; a.y = top; a.vx = 0; a.vy = 0; a.onGround = true;
  b.x = 404; b.y = top; b.vx = 0; b.vy = 0; b.onGround = true;
  st.items.push({ id: 900, kind: 'bat', owner: -1, x: 402, y: top + 16, vx: 0, vy: 0, state: 'idle', fuseTicks: 0, ammo: 6, age: 0 });
  const evs = [];
  for (let i = 0; i < 5; i++) { step(st, idle()); evs.push(...st.events.map((e) => ({ ...e }))); st.events.length = 0; }
  const pickups = evs.filter((e) => e.type === 'pickup');
  const holders = [a.heldItem, b.heldItem].filter(Boolean).length;
  ok('a contested pickup resolves once', pickups.length === 1 && holders === 1 && st.items.length === 0,
    `pickup events ${pickups.length}, holders ${holders}, items left ${st.items.length}`);
}

// ---------------------------------------------------------------- events per tick in an 8-fighter scramble
{
  const st = createMatch({ seed: 99, stageId: 'forge', rules: { stocks: 3, startHealth: 100 }, slots: SLOTS8 });
  const rnd = mulberry32(99);
  let maxPerTick = 0;
  let maxAt = 0;
  for (let t = 0; t < 3000 && st.phase !== 'over'; t++) {
    step(st, SLOTS8.map(() => mkInputFrame(rnd)));
    if (st.events.length > maxPerTick) { maxPerTick = st.events.length; maxAt = st.tick; }
    st.events.length = 0;
  }
  ok('events per tick stay under the protocol id stride of 64', maxPerTick < 64,
    `max ${maxPerTick} events in one tick (tick ${maxAt}) over a random 8-fighter Forge match`);
}

console.log(fails ? `\n${fails} FAILING CHECK(S)` : '\nall checks passed');
process.exitCode = fails ? 1 : 0;
