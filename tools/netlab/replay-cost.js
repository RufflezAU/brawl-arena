#!/usr/bin/env node
// Cost of bounded and whole-match replay on a client, at up to eight players.
//
// This is the fallback the spec asks about when a delayed remote pose disagrees with a
// server-confirmed hit: re-simulate from an older authoritative snapshot using recorded
// per-tick inputs for every slot. The measurement is deliberately isolated from the
// network so the number is the simulation cost itself.
//
//   node tools/netlab/replay-cost.js --players 8 --ticks 600

import { Ring } from '../../src/client/net/metrics.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const num = (v, d) => (v === undefined || v === true ? d : Number(v));
const players = Math.max(2, Math.min(8, num(args.players, 8)));
const ticks = num(args.ticks, 600);
const stageId = typeof args.stage === 'string' ? args.stage : 'neon';
const repeats = num(args.repeats, 5);

const sim = await import('../../src/sim/index.js');
const botsMod = await import('../../src/sim/bots.js');
const fighterIds = ['blaze', 'bruno', 'zip', 'mystic', 'blaze', 'bruno', 'zip', 'mystic'];

const cfg = {
  seed: 12345,
  stageId,
  rules: { stocks: 3, startHealth: 100 },
  slots: Array.from({ length: players }, (_, i) => ({ fighterId: fighterIds[i % 4], kind: 'bot' })),
};
const state = sim.createMatch(cfg);
const bots = cfg.slots.map((_, i) => botsMod.createBot(i, 5, 1000 + i));

// Record a whole match's inputs, and keep a snapshot every window so we can replay from one.
const inputs = [];
const marks = new Map();
const markTicks = [0, 60, 180, 360, 600].filter((t) => t <= ticks);
for (let t = 0; t < ticks; t++) {
  if (markTicks.includes(t)) marks.set(t, sim.snapshot(state));
  const frames = state.slots.map((_, i) => bots[i].think(state));
  inputs.push(frames);
  sim.step(state, frames);
  state.events.length = 0;
}
if (markTicks.includes(ticks)) marks.set(ticks, sim.snapshot(state));

function replayFrom(startTick, length) {
  const base = marks.get(startTick);
  const s = sim.restore(base);
  s.events.length = 0;
  for (let t = startTick; t < startTick + length && t < inputs.length; t++) {
    sim.step(s, inputs[t]);
    s.events.length = 0;
  }
  return s;
}

const results = [];
for (const startTick of markTicks) {
  if (!marks.has(startTick)) continue;
  const length = Math.min(ticks - startTick, ticks);
  if (length <= 0) continue;
  const ring = new Ring(64);
  let hash = null;
  for (let r = 0; r < repeats; r++) {
    const t0 = performance.now();
    const s = replayFrom(startTick, length);
    ring.push(performance.now() - t0);
    hash = sim.stateHash(s);
  }
  const summary = ring.summary();
  results.push({
    fromTick: startTick,
    ticksReplayed: length,
    totalMs: summary.p50,
    msPerTick: +(summary.p50 / length).toFixed(5),
    p95Ms: summary.p95,
    hash,
  });
}

// The whole match from tick 0 is the upper bound a client would pay for a full replay.
const whole = results.find((r) => r.fromTick === 0);
const at8 = whole ? whole.msPerTick : 0;

console.log(`replay cost — ${players} players, stage ${stageId}, ${ticks} ticks, ${repeats} repeats`);
console.log('');
console.log('| from tick | ticks replayed | total ms (p50) | ms per tick |');
console.log('| --- | --- | --- | --- |');
for (const r of results) {
  console.log(`| ${r.fromTick} | ${r.ticksReplayed} | ${r.totalMs.toFixed(2)} | ${r.msPerTick.toFixed(5)} |`);
}
console.log('');
console.log(
  `whole-match replay at ${players} players: ${whole ? whole.totalMs.toFixed(2) : '?'} ms for ${ticks} ticks ` +
    `(${at8.toFixed(5)} ms/tick). At 60 Hz that is ${(at8 * 60).toFixed(3)} ms of CPU per second if a client replayed every tick, ` +
    `and ${(whole ? whole.totalMs : 0).toFixed(1)} ms once for a full-match re-simulation.`,
);
