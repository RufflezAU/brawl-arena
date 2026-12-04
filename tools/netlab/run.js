#!/usr/bin/env node
// Netlab CLI.
//
//   node tools/netlab/run.js --suite
//   node tools/netlab/run.js --scenario clean --players 4 --seconds 20
//   node tools/netlab/run.js --scenario impaired --rtt 80 --jitter 10 --loss 0.005 --mode message
//   node tools/netlab/run.js --scenario trade --rtt 150 --mode packet
//   node tools/netlab/run.js --scenario roomfull
//   node tools/netlab/run.js --scenario reconnect
//
// Flags: --players N --bots N --seconds S --stocks K --stage ID --seed N
//        --mode none|message|packet --rtt MS --jitter MS --loss RATE
//        --script brawl|trade|nearmiss|idle --out FILE --md FILE --sim PATH --quiet

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { runReconnect, runRoomFull, runScenario, runSlowClient } from './harness.js';
import { renderMarkdown } from './report.js';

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
const quiet = !!args.quiet;

function log(...parts) {
  if (!quiet) console.log(...parts);
}

function scenarioConfig(name, overrides = {}) {
  const base = {
    name,
    players: num(args.players, 2),
    bots: num(args.bots, 0),
    seconds: num(args.seconds, 25),
    stocks: num(args.stocks, 1),
    seed: num(args.seed, 1),
    stageId: typeof args.stage === 'string' ? args.stage : 'plains',
    script: typeof args.script === 'string' ? args.script : 'brawl',
    fighters: typeof args.fighters === 'string' ? args.fighters.split(',').map((s) => s.trim()).filter(Boolean) : undefined,
    snapshotEvery: num(args['snapshot-every'], 2),
    replayHorizon: args['replay-horizon'] === undefined ? undefined : num(args['replay-horizon'], 2),
    simPath: typeof args.sim === 'string' ? pathToFileURL(path.resolve(args.sim)).href : undefined,
    impairment: {
      mode: typeof args.mode === 'string' ? args.mode : 'none',
      latencyMs: num(args.rtt, 0),
      jitterMs: num(args.jitter, 0),
      lossRate: num(args.loss, 0),
    },
  };
  return { ...base, ...overrides };
}

const SUITE = [
  () => scenarioConfig('clean-4p', { players: 4, script: 'brawl', seconds: 90 }),
  () => scenarioConfig('impaired-80ms-message', { players: 4, script: 'brawl', seconds: 90, impairment: { mode: 'message', latencyMs: 80, jitterMs: 10, lossRate: 0.005 } }),
  () => scenarioConfig('impaired-150ms-message', { players: 4, script: 'brawl', seconds: 90, impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0.01 } }),
  () => scenarioConfig('impaired-80ms-packet', { players: 4, script: 'brawl', seconds: 90, impairment: { mode: 'packet', latencyMs: 80, jitterMs: 10, lossRate: 0.01 } }),
  () => scenarioConfig('impaired-150ms-packet', { players: 4, script: 'brawl', seconds: 90, impairment: { mode: 'packet', latencyMs: 150, jitterMs: 20, lossRate: 0.02 } }),
  () =>
    scenarioConfig('lagging-player', {
      players: 4,
      script: 'brawl',
      seconds: 60,
      impairment: { mode: 'message', latencyMs: 40, jitterMs: 5, lossRate: 0 },
      perPlayer: { 3: { latencyMs: 200, throttleEvery: 3 } },
    }),
  () =>
    scenarioConfig('temporary-stall', {
      players: 4,
      script: 'brawl',
      seconds: 60,
      impairment: { mode: 'message', latencyMs: 40, jitterMs: 5, lossRate: 0 },
      perPlayer: { 2: { stallAtMs: 4000, stallMs: 1500 } },
    }),
  () => scenarioConfig('trade-80ms', { players: 2, script: 'trade', seconds: 25, stocks: 3, fighters: ['blaze', 'blaze'], impairment: { mode: 'message', latencyMs: 80, jitterMs: 10, lossRate: 0 } }),
  () => scenarioConfig('trade-150ms', { players: 2, script: 'trade', seconds: 25, stocks: 3, fighters: ['blaze', 'blaze'], impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0 } }),
  () => scenarioConfig('nearmiss-80ms', { players: 2, script: 'nearmiss', seconds: 25, stocks: 3, fighters: ['blaze', 'blaze'], impairment: { mode: 'message', latencyMs: 80, jitterMs: 10, lossRate: 0 } }),
  () => scenarioConfig('nearmiss-150ms', { players: 2, script: 'nearmiss', seconds: 25, stocks: 3, fighters: ['blaze', 'blaze'], impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0 } }),
  () => scenarioConfig('eight-players-150ms', { players: 8, script: 'brawl', seconds: 90, impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0.01 } }),
  () => scenarioConfig('eight-players-replay-horizon-0', { players: 8, script: 'brawl', seconds: 90, replayHorizon: 0, impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0 } }),
  () => scenarioConfig('eight-players-replay-horizon-8', { players: 8, script: 'brawl', seconds: 90, replayHorizon: 8, impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0 } }),
  () => ({ roomfull: true }),
  () => ({ reconnect: true }),
  () => ({ slowclient: true }),
];

async function main() {
  const reports = [];
  const outDir = path.resolve('tools/netlab/out');
  fs.mkdirSync(outDir, { recursive: true });

  if (args.suite) {
    for (const make of SUITE) {
      const spec = make();
      if (spec.roomfull) {
        log('▶ room-full');
        reports.push(await runRoomFull({}));
        continue;
      }
      if (spec.reconnect) {
        log('▶ reconnect');
        reports.push(await runReconnect({}));
        continue;
      }
      if (spec.slowclient) {
        log('▶ slow client');
        reports.push(await runSlowClient({}));
        continue;
      }
      log(`▶ ${spec.name} (${spec.players}p, ${spec.impairment.mode} rtt=${spec.impairment.latencyMs}ms)`);
      const t0 = performance.now();
      const report = await runScenario(spec);
      log(`  done in ${((performance.now() - t0) / 1000).toFixed(1)}s, completed=${report.completed}, hits=${report.hitEvents}`);
      reports.push(report);
    }
  } else {
    const name = typeof args.scenario === 'string' ? args.scenario : 'clean';
    if (name === 'roomfull') {
      reports.push(await runRoomFull({ players: num(args.players, 8) }));
    } else if (name === 'reconnect') {
      reports.push(await runReconnect({}));
    } else if (name === 'slowclient') {
      reports.push(await runSlowClient({}));
    } else {
      log(`▶ ${name}`);
      reports.push(await runScenario(scenarioConfig(name)));
    }
  }

  const command = `node tools/netlab/run.js ${process.argv.slice(2).join(' ')}`.trim();
  const meta = {
    generatedAt: new Date().toISOString(),
    command,
    notes: [
      'Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.',
      'Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.',
      'input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.',
    ],
  };

  const jsonPath = typeof args.out === 'string' ? path.resolve(args.out) : path.join(outDir, args.suite ? 'report.json' : `${args.scenario || 'run'}.json`);
  const mdPath = typeof args.md === 'string' ? path.resolve(args.md) : path.join(outDir, args.suite ? 'report.md' : `${args.scenario || 'run'}.md`);
  fs.writeFileSync(jsonPath, JSON.stringify({ meta, reports }, null, 2));
  fs.writeFileSync(mdPath, renderMarkdown(reports, meta));
  log(`\nwrote ${path.relative(process.cwd(), jsonPath)} and ${path.relative(process.cwd(), mdPath)}`);
  if (!quiet) console.log('\n' + renderMarkdown(reports, meta));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
