# Verification

Commands, measured results and remaining limitations for Brawl Arena Online.

Every result below is labelled **measured** (produced by the command shown, on this machine) or
**inferred** (reasoned from the code or the reference, not run).

## Environment

| Item | Value |
| --- | --- |
| OS | Windows 11 (10.0.26200), x64 |
| Node | v24.19.0 |
| Three.js | 0.187.0 (pinned) |
| Test runner | `node --test` (no framework, no Playwright) |

## 1. Simulation rules, replay and reference fidelity

Command (all suites, 84 tests):

```
node --test "tests/*.test.mjs"
```

`node --test tests/` — the form in `package.json`'s `npm test` — fails on this Node/Windows
combination with `Cannot find module 'D:\Projects\Brawl\tests'`; the glob form above works.
Reported to `shell` (owner of `package.json`).

Result: **84 pass, 0 fail** (measured, 0.6 s).

| Suite | File | Covers |
| --- | --- | --- |
| Deterministic replay | `tests/determinism.test.mjs` | identical seed + inputs → identical hash chain; recorded-input replay reproduces events and hashes; `snapshot`/`restore` round trip and mid-match replay; seeded bots; `src/sim` purity (no clocks, `Math.random`, DOM, Node built-ins) |
| Movement | `tests/movement.test.mjs` | jump response, double-jump limits, late-jump grace window, one-way crossings both ways, drop-through, solid ground from below, fast fall, movement timings vs the reference |
| Combat | `tests/combat.test.mjs` | one hit per eligible target, aim independent of the jump edge, tap/charge release, charge minimum, special cooldown, projectile expiry and single hit, held fire, attack timings, damage/knockback/hitstun formula, observable `special_release` |
| Items | `tests/items.test.mjs` | one pickup per claim, simultaneous claims, held-item rule, heal cap, bat 6 / hammer 3 swings, hammer heavier than bat, bomb fuse and single blast hit, spawn cadence and field cap, items coming to rest |
| Rules | `tests/rules.test.mjs` | 100 % / three stocks, knockback rises as health falls, one stock per KO on all four boundaries and on zero health, respawn invulnerability, match end, explicit final-stock draw, no further losses after elimination |
| Reference fidelity | `tests/data-fidelity.test.mjs` | fighter stats, move damage/angles/knockback constants, hitbox rects, all seven stages (rects, blast zones, view rects, spawns), items, global tuning, tuning mirrors, pure-data exports, spawns with ground under them, no solid body burying a fighter |
| Reference provenance | `tests/data-provenance.test.mjs` | every `// ref` citation in `src/sim/data/**` points at identifiers and literals that exist in `Brawl_Arena_Online.html` (131 citations, 97 verbatim) |
| Input | `tests/input.test.mjs` | tap latching, held edges, aim from the up/down bindings, default keyboard and pad bindings, blur/hidden-tab/pad-disconnect clearing, remap, UI actions kept out of the sim frame |
| Solid-collision branch | `tests/sim-solid-branch.test.mjs` | direct coverage of `oneWay: false` with a synthetic stage: side push-out, head bonk, landing on a solid top, no drop-through |
| Grounded Down+Attack | `tests/down-attack.test.mjs` | the down sweep stays on the platform and lands; Down alone still drops through and costs the stock from the main ground; Down held past the sweep drops again; a blaster aimed down from the ground fires without dropping |

### Movement and attack timings against the reference prototype (measured)

Reference oracle: `tests/support/reference.mjs` re-integrates the prototype's per-tick movement
(`upd()`, lines 142–154) and holds its tables. It is built from the **whole** arena, because a
rightward jump from the middle of Battle Plains lands on the ledge above it and that is what sets
the airtime and therefore the peak air speed. The simulation is compared against it with exact
equality (1e-9).

| Fighter | Ground speed after 100 steps (sim / ref) | Run distance (sim / ref) | Jump apex (sim / ref) | Steps to apex (sim / ref) | Peak air speed (sim / ref) | Airtime (sim / ref) | Attack startup / active / recovery / cooldown | First hit step |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Blaze | 3.200 / 3.200 | 307.2 / 307.2 | 115.50 / 115.50 | 20 / 20 | 6.766323 / 6.766323 | 28 / 28 | 4 / 6 / 6 / 22 | 4 |
| Bruno | 3.200 / 3.200 | 307.2 / 307.2 | 95.00 / 95.00 | 18 / 18 | 6.160000 / 6.160000 | 37 / 37 | 12 / 6 / 16 / 34 | 12 |
| Zip | 3.200 / 3.200 | 307.2 / 307.2 | 138.00 / 138.00 | 22 / 22 | 7.526357 / 7.526357 | 34 / 34 | 3 / 4 / 4 / 22 | 3 |
| Mystic | 3.200 / 3.200 | 307.2 / 307.2 | 115.50 / 115.50 | 20 / 20 | 6.766323 / 6.766323 | 28 / 28 | 4 / 6 / 6 / 22 | 4 |

- Every movement figure matches the reference exactly for all four fighters (measured): steady
  ground speed, 100-step run distance, jump apex, steps to apex, peak air speed, airtime and the
  double-jump peak.
- The reference applies ground acceleration on the tick a ground jump starts (line 142 reads `f.g`
  before line 144 clears it). The simulation now does the same (`simcore` #101); an earlier
  measurement of mine that reported a 3.6 % air-speed deviation used an oracle containing only the
  ground platform, which gave a longer airtime and a higher peak. That note is withdrawn — see
  the reconciliation in #104.
- Attack timings: Blaze and Mystic equal the reference `4/6/6` with cooldown 22 (measured).
  Bruno (`12/6/16`, `10/6/14`, `13/6/17`, cooldown 34/30/36) and Zip (`3/4/4`, `3/4/4`, `4/4/5`,
  cooldown 22) are the documented weight-class deviation from coordinator decision #45 / `data`'s
  #51; the tests assert the deviation's shape (readable windup, punishable recovery, hitbox window
  always `[startup, startup+active)`) rather than reference equality.
- `moves.special.recovery` is 6, not the reference's 0 (`data`'s #73) — asserted as a documented
  deviation; `special_release` is observable for exactly those 6 ticks (measured).

### Documented deviations from the reference

The prompt asks for the prototype values as the first tuning pass, so these are deliberate and each
carries a `// TUNED:` line in the data or the sim. Everything else is asserted equal to the
reference.

| # | Deviation | Reference | Shipped | Why |
| --- | --- | --- | --- | --- |
| 1 | Bruno's attack timings | 4 / 6 / 6 | forward 12 / 6 / 16, up 10 / 6 / 14, down 13 / 6 / 17 (cooldown 34 / 30 / 36) | a readable windup and a punishable whiff (coordinator #45, `data` #51) |
| 2 | Zip's attack timings | 4 / 6 / 6 | forward 3 / 4 / 4, up 3 / 4 / 4, down 4 / 4 / 5 | quick attacks with a smaller payoff (coordinator #45) |
| 3 | `moves.special.recovery` | 0 | 6 | the release pose and cue need ticks to land on (`data` #73) |
| 4 | Grounded Down + Attack | drops through any platform | performs the down sweep and stays on the platform | with every platform one-way the reference's own sweep is impossible on the ground (coordinator #127, `simcore` #131) |
| 5 | Grounded Down + item attack | drops through | suppressed for `item_fire` / `item_throw` as well | a blaster aimed down from the ground would otherwise fire once and fall out of the stage (coordinator #132) |

Deviations 4 and 5 are covered by `tests/down-attack.test.mjs`; 1–3 by
`tests/data-fidelity.test.mjs` and `tests/combat.test.mjs`.

### Damage, knockback and hitstun (measured)

Reference `hit()`: `dmg *= 1.4`, `v.dmg += dmg`, `kb = (4 + v.dmg*0.13 + dmg*0.3) * m / weight`,
`stun = min(40, kb*1.8|0)`.

| Case | Sim | Reference |
| --- | --- | --- |
| Blaze forward, target Bruno | 8.400 | 8.400 |
| Bruno forward | 10.920 | 10.920 |
| Zip forward | 6.720 | 6.720 |
| Mystic forward | 7.560 | 7.560 |
| Blaze special shot | 5.600 | 5.600 |
| Blaze bat swing | 16.800 | 16.800 |
| Blaze hammer swing | 21.840 | 21.840 |

Knockback and hitstun are asserted against the same formula for every fighter, weapon and
projectile at 100 % and 40 % health, including the target's weight (measured).

### Rules verified (measured)

- Identical seed and inputs produce identical state hashes for 900 scripted steps; a replay of the
  recorded frames reproduces the event log and the hashes; `restore(snapshot(s))` hashes identically
  and continues identically from mid-match.
- A late-jump grace window of `TUNING.lateJumpGrace` = 6 steps consumes the first jump: a press
  inside the window is the ground jump, and no airtime ever holds more than one aerial jump.
- One-way platforms pass from below and land from above; holding down drops through; solid ground
  blocks from below and from the sides.
- Each attack hit resolves once per eligible target (invulnerable targets are skipped); a second
  swing after the cooldown lands again.
- Simultaneous pickup claims resolve to exactly one `pickup`; a fighter already holding an item
  cannot claim a second (heal excepted).
- Projectiles expire on their own lifetime (80 ticks special, 45 blaster); the blaster fires on a
  held attack every 11 ticks until the 14-round magazine is empty.
- Crossing any of the four blast boundaries, or reaching zero health, costs exactly one stock;
  respawn grants the full 150-tick invulnerability, which blocks hits and then expires.
- Simultaneous final-stock KOs end the match with `winner: null, draw: true`.

## 2. Online play — two sessions, eight clients, impaired runs

Two browser sessions against the real room server (`node server/index.js --port 8788 --static dist`,
production build, Chromium 158, real GPU), and `tools/netlab` for the eight-client and impaired
runs. All measured.

### Two browser sessions (measured)

Room `KAEA`: two sessions plus four CPU slots added through the client's own `net.addBot()`, host
stage set to Neon City XL.

- **Stage selection**: the host's stage has to be set through `net.setStage('neon')`; the lobby's
  "Choose stage" button opens the offline picker and its START FIGHT starts a **local practice
  match** while the room stays in the lobby (see findings). The server-side stage change itself
  works and both sessions rendered Neon City XL.
- **Identical event streams**: both sessions counted exactly the same deduplicated events in match
  1 — 313 events: 63 `hit`, 12 `ko`, 12 `stock_lost`, 9 `respawn`, 3 `eliminated`, 6 `spawn_item`,
  8 `charge_start`, 8 `charge_release`, 8 `projectile_spawn`, 3 `projectile_hit`,
  5 `projectile_expire`, 14 `jump`, 32 `double_jump`, 68 `land`. `match_end` at tick 2465, winner
  slot 2.
- **Simultaneous hits**: both sessions saw the same two ticks with two different attackers
  (t=1041 attackers 5 and 2; t=1410 attackers 4 and 5).
- **Stock changes and spectating**: both local players were eliminated and both sessions reported
  `spectating: true`; the results screen lists place, stocks, KOs, damage and health per slot.
- **Rematch**: "Rematch (ask the room)" started match 2 on both sessions (`matchStarts` 2), and the
  counts matched again (125 `hit`, 25 `ko`, 4 `pickup`, 3 `item_use`, 2 `item_break`,
  17 `spawn_item`).
- **Client metrics (session A, match 2)**: 4608 snapshot hash checks with 0 mismatches, 4608
  reconciles, 0 resyncs, `inputToPoseMs` p95 0.2 ms, correction p95 1.79 px (max 759.7 px, a respawn
  teleport), 6 corrections over 24 px.
- **Two-human match** (clean room, A driving, B idle): `inputToPoseMs` p95 0.2 ms;
  `inputToHitMs` n=2, mean 155.1 ms, p50 198.3 ms; attack→hit 4 and 9 ticks; correction p95 0 px,
  max 3.5 px; 1942 snapshot hash checks, 0 mismatches; 0 dropped ticks; snapshot gap p50 16.5 ms /
  p95 21.2 ms; `renderAheadTicks` p50 −1.44; B lost two stocks.
- **Disconnect and rejoin**: `net.dropSocketForTest()` in session B; the client reconnected on the
  same seat (`p4`, local slot 1) with prediction rebuilt, `reconnects: 1`, 0 hash mismatches, and
  session A saw the player connected again.
- **Late join**: a third client joining mid-match became a spectator (slot −1, `spectator: true`).
- **Room full**: a room with one human and seven CPU slots (8/8) refused a ninth browser client
  with `ROOM_FULL` — "Room T2EB is full (8/8). Try again when someone leaves." — shown in the lobby.

### Eight clients and impaired runs — `tools/netlab` (measured)

`node tools/netlab/run.js …` against the real server and the real simulation; reports in
`tools/perf/results/netlab-*.md`.

| Run | Completed | input→pose p95 | input→hit p50/p95 | attack→hit p50 | correction p95 / max | >24 px | server tick p95 / max | skipped | snapshot gap p95 / max | hash mismatches |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| clean, 8 players, Neon XL | 8.22 s | 0.37 ms | 169.8 / 263.1 ms | 8 ticks | 0 / 6.82 px | 0 | 0.735 / 1.864 ms | 0 | 30.4 / 32.5 ms | 0 of 3920 |
| 80 ms, 10 ms jitter, 0.5 % loss (message) | 10.42 s | 0.34 ms | 447.2 / 447.2 ms | 4 ticks | 0.71 / 52.1 px | 7 | 1.335 / 7.421 ms | 2 | 31.5 / 139.4 ms | 0 of 4891 |
| 150 ms, 20 ms jitter, 1 % loss (message) | 24.95 s | 0.25 ms | 545.2 / 545.2 ms | 20 ticks | 6.80 / 234.0 px | 42 | 1.083 / 33.673 ms | 16 | 34.5 / 373.5 ms | 0 of 11624 |
| 150 ms, 20 ms jitter, 2 % loss (packet) | 23.22 s | 0.52 ms | 582.6 / 582.6 ms | 12 ticks | 12.10 / 428.8 px | 204 | 0.966 / 3.669 ms | 15 | 132.0 / 367.7 ms | 0 of 10800 |

- **Trades and near-misses** (clean → 80 ms → 150 ms message → 150 ms packet): hit events 32 / 34 /
  48 / 54; mirrored trades 2 / 0 / 1 / 0; same-tick trades 2 / 0 / 1 / 0; client false hits
  6 / 10 / 31 / 46; server hits not rendered 6 / 9 / 14 / 40; disagreement rate 0.185 / 0.264 /
  0.294 / 0.541; probe agreement on authoritative poses 0.908 / 0.931 / 0.928 / 0.843;
  rendered-vs-authoritative pose at the hit p50 1.81 / 1.85 / 9.53 / 21.67 px and p95 13.4 / 22.6 /
  45.4 / 136.7 px.
- **Reconciliation cost** (worst client): p95 0.13 / 0.32 / 0.30 / 0.34 ms; the 150 ms message run
  had one 312 ms spike.
- **Room full**: `ROOM_FULL` — "Room 7VFT is full (8/8). Try again when someone leaves." — and
  `ROOM_NOT_FOUND` for an unknown code; occupancy 8/8.
- **Reconnect**: resumed in 340.9 ms on the same seat with prediction rebuilt and a fresh snapshot
  at tick 110 after dropping at tick 90.
- **Slow client**: the server closed a stalled client after 6020 ms with "Client could not keep up
  with the room." (10 419 buffered, 72 snapshots coalesced, 1 stall) while a healthy client kept
  345 snapshots with 0 hash mismatches.
- **Caveat**: netlab runs the server, all clients and the impairment in one Node process, so its
  "server tick time" and skipped-tick counts are in-process figures, not a real-server measurement.
- The two browser tabs also share one browser, so the background tab is throttled (60–289 dropped
  ticks and one 15.9 s snapshot gap in session A). The netlab numbers are the clean ones.

## 3. Stages, lobby, captures, readability

Captures are in `tools/capture/out/`; the helpers and the exact commands are in
`tools/capture/README.md`. All measured on the production build, Chromium 158, 1920×1080.

| Capture | Scene | Measured with it |
| --- | --- | --- |
| `01-lobby.png` | lobby over the live stage backdrop | "Practice ready", online room panel, controls |
| `02-fighter-select.png` | fighter select with live rig preview | CPU opponent / level / stock pickers |
| `03-battle-plains-normal-zoom.png` | Battle Plains, four fighters | zoom 1, 960-unit view, 112 draw calls |
| `04-neon-xl-widest.png` | Neon City XL, eight fighters | widest framing reached in 25 s: zoom 1.146, 1745-unit view, 7 living, 185 draw calls |
| `05-citadel-xl-min-zoom.png` | Citadel XL, eight fighters | camera at its minimum readable scale: zoom 1.087 (floor 1.100), 8 living, 6 items, 186 draw calls |
| `06-online-results-a.png` | results after a two-session match | places, stocks, KOs, damage, health |
| `07-room-full-refusal.png` | ninth client refused | `ROOM_FULL` message in the lobby |
| `08-offline-practice.png` | practice with the network cut | 178 ticks in 3 s, 112 draw calls |

Readability, read off the captures (measured):

- At the minimum scale on Citadel XL every fighter keeps its tag and numbered marker, the eight HUD
  panels stay legible, and the minimap's view rectangle matches the camera.
- Fighter silhouettes stay distinguishable at that scale by shape (Mystic's hat, Bruno's horns,
  Zip's scarf, Blaze's crest).
- Items read as icons (bat, hammer, bomb with fuse, blaster) and the KO edge marker names the
  fighter and the cause.
- On Neon City XL the widest framing reached in 25 s was 1.146, not the 1.100 floor: the eight
  fighters never spanned the 1745 units the floor needs. Citadel XL reached it.

## 4. Performance

Harness: `tools/perf/perf.mjs`; results in `tools/perf/results/`; commands in
`tools/perf/README.md`. All measured.

**Machine**: AMD Ryzen 9 9950X (16 cores / 32 threads), AMD Radeon RX 9070 XT (driver
32.0.32029.2010), 63.6 GB RAM, Windows 11 10.0.26200, Chromium 158.0.0.0 headless with the real GPU
(`ANGLE (AMD, AMD Radeon RX 9070 XT … Direct3D11 …)`), production build served by `vite preview`.

**Scene**: eight-player Neon City XL, seed 7, one local slot and seven bots, items and projectiles
in play throughout (items max 6, mean 3.17; projectiles max 4, mean 0.38; 6–8 fighters living;
camera zoom 1.18–2.08).

### Baseline — 1920×1080, tier `high`, 10 s warm-up, 20 s window

| Metric | Value |
| --- | --- |
| Frames / fps | 2389 frames, 119.5 fps |
| Frame interval | p50 8.30 ms, p95 8.40 ms, p99 8.50 ms, max 20.8 ms |
| Frames over 16.7 ms / dropped (>25 ms) | 3 / 0 |
| CPU — renderer submission | mean 1.15 ms, p95 1.50 ms |
| CPU — simulation tick | mean 0.120 ms |
| CPU — presentation frame | mean 1.05 ms |
| GPU (`EXT_disjoint_timer_query_webgl2`) | mean 2.29 ms, p95 4.63 ms, p99 6.20 ms, max 9.93 ms |
| Draw calls (all passes) | mean 170.1, p95 205; 41 238 triangles |
| Programs / geometries / textures | 30 / 103 / 21 |
| JS heap | 31.1 MB |
| Settings | tier `high`, bloom on, shadows off, 1920×1080 buffer at ratio 1 |

The 16.7 ms p95 budget is met with a p95 of 8.40 ms. With a 5 s warm-up the first run after a page
load showed one 4.4 s frame; with a 12 s warm-up the longest frame was 62 ms — the first match
compiles shaders.

### Resolution, shadows and post-processing compared independently

Each row is the same scene and seed. The tier rows were re-measured on the build that includes
`shell`'s graphics fixes (`cd9f8a1b9f`), 8 s warm-up, 15 s window; the post-processing rows are from
the earlier build of the same scene.

| Variant | Buffer | fps | p50 / p95 / p99 | max | Draw calls | Triangles | GPU mean |
| --- | --- | --- | --- | --- | --- | --- | --- |
| tier `high` (baseline) | 1920×1080 | 207.7 | 4.20 / 8.40 / 8.50 | 87.6 ms | 178.9 | 41 110 | 1.65 ms |
| tier `medium` | 1600×900 | 237.3 | 4.20 / 4.30 / 8.20 | 16.6 ms | 176.2 | 41 118 | 1.56 ms |
| tier `low` (integrated-GPU tier) | 1280×720 | 239.1 | 4.20 / 4.30 / 4.40 | 12.5 ms | 163.2 | 41 081 | 0.72 ms |
| `high`, bloom off (earlier build) | 1920×1080 | 119.4 | 8.30 / 8.50 / 8.50 | 16.6 ms | 166.1 | 35 225 | 1.99 ms |
| `high`, composer bypassed (earlier build) | 1920×1080 | 117.6 | 8.30 / 8.50 / 12.50 | 16.6 ms | 165.3 | 31 752 | 1.14 ms |

Frame rate in these runs tracks the browser's `requestAnimationFrame` cadence (240 Hz here), so the
frame-interval percentiles are the meaningful figures: every variant is inside the 16.7 ms p95 budget.

**Tier switching no longer costs a frame.** Before `shell`'s fix, switching to `medium` produced a
1008.6 ms frame inside the measurement window; on the fixed build the same `medium` run peaks at
16.6 ms (`shell` measured 29.1 ms for a live `high → medium` switch). A graphics change now compiles
with `renderer.compileAsync` and pushes one warm frame through the rebuilt pipeline.

**Dynamic shadows: measured, implemented, and not offered.** Measured through the shell's own
`measureShadows` in this scene (60 frames, 1024 map): off 0.345 ms average (p95 0.400), on 0.937 ms
(p95 2.100), **+0.592 ms per frame**. `shell` then wired the setting to a real caster and measured
what it changes on screen: rendering the same instant with shadows off and on, **0 of 1 637 760
pixels changed**, because every stage mesh is an unlit `MeshBasicMaterial` carrying baked shading and
cannot receive a shadow, and the key light is near-frontal in a straight-on orthographic view. The
coordinator therefore dropped the option (decision #169): presentation refuses to enable a shadow map
with no lit receiver and records `ctx.lighting.shadowsUnsupported = true`. Measured on the fixed
build with `graphics.shadows: true` still in settings: `shadowMap.enabled false`, `shadowsEnabled
false`, `shadowsUnsupported true`, no frame-time cost. The prompt's "measure the cost of dynamic
shadows before adding them" is satisfied by that measurement plus the blob contact shadows that are
in use.

### Lifecycle and cold start

- **Ten rematches across four stages** (plains, neon, citadel, forge): geometries 109 → 104,
  textures 23 → 17, programs 24 → 18, scene children 16 → 16, JS heap 331.9 → 339.3 MB
  (+7.3 MB over ten cycles). `performance.memory` is quantized and no GC was forced, so the heap
  figure is indicative; the renderer counters show no growth.
- **Cold time to first playable practice** (fresh tab, production build): boot ready 526.5 ms after
  navigation start; first fight tick at 2557 ms, of which about 2.0 s is the 120-tick countdown.
- **Real GPU**: `check-browser probe` reports `AMD Radeon RX 9070 XT`, WebGL 2 through ANGLE
  Direct3D11 and WebGPU enabled; the client reports the same renderer string. Nothing here ran on a
  software rasteriser.

## 5. Rendered client in two engines, offline practice

- **Chromium 158** (real GPU): every suite, capture, online run and offline run above.
- **Second engine — not testable on this machine, and that is a limitation, not a pass.** The only
  non-Chromium engine reachable from here is omp's headless WebKit (Safari 605.1.15), and it has
  **no WebGL 2**: `document.createElement('canvas').getContext('webgl2')` is null, the client stops
  at its boot overlay and fatal strip with "This browser cannot start WebGL 2, which Brawl Arena
  Online needs. Try a current Chromium, Firefox or Safari with hardware acceleration enabled."
  (read from `#boot-msg` and `#fatal`; that engine's screenshot hook reports success without
  writing a file, so there is no capture of it), and the console carries one error,
  "WebGL 2 is not available in this browser." The bundle itself parses there — the entry module
  imports cleanly and every ES2022 feature probed is supported — and that engine also has no
  `navigator.getGamepads` and no `AudioWorkletNode`. No other engine is available: this machine has
  Chrome (Chromium) only — no Firefox, Edge or Safari is installed, and `check-browser` drives
  Chromium alone. So the rendered client is **verified in Chromium only**; cross-engine rendering is
  an unsupported configuration here.
- **Offline practice**:
  - With the network cut after load (`navigator.onLine === false`, no socket): the lobby still
    offers practice, QUICK FIGHT starts a match and it plays — 178 ticks in 3 s, four slots,
    112 draw calls.
  - With no server at all, the production build opened from `file:///…/dist/index.html`: boot ready,
    every module `real`, no page errors, practice playing at 151 ticks in 2.5 s.
  - Unsupported configuration: a cold start with the network already down cannot load the page —
    Chromium's offline emulation refuses even loopback navigation (`ERR_INTERNET_DISCONNECTED`).
    Load first (or from `file://`), then go offline.

## Findings reported to their owners

1. **`ui` / `shell`** — in an online room, "Choose stage" opened the offline picker and its
   START FIGHT started a **local practice match** while the room stayed in the lobby, so the host
   could not select the stage through the UI. **Fixed by `ui` (#160) and re-verified by me** on the
   rebuilt production build: after **Create private room** the three practice buttons are disabled
   and the room panel's **Choose stage** opens a picker titled "Stage (host picks)" with no
   START FIGHT; clicking **Neon City XL** returns to the lobby with
   `net.state().stageId === 'neon'` and `matchActive === false`.
2. **`shell`** — `settings.graphics.shadows` enabled the shadow map with no caster, so the toggle
   cost frame time (~11 draw calls, p95 8.4 → 12.5 ms) and showed nothing. **Closed**: wired to a
   real caster, measured as producing no visible change (0 of 1 637 760 pixels), and dropped by
   coordinator decision #169; the guard now refuses to enable a shadow map with no lit receiver.
3. **`shell`** — switching quality tier cost a one-off ~1.0 s frame (measured 1008.6 ms on the
   `medium` switch). **Closed**: programs are warmed after the switch, and the same run now peaks at
   16.6 ms (`shell` measured 29.1 ms for a live switch).
4. **`shell`** — `npm test` as written (`node --test tests/`) fails on this Node/Windows
   combination; `node --test "tests/*.test.mjs"` works.
5. Historical, not reproducible on the current build: a build that still contained the shell's
   props layer had a mesh whose `material` slot held another Mesh, which crashed
   `measureShadows` with `customProgramCacheKey is not a function`.

## Limitations

- **Jump height, not walls, bounds under-stage recovery** (measured by `simcore`, #114): with every
  platform one-way a fighter 20 px below Battle Plains' main body underside rises straight through
  it with two aerial jumps and lands on top (`landed on p0 at y=-400 after 2 jumps, apex -317`).
  One aerial jump from 20 px below is not enough (a jump gives ~98 px of rise, clearing a 120 px
  body needs ~140 px) and 180 px below with two jumps is not enough either (~196 px against ~300 px);
  both lose the stock at the blast line. The reference behaves the same way because its platforms
  are one-way too, so this is a known limitation rather than a defect.
- **Down on the main floor is lethal** (measured): holding Down on the main ground drops the
  fighter out of the stage (`lost a stock at tick 32`). That is exactly what the reference does
  (`if(i.d&&f.g)f.drop=12` with the landing test skipped while `drop > 0`), and deviations 4 and 5
  above keep the down sweep and a down-aimed item attack usable on the ground.
- **Not observed by anyone on this machine** (from `verify-client`'s #149): a real focus loss
  (headless Chromium never blurred the tab, so the blur check used a synthetic `Event('blur')`); a
  physical gamepad (`navigator.getGamepads` stubbed); an individual lip check for Sky Towers,
  Floating Isles and Citadel XL (they share the generator verified on the other four arenas); and
  fx's own fuse-length / blink-rate and `charge01` projectile-size figures.

- The input suite drives the real module through a stubbed environment (fake window/document, a
  stubbed Gamepad API). A physical pad and a real browser focus loss are **inferred** from the
  same code paths, not measured here.
- `tests/data-provenance.test.mjs` checks that citations point at identifiers and literals that
  exist in the reference; the *values* are asserted separately in `data-fidelity.test.mjs`.
- 30 of the 131 citations are partial quotes (for example `f.cd = 22`, where the reference reads
  `f.cd=f.bat==2?42:22`), so they are verified token by token rather than verbatim.
- The two-session browser run shares one browser, so the background tab is throttled; latency and
  correction numbers come from `tools/netlab`, which is not a real-network measurement either
  (server and clients in one process).
- The second engine available here has no WebGL 2, so cross-engine rendering is unverified.
- GPU time comes from `EXT_disjoint_timer_query_webgl2`; on drivers without it the harness reports
  `gpu.supported: false`.
