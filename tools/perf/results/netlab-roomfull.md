# Netlab report

Generated 2026-12-04T02:02:03.687Z with `node tools/netlab/run.js --scenario roomfull --out tools/perf/results/netlab-roomfull.json --md tools/perf/results/netlab-roomfull.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

## Room behaviour

### Room full (capacity 8)

- `join_full_room`: refused with `ROOM_FULL` — "Room 7VFT is full (8/8). Try again when someone leaves."
- `join_unknown_room`: refused with `ROOM_NOT_FOUND` — "No room with code "ZZZZ"."
- occupancy 8/8

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
