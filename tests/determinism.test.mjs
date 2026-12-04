// Acceptance step 5 — deterministic replay, and the hygiene rules that make it possible.
//
// Every assertion here is about reproducibility: identical seed + identical inputs must produce
// identical state, tick for tick, and a replay of recorded inputs must reproduce the match.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  match,
  drive,
  replay,
  startFight,
  snapshot,
  restore,
  stateHash,
  createMatch,
  createBot,
  NO_INPUT,
} from './support/harness.mjs';
import { randomScript, toFrames } from './support/inputs.mjs';

const SCRIPT_TICKS = 900; // 15 s of play, long enough for KOs, items and projectiles
const UP = 1;

/** A four-slot script of edge-latched frames, indexed [slot][tick]. */
function fourSlotScript(seed, ticks = SCRIPT_TICKS) {
  return randomScript(seed, ticks, { up: UP, down: -UP }, 4).map(toFrames);
}

/** Drive a fresh match through its countdown and then the scripted fight. */
function scriptedMatch(seed, script, { recordHash = true } = {}) {
  const state = match({ seed });
  const countdown = startFight(state);
  const run = drive(state, script[0].length, (stepIndex, slot) => script[slot][stepIndex], { recordHash });
  return { state, countdown, ...run };
}

test('identical seed and inputs produce identical state hashes, tick for tick', () => {
  const script = fourSlotScript(101);
  const a = scriptedMatch(777, script);
  const b = scriptedMatch(777, script);
  assert.equal(a.hashes.length, SCRIPT_TICKS);
  assert.deepEqual(a.hashes, b.hashes);
  assert.equal(stateHash(a.state), stateHash(b.state));
  assert.equal(new Set(a.hashes).size > 1, true, 'the script must actually change state');
});

test('a replay of recorded inputs reproduces the match', () => {
  const script = fourSlotScript(202);
  const live = scriptedMatch(4242, script);

  // Replay: a fresh match, fed the exact frames the live run passed, from tick 0 (countdown
  // included, so the replay is not allowed to skip the phase change).
  const state = match({ seed: 4242 });
  const all = [];
  for (let t = 0; t < live.countdown; t++) all.push([]);
  const recorded = all.concat(live.inputs);
  const replayed = replay(state, recorded);

  assert.equal(replayed.hashes.length, live.countdown + live.hashes.length);
  assert.deepEqual(replayed.hashes.slice(live.countdown), live.hashes);
  const replayFightEvents = replayed.events
    .filter((e) => e.step >= live.countdown)
    .map((e) => ({ ...e, step: e.step - live.countdown }));
  assert.deepEqual(
    replayFightEvents,
    live.events,
    'the replay must emit the same events, with the same payloads, on the same steps',
  );
  assert.equal(stateHash(state), stateHash(live.state));
});

test('snapshot/restore round-trips exactly and a mid-match replay continues identically', () => {
  const script = fourSlotScript(303);
  const seed = 9001;
  const mid = Math.floor(SCRIPT_TICKS / 2);

  const state = match({ seed });
  startFight(state);
  const head = drive(state, mid, (stepIndex, slot) => script[slot][stepIndex]);

  const snap = JSON.parse(JSON.stringify(snapshot(state))); // through JSON, like the wire
  const restored = restore(snap);
  assert.deepEqual(snapshot(restored), snap, 'snapshot(restore(x)) must equal x');
  assert.equal(stateHash(restored), stateHash(state), 'restored state must hash like the original');
  assert.equal(stateHash(restored), head.hashes[mid - 1], 'and like the hash recorded at that step');

  // Continue both with the frames the live run used after the snapshot.
  const tail = (stepIndex, slot) => script[slot][mid + stepIndex];
  const live = drive(state, SCRIPT_TICKS - mid, tail);
  const continued = drive(restored, SCRIPT_TICKS - mid, tail);
  assert.deepEqual(continued.hashes, live.hashes, 'the restored state must replay identically');
  assert.deepEqual(
    continued.events,
    live.events,
    'and emit the same events on the same steps',
  );
  assert.equal(stateHash(restored), stateHash(state));
});

test('the seed is part of the state: a different seed diverges', () => {
  const script = fourSlotScript(404);
  const a = scriptedMatch(1, script);
  const b = scriptedMatch(2, script);
  assert.notEqual(stateHash(a.state), stateHash(b.state));
});

test('seeded bots are deterministic and a recorded bot match replays', () => {
  const cfg = {
    seed: 31337,
    stageId: 'plains',
    rules: { stocks: 3, startHealth: 100 },
    slots: [
      { fighterId: 'blaze', kind: 'bot' },
      { fighterId: 'bruno', kind: 'bot' },
      { fighterId: 'zip', kind: 'bot' },
      { fighterId: 'mystic', kind: 'bot' },
    ],
  };
  const run = () => {
    const state = createMatch(cfg);
    const countdown = startFight(state);
    const bots = [0, 1, 2, 3].map((slot) => createBot(slot, 2, cfg.seed + slot));
    const out = drive(state, 1200, (tick, slot) => (state.phase === 'fight' ? bots[slot].think(state) : NO_INPUT));
    return { state, countdown, ...out };
  };

  const a = run();
  const b = run();
  assert.deepEqual(a.hashes, b.hashes, 'two seeded bot matches must be identical');

  const replayed = replay(
    createMatch(cfg),
    Array.from({ length: a.countdown }, () => []).concat(a.inputs),
  );
  assert.deepEqual(replayed.hashes.slice(a.countdown), a.hashes);
  assert.deepEqual(
    replayed.events.filter((e) => e.step >= a.countdown).map((e) => ({ ...e, step: e.step - a.countdown })),
    a.events,
    'the recorded bot match must replay event for event',
  );
});

test('src/sim is pure: no clocks, no Math.random, no DOM, no Node built-ins', () => {
  const root = new URL('../src/sim/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.js') || p.endsWith('.mjs')) files.push(p);
    }
  };
  walk(root);
  assert.ok(files.length > 0, 'src/sim must contain the simulation');

  const banned = [
    ['Math.random', /Math\s*\.\s*random/],
    ['Date.now', /Date\s*\.\s*now/],
    ['new Date', /new\s+Date\b/],
    ['performance.now', /performance\s*\.\s*now/],
    ['document', /\bdocument\b/],
    ['window', /\bwindow\b/],
    ['node: import', /from\s+['"]node:/],
    ['fs import', /from\s+['"]fs['"]/],
    ['three import', /from\s+['"]three/],
  ];
  const hits = [];
  for (const file of files) {
    // Strip comments first: a comment may name a banned API while explaining why it is absent.
    // Normalise CRLF first: with a trailing \r the `//` strip below cannot reach the line end.
    const code = readFileSync(file, 'utf8')
      .replace(/\r\n/g, '\n')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .split('\n')
      .map((line) => line.replace(/\/\/[^\n\r]*/, ''))
      .join('\n');
    for (const [label, re] of banned) {
      if (re.test(code)) hits.push(`${file}: ${label}`);
    }
  }
  assert.deepEqual(hits, []);
});
