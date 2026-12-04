# Netlab report

Generated 2026-12-04T02:01:30.220Z with `node tools/netlab/run.js --scenario impaired --players 8 --bots 0 --seconds 25 --stocks 1 --stage neon --seed 7 --mode packet --rtt 150 --jitter 20 --loss 0.02 --out tools/perf/results/netlab-8p-150ms-packet.json --md tools/perf/results/netlab-8p-150ms-packet.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | packet | 150 | 20 | 0.02 | 8 | 0 | yes | 23.22 | 6 |

## Input latency and correction (worst client per run)

| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |
| --- | --- | --- | --- | --- | --- |
| impaired | 0.18 / 0.52 | 582.63 / 582.64 | 12.00 | 0.00 / 12.10 / 428.80 | 204 |

## Queue behaviour and server tick cost

| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 0.452 / 0.966 / 3.669 | 15 | 0 | 0 | 0 | 0 | 131.97 / 367.7 |

## Trades, near-misses and pose disagreement

| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| impaired | 54 | 0 | 0 | 159 | 46 | 40 | 0.5409 | 0.8428 | 21.67 / 136.68 / 185.9 |

## Client reconciliation cost (worst client per run)

| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |
| --- | --- | --- | --- |
| impaired | 0.13 / 0.34 / 13.45 | 0.02 / 0.05 | 0.10 / 0.21 |

## Determinism and event deduplication

| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |
| --- | --- | --- | --- | --- | --- | --- |
| impaired | 10800 | 0 | 28 | 0 | 1712 | 0 |

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
