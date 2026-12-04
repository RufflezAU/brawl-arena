// verify-sim: end-to-end netlab probe. Run: node scratch/verify-sim/probe-net.mjs
// Drives net's own harness (tools/netlab/harness.js) against the real server and the real
// src/sim, and prints the metrics that matter for prediction/reconciliation.
import { runScenario } from '../../tools/netlab/harness.js';

const cases = [
  { name: 'clean-2p', players: 2, bots: 2, seconds: 12, seed: 11, stageId: 'plains', script: 'brawl' },
  { name: 'clean-8p', players: 8, bots: 0, seconds: 12, seed: 12, stageId: 'forge', script: 'brawl' },
  { name: 'latency-80ms', players: 2, bots: 2, seconds: 12, seed: 13, stageId: 'plains', script: 'trade',
    impairment: { mode: 'message', latencyMs: 80, jitterMs: 10, lossRate: 0 } },
  { name: 'latency-150ms-loss', players: 2, bots: 2, seconds: 12, seed: 14, stageId: 'plains', script: 'trade',
    impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0.02 } },
];

for (const cfg of cases) {
  const t0 = Date.now();
  let report;
  try {
    report = await runScenario(cfg);
  } catch (err) {
    console.log(`${cfg.name}: THREW ${err && err.message}`);
    continue;
  }
  const c = report.clients.map((p) => p.metrics.counts);
  const sum = (k) => c.reduce((a, b) => a + (b[k] || 0), 0);
  console.log(`\n=== ${cfg.name} (${((Date.now() - t0) / 1000).toFixed(1)}s) completed=${report.completed}`);
  console.log(`  errors: ${JSON.stringify(report.errors)}`);
  console.log(`  snaps ${sum('snaps')} full ${sum('fullSnaps')} events ${sum('events')} deduped ${sum('eventsDeduped')} reconciles ${sum('reconciles')} resyncs ${sum('resyncs')} reconnects ${sum('reconnects')}`);
  console.log(`  hashChecks ${sum('hashChecks')} hashMismatch ${sum('hashMismatch')} snapshotHashChecks ${sum('snapshotHashChecks')} snapshotHashMismatch ${sum('snapshotHashMismatch')}`);
  console.log(`  hits ${sum('hits')} hitDisagreements ${sum('hitDisagreements')} largeCorrections ${sum('largeCorrections')} droppedTicks ${sum('droppedTicks')}`);
  console.log(`  inputToPoseMs p95 ${report.clients[0].metrics.inputToPoseMs.p95}  inputToHitMs p95 ${report.clients[0].metrics.inputToHitMs.p95}  correctionPx p95 ${report.clients[0].metrics.correctionPx.p95}  rtt ${report.clients[0].rttMs}`);
  console.log(`  trades ${JSON.stringify(report.trades)}  probes ${JSON.stringify(report.probes && { attacks: report.probes.attacks, clientFalseHits: report.probes.clientFalseHits, serverHitsNotRendered: report.probes.serverHitsNotRendered })}`);
  console.log(`  server loop ${JSON.stringify(report.server.loop)}  rooms ${JSON.stringify(report.server.rooms.map((r) => ({ tick: r.tick, phase: r.phase, tickMs: r.stats.tickMs, inputDrops: r.stats.inputDrops, botReplacements: r.stats.botReplacements })))}`);
}
