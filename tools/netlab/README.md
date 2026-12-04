# tools/netlab

Drives the real room server (`server/**`) with real Node `ws` clients running the real
client code (`src/client/net/**`) and the real simulation (`src/sim/index.js`), under
seeded impairment, and records the numbers the spec asks for.

## Commands

```bash
# everything: clean run, 80 ms and 150 ms impaired runs (message and packet level),
# lagging player, temporary stall, trades, near-misses, eight players, room full, reconnect
node tools/netlab/run.js --suite

# one run
node tools/netlab/run.js --scenario clean --players 4 --seconds 30
node tools/netlab/run.js --scenario impaired --players 4 --mode message --rtt 80  --jitter 10 --loss 0.005
node tools/netlab/run.js --scenario impaired --players 4 --mode packet  --rtt 150 --jitter 20 --loss 0.02
node tools/netlab/run.js --scenario trade    --players 2 --script trade    --fighters blaze,blaze --stocks 3 --mode message --rtt 150 --jitter 20
node tools/netlab/run.js --scenario nearmiss --players 2 --script nearmiss --fighters blaze,blaze --stocks 3 --mode message --rtt 150 --jitter 20
node tools/netlab/run.js --scenario eight    --players 8 --mode message --rtt 150 --jitter 20 --loss 0.01
node tools/netlab/run.js --scenario roomfull
node tools/netlab/run.js --scenario reconnect

# replay cost at eight players
node tools/netlab/run.js --scenario eight --players 8 --mode message --rtt 150 --replay-horizon 0
node tools/netlab/run.js --scenario eight --players 8 --mode message --rtt 150 --replay-horizon 8
```

Reports land in `tools/netlab/out/report.{json,md}` for `--suite`, or
`tools/netlab/out/<scenario>.{json,md}` for a single run. `--out` / `--md` override the
paths; `--seed` makes a run repeatable.

## Two browser sessions

`tools/netlab/browser/index.html` is one page per client session; it imports the shipped
net client and simulation straight from source, so no bundler is involved.

```bash
node server/index.js --port 8787 --static .
# open http://127.0.0.1:8787/tools/netlab/browser/index.html?name=A&auto=1 in two tabs
```

`?auto=1` drives inputs so a match can finish unattended; `?name=`, `?fighter=`,
`?stage=`, `?horizon=` and `?ws=` are also honoured.

## Impairment models

- **message** (`impairment.js`, `createDelayedSocket`): every WebSocket message is delayed
  independently from a seeded generator, so jitter can reorder and `lossRate` can drop a
  snapshot or an input frame. Predictable replay; it is *not* what TCP does.
- **packet** (`impairment.js`, `createPacketProxy`): a real TCP relay that cuts the stream
  into segments, retransmits a lost segment after an RTO and holds every later segment
  behind it. This is where WebSocket's ordered delivery is actually observed.

## What is measured

- `inputToPoseMs` — input poll to the first rendered sample containing it.
- `inputToHitMs` — the input that started the attack to the arrival of the server `hit`
  event. It includes the move's own startup/active window.
- `correctionPx` — how far reconciliation moved the local fighter.
- `hitRenderedVsAuthPx` — distance between the pose the client was showing for the target
  and the authoritative pose the server confirmed the hit against.
- `reconcileCostMs` / `restoreCostMs` / `replayCostMs` — client CPU cost of reconciliation.
- server `loopMs`, `skippedTicks`, per-connection `stalls`, `snapCoalesced`,
  `eventOverflows` — outbound queue behaviour.
- `snapshotHashChecks` / `snapshotHashMismatch` — every snapshot is restored and hashed
  against the hash the server sent.
- probes (`hitprobe.js`) — for every melee attack, which targets the client was *showing*
  in range versus which the server confirmed.
