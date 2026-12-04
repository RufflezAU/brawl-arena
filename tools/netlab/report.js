// Turns netlab run reports into a Markdown summary plus the raw JSON.

function pct(summary, key) {
  if (!summary || !summary.n) return '—';
  return summary[key].toFixed(2);
}

function aggregateClients(report, pick) {
  const out = [];
  for (const c of report.clients || []) {
    const v = pick(c);
    if (v && v.n) out.push(v);
  }
  if (!out.length) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0, min: 0 };
  // Pool the per-client percentile summaries conservatively: report the worst client.
  const worst = out.reduce((a, b) => (b.p95 > a.p95 ? b : a), out[0]);
  const n = out.reduce((s, v) => s + v.n, 0);
  const mean = out.reduce((s, v) => s + v.mean * v.n, 0) / n;
  return { n, mean: +mean.toFixed(3), p50: worst.p50, p95: worst.p95, p99: worst.p99, max: Math.max(...out.map((v) => v.max)), min: Math.min(...out.map((v) => v.min)) };
}

function sumCounts(report, key) {
  let total = 0;
  for (const c of report.clients || []) total += c.metrics.counts[key] || 0;
  return total;
}

function maxConn(report, key) {
  let m = 0;
  for (const conn of report.server?.connections || []) m = Math.max(m, conn[key] || 0);
  return m;
}

export function renderMarkdown(reports, meta = {}) {
  const lines = [];
  lines.push('# Netlab report');
  lines.push('');
  if (meta.generatedAt) lines.push(`Generated ${meta.generatedAt} with \`${meta.command || 'node tools/netlab/run.js --suite'}\`.`);
  lines.push('');
  lines.push('## Runs');
  lines.push('');
  lines.push('| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |');
  lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
  for (const r of reports.filter((x) => x.clients)) {
    const imp = r.impairment || { mode: 'none' };
    lines.push(
      `| ${r.scenario} | ${imp.mode} | ${imp.latencyMs ?? 0} | ${imp.jitterMs ?? 0} | ${imp.lossRate ?? 0} | ${r.players} | ${r.bots} | ${r.completed ? 'yes' : 'no'} | ${r.seconds} | ${r.result ? (r.result.winner ?? 'draw') : '—'} |`,
    );
  }
  lines.push('');

  const matchReports = reports.filter((x) => x.clients);
  if (matchReports.length) {
    lines.push('## Input latency and correction (worst client per run)');
    lines.push('');
    lines.push('| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |');
    lines.push('| --- | --- | --- | --- | --- | --- |');
    for (const r of matchReports) {
      const pose = aggregateClients(r, (c) => c.metrics.inputToPoseMs);
      const hit = aggregateClients(r, (c) => c.metrics.inputToHitMs);
      const ticks = aggregateClients(r, (c) => c.metrics.hitTicksFromStart);
      const corr = aggregateClients(r, (c) => c.metrics.correctionPx);
      lines.push(
        `| ${r.scenario} | ${pct(pose, 'p50')} / ${pct(pose, 'p95')} | ${pct(hit, 'p50')} / ${pct(hit, 'p95')} | ${pct(ticks, 'p50')} | ${pct(corr, 'p50')} / ${pct(corr, 'p95')} / ${corr.max.toFixed(2)} | ${sumCounts(r, 'largeCorrections')} |`,
      );
    }
    lines.push('');

    lines.push('## Queue behaviour and server tick cost');
    lines.push('');
    lines.push('| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of matchReports) {
      const loop = r.server?.loop?.loopMs || {};
      const gap = aggregateClients(r, (c) => c.metrics.snapshotGapMs);
      lines.push(
        `| ${r.scenario} | ${(loop.p50 ?? 0).toFixed(3)} / ${(loop.p95 ?? 0).toFixed(3)} / ${(loop.max ?? 0).toFixed(3)} | ${r.server?.loop?.skippedTicks ?? 0} | ${maxConn(r, 'stalls')} | ${maxConn(r, 'snapCoalesced')} | ${maxConn(r, 'eventOverflows')} | ${sumCounts(r, 'resyncs')} | ${pct(gap, 'p95')} / ${gap.max.toFixed(1)} |`,
      );
    }
    lines.push('');

    lines.push('## Trades, near-misses and pose disagreement');
    lines.push('');
    lines.push('| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |');
    for (const r of matchReports) {
      const p = r.probes || {};
      const pose = aggregateClients(r, (c) => c.metrics.hitRenderedVsAuthPx);
      lines.push(
        `| ${r.scenario} | ${r.hitEvents} | ${r.trades?.mirroredTrades ?? 0} | ${r.trades?.sameTickTrades ?? 0} | ${p.attacks ?? 0} | ${p.clientFalseHits ?? 0} | ${p.serverHitsNotRendered ?? 0} | ${p.disagreementRate ?? 0} | ${p.probeAgreementOnAuthPoses ?? 0} | ${pct(pose, 'p50')} / ${pct(pose, 'p95')} / ${pose.max.toFixed(1)} |`,
      );
    }
    lines.push('');

    lines.push('## Client reconciliation cost (worst client per run)');
    lines.push('');
    lines.push('| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |');
    lines.push('| --- | --- | --- | --- |');
    for (const r of matchReports) {
      const rec = aggregateClients(r, (c) => c.metrics.reconcileCostMs);
      const res = aggregateClients(r, (c) => c.metrics.restoreCostMs);
      const rep = aggregateClients(r, (c) => c.metrics.replayCostMs);
      lines.push(
        `| ${r.scenario} | ${pct(rec, 'p50')} / ${pct(rec, 'p95')} / ${rec.max.toFixed(2)} | ${pct(res, 'p50')} / ${pct(res, 'p95')} | ${pct(rep, 'p50')} / ${pct(rep, 'p95')} |`,
      );
    }
    lines.push('');

    lines.push('## Determinism and event deduplication');
    lines.push('');
    lines.push('| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const r of matchReports) {
      lines.push(
        `| ${r.scenario} | ${sumCounts(r, 'snapshotHashChecks')} | ${sumCounts(r, 'snapshotHashMismatch')} | ${sumCounts(r, 'hashChecks')} | ${sumCounts(r, 'hashMismatch')} | ${sumCounts(r, 'events')} | ${sumCounts(r, 'eventsDeduped')} |`,
      );
    }
    lines.push('');
  }

  const others = reports.filter((x) => !x.clients);
  if (others.length) {
    lines.push('## Room behaviour');
    lines.push('');
    for (const r of others) {
      if (r.scenario === 'room_full') {
        lines.push(`### Room full (capacity ${r.capacity})`);
        lines.push('');
        for (const a of r.attempts) {
          lines.push(`- \`${a.attempt}\`: ${a.refused ? `refused with \`${a.code}\` — "${a.message}"` : 'NOT refused (unexpected)'}`);
        }
        lines.push(`- occupancy ${r.occupancy}/${r.maxPlayers}`);
        lines.push('');
      } else if (r.scenario === 'reconnect') {
        lines.push('### Reconnect');
        lines.push('');
        for (const s of r.steps) lines.push(`- \`${s.step}\`: ${JSON.stringify(s)}`);
        lines.push('');
      } else if (r.scenario === 'slow_client') {
        lines.push('### Slow client (outbound queue cap)');
        lines.push('');
        for (const s of r.steps) lines.push(`- \`${s.step}\`: ${JSON.stringify(s)}`);
        lines.push('');
      }
    }
  }

  if (meta.notes) {
    lines.push('## Notes');
    lines.push('');
    for (const n of meta.notes) lines.push(`- ${n}`);
    lines.push('');
  }
  return lines.join('\n');
}
