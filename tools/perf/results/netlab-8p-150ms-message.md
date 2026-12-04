# Netlab report

Generated 2026-12-04T02:00:32.132Z with `node tools/netlab/run.js --scenario impaired --players 8 --bots 0 --seconds 25 --stocks 1 --stage neon --seed 7 --mode message --rtt 150 --jitter 20 --loss 0.01 --out tools/perf/results/netlab-8p-150ms-message.json --md tools/perf/results/netlab-8p-150ms-message.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | message | 150 | 20 | 0.01 | 8 | 0 | yes | 24.95 | 3 |

## Input latency and correction (worst client per run)

| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |
| --- | --- | --- | --- | --- | --- |
| impaired | 0.10 / 0.25 | 545.24 / 545.24 | 20.00 | 0.00 / 6.80 / 234.03 | 42 |

## Queue behaviour and server tick cost

| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 0.473 / 1.083 / 33.673 | 16 | 0 | 0 | 0 | 0 | 34.47 / 373.5 |

## Trades, near-misses and pose disagreement

| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 48 | 1 | 1 | 153 | 31 | 14 | 0.2941 | 0.9281 | 9.53 / 45.35 / 86.5 |

## Client reconciliation cost (worst client per run)

| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |
| --- | --- | --- | --- |
| impaired | 0.12 / 0.30 / 312.02 | 0.04 / 0.10 | 0.08 / 0.23 |

## Determinism and event deduplication

| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |
| --- | --- | --- | --- | --- | --- | --- |
| impaired | 11624 | 0 | 5 | 0 | 1680 | 0 |

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
