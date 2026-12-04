// Throwaway: full bot-vs-bot measurement on the real sim.
//   node scratch/bots/harness-real.mjs --stage all --levels 1,5,9 --matches 3
//   node scratch/bots/harness-real.mjs --stage all --slotLevels 1,5,9,5 --matches 3

import { createMatch, step, createBot } from '../../src/sim/index.js';
import { STAGES } from '../../src/sim/data/stages.js';
import { FIGHTERS } from '../../src/sim/data/fighters.js';

const args = process.argv.slice(2);
function arg(name, dflt) {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
}
const stageArg = arg('stage', 'all');
const levels = arg('levels', '1,5,9').split(',').map(Number);
const slotLevels = arg('slotLevels', '') ? arg('slotLevels', '').split(',').map(Number) : null;
const matches = Number(arg('matches', '3'));
const seed0 = Number(arg('seed', '1000'));
const maxTicks = Number(arg('maxTicks', '14400'));
const quiet = args.includes('--quiet');

const IDS = Object.keys(FIGHTERS);
const STAGE_IDS = stageArg === 'all' ? Object.keys(STAGES) : stageArg.split(',');
const counts = { fwd: 0, up: 0, down: 0, taps: 0, full: 0, pickup: {}, use: {} };
const byLevel = {};
const perStage = {};
const totals = { matches: 0, ended: 0, ticks: 0, failedHops: 0, launched: 0, pit: 0, rec: 0, maxFrozen: 0, attacks: 0, hits: 0 };

function plats(stageId) {
  return STAGES[stageId].platforms.map((p) => ({ x0: p.x, x1: p.x + p.w, top: p.y + p.h }));
}
function overPit(ps, x, y) {
  for (const p of ps) if (x >= p.x0 - 8 && x <= p.x1 + 8 && p.top <= y + 8) return false;
  return true;
}

function runMatch(stageId, level, seed) {
  const slots = IDS.map((fighterId) => ({ fighterId, kind: 'bot' }));
  const state = createMatch({ seed, stageId, rules: { stocks: 3, startHealth: 100 }, slots });
  const bots = slots.map((_, i) => createBot(i, slotLevels ? slotLevels[i] : level, seed));
  const ps = plats(stageId);
  const per = slots.map((_, i) => ({
    slot: i, level: slotLevels ? slotLevels[i] : level, won: false, kos: 0, failedHops: 0, launched: 0,
    hitsDealt: 0, attacks: 0, pit: 0, rec: 0, inPit: false, frozen: 0, maxFrozen: 0, lastX: 0, lastY: 0,
    lastGround: -1, lastHit: -1, action: '',
  }));
  while (state.tick < maxTicks && state.phase !== 'over') {
    const inputs = bots.map((b) => b.think(state));
    step(state, inputs);
    for (const ev of state.events) {
      if (ev.type === 'hit') {
        per[ev.target].lastHit = state.tick;
        if (ev.attacker >= 0) per[ev.attacker].hitsDealt++;
      } else if (ev.type === 'ko') {
        const p = per[ev.slot];
        p.kos++;
        if (ev.cause === 'ringout') {
          if (p.lastGround > p.lastHit) p.failedHops++;
          else p.launched++;
        }
      } else if (ev.type === 'pickup') {
        counts.pickup[ev.kind] = (counts.pickup[ev.kind] || 0) + 1;
      } else if (ev.type === 'item_use') {
        counts.use[ev.kind] = (counts.use[ev.kind] || 0) + 1;
      } else if (ev.type === 'charge_release') {
        if (ev.charge01 >= 0.99) counts.full++;
        else counts.taps++;
      }
    }
    state.events.length = 0;
    for (let i = 0; i < state.slots.length; i++) {
      const s = state.slots[i];
      const p = per[i];
      if (s.eliminated || s.respawnTicks > 0) {
        p.frozen = 0;
        p.inPit = false;
        continue;
      }
      if (s.onGround) p.lastGround = state.tick;
      if (s.action !== p.action) {
        if (s.action.startsWith('attack_') || s.action === 'item_throw' || s.action === 'item_fire') p.attacks++;
        if (s.action === 'attack_forward') counts.fwd++;
        else if (s.action === 'attack_up') counts.up++;
        else if (s.action === 'attack_down') counts.down++;
        p.action = s.action;
      }
      if (Math.abs(s.x - p.lastX) + Math.abs(s.y - p.lastY) < 0.5) {
        p.frozen++;
        if (p.frozen > p.maxFrozen) p.maxFrozen = p.frozen;
      } else p.frozen = 0;
      p.lastX = s.x;
      p.lastY = s.y;
      const pit = !s.onGround && overPit(ps, s.x, s.y);
      if (pit && !p.inPit) {
        p.inPit = true;
        p.pit++;
      } else if (p.inPit && s.onGround) {
        p.inPit = false;
        p.rec++;
      }
    }
  }
  const ended = state.phase === 'over';
  if (ended && state.winner !== null && per[state.winner]) per[state.winner].won = true;
  return { ended, ticks: state.tick, per };
}

for (const stageId of STAGE_IDS) {
  const st = (perStage[stageId] = { matches: 0, ended: 0, ticks: 0, failed: 0, launched: 0, pit: 0, rec: 0, frozen: 0 });
  for (const level of slotLevels ? [0] : levels) {
    for (let k = 0; k < matches; k++) {
      const seed = seed0 + k * 7919 + level * 31;
      const r = runMatch(stageId, level, seed);
      totals.matches++;
      st.matches++;
      if (r.ended) {
        totals.ended++;
        st.ended++;
      }
      totals.ticks += r.ticks;
      st.ticks += r.ticks;
      for (const p of r.per) {
        const b = (byLevel[p.level] = byLevel[p.level] || { slots: 0, wins: 0, kos: 0, failed: 0, hits: 0, attacks: 0, pit: 0, rec: 0 });
        b.slots++;
        if (p.won) b.wins++;
        b.kos += p.kos;
        b.failed += p.failedHops;
        b.hits += p.hitsDealt;
        b.attacks += p.attacks;
        b.pit += p.pit;
        b.rec += p.rec;
        totals.failedHops += p.failedHops;
        totals.launched += p.launched;
        totals.pit += p.pit;
        totals.rec += p.rec;
        totals.attacks += p.attacks;
        totals.hits += p.hitsDealt;
        totals.maxFrozen = Math.max(totals.maxFrozen, p.maxFrozen);
        st.failed += p.failedHops;
        st.launched += p.launched;
        st.pit += p.pit;
        st.rec += p.rec;
        st.frozen = Math.max(st.frozen, p.maxFrozen);
      }
      if (!quiet) console.log(`${stageId} L${level} seed${seed} ${r.ended ? 'END' : 'TIMEOUT'} ${r.ticks}t`);
    }
  }
}

console.log('\n=== per stage ===');
for (const id of STAGE_IDS) {
  const s = perStage[id];
  console.log(
    `${id.padEnd(8)} matches ${s.matches} ended ${s.ended} avgTicks ${Math.round(s.ticks / Math.max(1, s.matches))} ` +
    `failedHops ${s.failed} launched ${s.launched} recovery ${s.rec}/${s.pit} maxFrozen ${s.frozen}`,
  );
}
console.log('\n=== totals ===');
console.log(JSON.stringify(totals));
console.log('\n=== per bot level ===');
for (const lv of Object.keys(byLevel).map(Number).sort((a, b) => a - b)) {
  const b = byLevel[lv];
  console.log(
    `L${lv} slots ${b.slots} wins ${b.wins} (${((b.wins / b.slots) * 100).toFixed(0)}%) kosLost ${b.kos} ` +
    `failedHops ${b.failed} hitRate ${(b.hits / Math.max(1, b.attacks)).toFixed(2)} recovery ${b.rec}/${b.pit}`,
  );
}
console.log(
  `\n=== behaviour ===\nattacks forward ${counts.fwd} up ${counts.up} down ${counts.down} | ` +
  `taps ${counts.taps} full charges ${counts.full} | pickups ${JSON.stringify(counts.pickup)} | uses ${JSON.stringify(counts.use)}`,
);
