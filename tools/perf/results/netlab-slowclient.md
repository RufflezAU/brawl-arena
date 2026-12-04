# Netlab report

Generated 2026-12-04T02:02:39.241Z with `node tools/netlab/run.js --scenario slowclient --out tools/perf/results/netlab-slowclient.json --md tools/perf/results/netlab-slowclient.md --quiet`.

## Runs

| scenario | impairment | rtt ms | jitter ms | loss | players | bots | completed | seconds | winner |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |

## Room behaviour

### Slow client (outbound queue cap)

- `paused_socket`: {"step":"paused_socket","paused":true}
- `server_side`: {"step":"server_side","closedCode":null,"closedReason":null,"serverClosedReason":"Client could not keep up with the room.","stalledMs":6020,"connection":{"id":3,"playerId":"p3","room":"TJ7S","buffered":10419,"queued":5,"needsResync":false,"sent":138,"bytesSent":310789,"received":41,"snapCoalesced":72,"stalls":1,"eventOverflows":0,"resyncRequests":0,"closedReason":"Client could not keep up with the room."},"room":{"tick":346,"mode":"over"}}
- `healthy_client_unaffected`: {"step":"healthy_client_unaffected","connected":true,"snapshots":345,"hashMismatch":0}

## Notes

- Message-mode impairment delays each WebSocket message independently (seeded), so jitter can reorder and loss can drop snapshots and input frames; that is the predictable-replay model.
- Packet-mode impairment runs a real TCP relay that cuts the stream into segments, retransmits lost segments after an RTO and holds every later segment behind them, which is what ordered TCP delivery actually does to a WebSocket.
- input→local pose is measured from the input poll to the first rendered sample that contains it; input→confirmed hit is measured from the input that started the attack to the arrival of the server hit event.
