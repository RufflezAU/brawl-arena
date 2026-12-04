# Netlab report

Generated 2026-12-04T02:00:03.545Z with `node tools/netlab/run.js --scenario impaired --players 8 --bots 0 --seconds 25 --stocks 1 --stage neon --seed 7 --mode message --rtt 80 --jitter 10 --loss 0.005 --out tools/perf/results/netlab-8p-80ms-message.json --md tools/perf/results/netlab-8p-80ms-message.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | message | 80 | 10 | 0.005 | 8 | 0 | yes | 10.42 | 3 |

## Input latency and correction (worst client per run)

| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |
| --- | --- | --- | --- | --- | --- |
| impaired | 0.12 / 0.34 | 447.18 / 447.18 | 4.00 | 0.00 / 0.71 / 52.10 | 7 |

## Queue behaviour and server tick cost

| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 0.517 / 1.335 / 7.421 | 2 | 0 | 0 | 0 | 0 | 31.46 / 139.4 |

## Trades, near-misses and pose disagreement

| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 34 | 0 | 0 | 72 | 10 | 9 | 0.2639 | 0.9306 | 1.85 / 22.56 / 39.9 |

## Client reconciliation cost (worst client per run)

| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |
| --- | --- | --- | --- |
| impaired | 0.12 / 0.32 / 3.51 | 0.03 / 0.10 | 0.09 / 0.26 |

## Determinism and event deduplication

| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |
| --- | --- | --- | --- | --- | --- | --- |
| impaired | 4891 | 0 | 2 | 0 | 864 | 0 |

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
