# Netlab report

Generated 2026-12-04T01:59:25.338Z with `node tools/netlab/run.js --scenario clean --players 8 --bots 0 --seconds 20 --stocks 1 --stage neon --seed 7 --out tools/perf/results/netlab-clean-8p.json --md tools/perf/results/netlab-clean-8p.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean | none | 0 | 0 | 0 | 8 | 0 | yes | 8.22 | 7 |

## Input latency and correction (worst client per run)

| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |
| --- | --- | --- | --- | --- | --- |
| clean | 0.21 / 0.37 | 169.78 / 263.07 | 8.00 | 0.00 / 0.00 / 6.82 | 0 |

## Queue behaviour and server tick cost

| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| clean | 0.425 / 0.735 / 1.864 | 0 | 0 | 0 | 0 | 0 | 30.37 / 32.5 |

## Trades, near-misses and pose disagreement

| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean | 32 | 2 | 2 | 65 | 6 | 6 | 0.1846 | 0.9077 | 1.81 / 13.37 / 13.5 |

## Client reconciliation cost (worst client per run)

| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |
| --- | --- | --- | --- |
| clean | 0.08 / 0.13 / 0.54 | 0.02 / 0.04 | 0.05 / 0.10 |

## Determinism and event deduplication

| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |
| --- | --- | --- | --- | --- | --- | --- |
| clean | 3920 | 0 | 0 | 0 | 856 | 0 |

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
