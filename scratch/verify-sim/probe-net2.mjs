import { runScenario } from '../../tools/netlab/harness.js';
for (const cfg of [
  { name: 'clean-2p', players: 2, bots: 2, seconds: 10, seed: 11, stageId: 'plains', script: 'brawl' },
  { name: 'latency-80ms', players: 2, bots: 2, seconds: 10, seed: 13, stageId: 'plains', script: 'trade',
    impairment: { mode: 'message', latencyMs: 80, jitterMs: 10, lossRate: 0 } },
  { name: 'latency-150ms', players: 2, bots: 2, seconds: 10, seed: 14, stageId: 'plains', script: 'trade',
    impairment: { mode: 'message', latencyMs: 150, jitterMs: 20, lossRate: 0.02 } },
]) {
  const r = await runScenario(cfg);
  const m = r.clients[0].metrics;
  const pick = (o) => o ? { n: o.n, p50: o.p50, p95: o.p95, max: o.max } : null;
  console.log(cfg.name,
    '\n  hitRenderedVsAuthPx', JSON.stringify(pick(m.hitRenderedVsAuthPx)),
    '\n  hitEventOffsetPx   ', JSON.stringify(pick(m.hitEventOffsetPx)),
    '\n  hitDisagreements   ', m.counts.hitDisagreements, 'of', m.counts.hits,
    '\n  correctionPx       ', JSON.stringify(pick(m.correctionPx)),
    '\n  snapshotHashMismatch', m.counts.snapshotHashMismatch, 'hashMismatch', m.counts.hashMismatch,
    '\n  trades', JSON.stringify(r.trades), 'probes', JSON.stringify({ a: r.probes.attacks, false: r.probes.clientFalseHits, missed: r.probes.serverHitsNotRendered }));
}
