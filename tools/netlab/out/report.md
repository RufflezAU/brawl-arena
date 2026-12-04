# Netlab report

Generated 2026-12-04T01:56:37.600Z with `node tools/netlab/run.js --suite --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean-4p | none | 0 | 0 | 0 | 4 | 0 | yes | 19.7 | 0 |
| impaired-80ms-message | message | 80 | 10 | 0.005 | 4 | 0 | yes | 8.8 | 3 |
| impaired-150ms-message | message | 150 | 20 | 0.01 | 4 | 0 | yes | 26.92 | 2 |
| impaired-80ms-packet | packet | 80 | 10 | 0.01 | 4 | 0 | yes | 16.24 | 0 |
| impaired-150ms-packet | packet | 150 | 20 | 0.02 | 4 | 0 | yes | 30.28 | 0 |
| lagging-player | message | 40 | 5 | 0 | 4 | 0 | yes | 6.67 | 2 |
| temporary-stall | message | 40 | 5 | 0 | 4 | 0 | yes | 12.86 | 3 |
| trade-80ms | message | 80 | 10 | 0 | 2 | 0 | no | 25.01 | — |
| trade-150ms | message | 150 | 20 | 0 | 2 | 0 | no | 25.01 | — |
| nearmiss-80ms | message | 80 | 10 | 0 | 2 | 0 | yes | 5.42 | 1 |
| nearmiss-150ms | message | 150 | 20 | 0 | 2 | 0 | yes | 5.77 | 1 |
| eight-players-150ms | message | 150 | 20 | 0.01 | 8 | 0 | yes | 19.92 | 7 |
| eight-players-replay-horizon-0 | message | 150 | 20 | 0 | 8 | 0 | yes | 21.98 | 4 |
| eight-players-replay-horizon-8 | message | 150 | 20 | 0 | 8 | 0 | yes | 17.35 | 0 |

## Input latency and correction (worst client per run)

| scenario | input→local pose p50 / p95 ms | input→confirmed hit p50 / p95 ms | attack→hit ticks p50 | correction px p50 / p95 / max | corrections > 24 px |
| --- | --- | --- | --- | --- | --- |
| clean-4p | 0.11 / 0.36 | 77.15 / 594.76 | 3.00 | 0.00 / 0.00 / 14.42 | 0 |
| impaired-80ms-message | 0.07 / 0.17 | 369.24 / 537.36 | 14.00 | 0.00 / 0.00 / 16.52 | 0 |
| impaired-150ms-message | 0.06 / 0.13 | 308.70 / 461.60 | 7.00 | 0.00 / 5.53 / 120.16 | 28 |
| impaired-80ms-packet | 0.18 / 0.38 | 348.62 / 431.44 | 0.00 | 0.00 / 0.00 / 219.73 | 28 |
| impaired-150ms-packet | 0.09 / 0.26 | 568.73 / 568.73 | 12.00 | 0.00 / 10.08 / 245.01 | 103 |
| lagging-player | 0.07 / 0.16 | 289.34 / 289.34 | 12.00 | 0.00 / 12.39 / 50.25 | 2 |
| temporary-stall | 0.08 / 0.19 | 169.88 / 567.79 | 4.00 | 0.00 / 3.16 / 17.64 | 0 |
| trade-80ms | 0.08 / 0.15 | 184.79 / 184.79 | 4.00 | 0.00 / 0.00 / 10.00 | 0 |
| trade-150ms | 0.07 / 0.14 | 275.73 / 275.73 | 4.00 | 0.00 / 0.00 / 32.34 | 2 |
| nearmiss-80ms | 0.10 / 0.17 | 198.41 / 198.41 | 4.00 | 0.00 / 0.00 / 32.16 | 1 |
| nearmiss-150ms | 0.08 / 0.15 | — / — | — | 0.00 / 4.50 / 14.07 | 0 |
| eight-players-150ms | 0.07 / 0.15 | 409.84 / 582.28 | 13.00 | 0.00 / 6.03 / 142.11 | 36 |
| eight-players-replay-horizon-0 | 0.06 / 0.13 | 278.93 / 549.05 | 5.00 | 0.00 / 3.49 / 181.49 | 20 |
| eight-players-replay-horizon-8 | 0.07 / 0.16 | 382.68 / 467.48 | 12.00 | 0.00 / 7.50 / 240.83 | 87 |

## Queue behaviour and server tick cost

| scenario | server tick p50 / p95 / max ms | skipped ticks | worst conn stalls | snapshots coalesced | event overflows | resyncs | snapshot gap p95 / max ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| clean-4p | 0.346 / 0.584 / 40.481 | 0 | 0 | 0 | 0 | 0 | 30.15 / 66.8 |
| impaired-80ms-message | 0.250 / 0.527 / 2.162 | 0 | 0 | 0 | 0 | 0 | 30.68 / 46.0 |
| impaired-150ms-message | 0.217 / 0.447 / 0.887 | 0 | 0 | 0 | 0 | 0 | 31.57 / 61.5 |
| impaired-80ms-packet | 0.288 / 0.609 / 16.384 | 0 | 0 | 0 | 0 | 0 | 31.85 / 210.6 |
| impaired-150ms-packet | 0.294 / 0.508 / 8.292 | 0 | 0 | 0 | 0 | 0 | 72.73 / 305.4 |
| lagging-player | 0.201 / 0.471 / 9.498 | 0 | 0 | 0 | 0 | 0 | 30.68 / 65.1 |
| temporary-stall | 0.273 / 0.578 / 1.815 | 0 | 0 | 0 | 0 | 0 | 30.58 / 68.4 |
| trade-80ms | 0.198 / 0.399 / 12.201 | 0 | 0 | 0 | 0 | 0 | 30.53 / 57.9 |
| trade-150ms | 0.181 / 0.327 / 1.409 | 0 | 0 | 0 | 0 | 0 | 31.43 / 51.7 |
| nearmiss-80ms | 0.212 / 0.494 / 14.043 | 0 | 0 | 0 | 0 | 0 | 30.81 / 55.8 |
| nearmiss-150ms | 0.173 / 0.392 / 0.628 | 0 | 0 | 0 | 0 | 0 | 31.14 / 47.0 |
| eight-players-150ms | 0.339 / 0.591 / 1.028 | 0 | 0 | 0 | 0 | 0 | 31.80 / 79.5 |
| eight-players-replay-horizon-0 | 0.316 / 0.592 / 5.060 | 0 | 0 | 0 | 0 | 0 | 31.50 / 62.5 |
| eight-players-replay-horizon-8 | 0.360 / 0.716 / 4.397 | 0 | 0 | 0 | 0 | 0 | 31.60 / 79.2 |

## Trades, near-misses and pose disagreement

| scenario | hit events | mirrored trades (≤8 ticks) | same-tick trades | attacks | client false hits | server hits not rendered | disagreement rate | probe agreement on auth poses | rendered-vs-auth pose at hit p50 / p95 / max px |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean-4p | 34 | 3 | 3 | 98 | 7 | 9 | 0.1633 | 0.9082 | 1.14 / 10.58 / 11.6 |
| impaired-80ms-message | 11 | 2 | 2 | 38 | 6 | 7 | 0.3421 | 0.8684 | 6.51 / 22.47 / 22.5 |
| impaired-150ms-message | 44 | 4 | 4 | 179 | 57 | 18 | 0.419 | 0.9274 | 8.17 / 42.12 / 50.4 |
| impaired-80ms-packet | 27 | 3 | 3 | 88 | 20 | 15 | 0.3977 | 0.7159 | 8.05 / 121.52 / 130.2 |
| impaired-150ms-packet | 29 | 0 | 0 | 177 | 50 | 21 | 0.4011 | 0.8531 | 29.61 / 170.90 / 198.5 |
| lagging-player | 8 | 0 | 0 | 23 | 2 | 1 | 0.1304 | 1 | 3.12 / 76.82 / 76.8 |
| temporary-stall | 17 | 0 | 0 | 64 | 6 | 2 | 0.125 | 0.9688 | 4.90 / 89.32 / 89.3 |
| trade-80ms | 3 | 1 | 1 | 89 | 2 | 2 | 0.0449 | 0.9775 | 0.01 / 7.20 / 7.2 |
| trade-150ms | 2 | 1 | 1 | 90 | 2 | 2 | 0.0444 | 0.9778 | 21.12 / 21.12 / 21.1 |
| nearmiss-80ms | 1 | 0 | 0 | 17 | 0 | 0 | 0 | 1 | 26.83 / 26.83 / 26.8 |
| nearmiss-150ms | 0 | 0 | 0 | 17 | 1 | 0 | 0.0588 | 1 | — / — / 0.0 |
| eight-players-150ms | 52 | 1 | 1 | 170 | 28 | 15 | 0.2529 | 0.9353 | 6.04 / 49.06 / 88.2 |
| eight-players-replay-horizon-0 | 65 | 2 | 2 | 176 | 35 | 22 | 0.3239 | 0.9091 | 8.66 / 42.78 / 60.3 |
| eight-players-replay-horizon-8 | 50 | 3 | 3 | 183 | 58 | 25 | 0.4536 | 0.9016 | 7.82 / 57.53 / 113.3 |

## Client reconciliation cost (worst client per run)

| scenario | reconcile p50 / p95 / max ms | restore p50 / p95 ms | replay p50 / p95 ms |
| --- | --- | --- | --- |
| clean-4p | 0.05 / 0.10 / 2.92 | 0.01 / 0.03 | 0.04 / 0.07 |
| impaired-80ms-message | 0.05 / 0.13 / 1.08 | 0.01 / 0.04 | 0.04 / 0.10 |
| impaired-150ms-message | 0.06 / 0.16 / 0.32 | 0.01 / 0.04 | 0.05 / 0.13 |
| impaired-80ms-packet | 0.08 / 0.17 / 3.24 | 0.01 / 0.04 | 0.07 / 0.14 |
| impaired-150ms-packet | 0.08 / 0.15 / 6.03 | 0.01 / 0.03 | 0.07 / 0.13 |
| lagging-player | 0.06 / 0.18 / 26.04 | 0.02 / 0.04 | 0.05 / 0.14 |
| temporary-stall | 0.08 / 0.18 / 0.82 | 0.02 / 0.05 | 0.06 / 0.14 |
| trade-80ms | 0.05 / 0.13 / 0.33 | 0.01 / 0.04 | 0.05 / 0.09 |
| trade-150ms | 0.06 / 0.14 / 0.94 | 0.01 / 0.04 | 0.05 / 0.11 |
| nearmiss-80ms | 0.06 / 0.13 / 6.05 | 0.01 / 0.03 | 0.04 / 0.10 |
| nearmiss-150ms | 0.06 / 0.14 / 0.29 | 0.01 / 0.03 | 0.05 / 0.11 |
| eight-players-150ms | 0.09 / 0.20 / 2.95 | 0.02 / 0.05 | 0.06 / 0.14 |
| eight-players-replay-horizon-0 | 0.07 / 0.17 / 5.66 | 0.02 / 0.04 | 0.05 / 0.12 |
| eight-players-replay-horizon-8 | 0.12 / 0.26 / 8.44 | 0.02 / 0.06 | 0.10 / 0.23 |

## Determinism and event deduplication

| scenario | snapshot hash checks | mismatches | replayed-state hash checks | mismatches | events applied | duplicates rejected |
| --- | --- | --- | --- | --- | --- | --- |
| clean-4p | 4716 | 0 | 0 | 0 | 728 | 0 |
| impaired-80ms-message | 2062 | 0 | 0 | 0 | 240 | 0 |
| impaired-150ms-message | 6351 | 0 | 3 | 0 | 944 | 0 |
| impaired-80ms-packet | 3832 | 0 | 0 | 0 | 552 | 0 |
| impaired-150ms-packet | 7156 | 0 | 0 | 0 | 908 | 0 |
| lagging-player | 1532 | 0 | 3 | 0 | 168 | 0 |
| temporary-stall | 3063 | 0 | 85 | 0 | 436 | 41 |
| trade-80ms | 2984 | 0 | 0 | 0 | 42 | 0 |
| trade-150ms | 2975 | 0 | 0 | 0 | 46 | 0 |
| nearmiss-80ms | 634 | 0 | 0 | 0 | 42 | 0 |
| nearmiss-150ms | 668 | 0 | 0 | 0 | 46 | 0 |
| eight-players-150ms | 9372 | 0 | 0 | 0 | 1752 | 0 |
| eight-players-replay-horizon-0 | 10448 | 0 | 2 | 0 | 2152 | 0 |
| eight-players-replay-horizon-8 | 8224 | 0 | 2 | 0 | 1760 | 0 |

## Room behaviour

### Room full (capacity 8)

- `join_full_room`: refused with `ROOM_FULL` — "Room A9YG is full (8/8). Try again when someone leaves."
- `join_unknown_room`: refused with `ROOM_NOT_FOUND` — "No room with code "ZZZZ"."
- occupancy 8/8

### Reconnect

- `before_drop`: {"step":"before_drop","slot":1,"connected":true,"tick":89}
- `after_reconnect`: {"step":"after_reconnect","resumed":true,"resumeMs":335.4,"slot":1,"sameSeat":true,"hasPrediction":true,"snapshotTick":109}

### Slow client (outbound queue cap)

- `paused_socket`: {"step":"paused_socket","paused":true}
- `server_side`: {"step":"server_side","closedCode":null,"closedReason":null,"serverClosedReason":"Client could not keep up with the room.","stalledMs":6006,"connection":{"id":3,"playerId":"p3","room":"TJ7S","buffered":10429,"queued":5,"needsResync":false,"sent":138,"bytesSent":311125,"received":38,"snapCoalesced":72,"stalls":1,"eventOverflows":0,"resyncRequests":0,"closedReason":"Client could not keep up with the room."},"room":{"tick":346,"mode":"over"}}
- `healthy_client_unaffected`: {"step":"healthy_client_unaffected","connected":true,"snapshots":345,"hashMismatch":0}

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
