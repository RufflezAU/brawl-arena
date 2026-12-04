# Netlab report

Generated 2026-12-04T02:02:05.701Z with `node tools/netlab/run.js --scenario reconnect --out tools/perf/results/netlab-reconnect.json --md tools/perf/results/netlab-reconnect.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

## Room behaviour

### Reconnect

- `before_drop`: {"step":"before_drop","slot":1,"connected":true,"tick":90}
- `after_reconnect`: {"step":"after_reconnect","resumed":true,"resumeMs":340.9,"slot":1,"sameSeat":true,"hasPrediction":true,"snapshotTick":110}

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
