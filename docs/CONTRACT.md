# Brawl Arena Online — swarm contract

Authoritative map of who owns which path, and the interfaces everyone builds against.
Read this before writing code. If you need a change to this file, post the request to the
board and tag `@coordinator`; do not edit it yourself.

## Sources of truth

- `Brawl_Arena_Online_Prompt.md` — the spec. Every requirement in it is in scope.
- `Brawl_Arena_Online.html` — the playable design reference (39 KB, single file). Read it.
  It is the source for tuning values, platform layouts, controls, item behaviour and bot
  behaviour. It is **not** a source for code: everything shipped is original.
- The three judgement moments: (1) fighter selection to a real fight against three CPU
  opponents inside the first minute; (2) a jump responds immediately, a heavy strike has an
  unmistakable windup; (3) a clean knockout stays readable in an eight-player scramble.
- The signature sequence: Neon City XL, Bruno plants for a hammer swing while Zip skims a
  ledge; on contact the arc stops at contact, sparks trace Zip's launch direction, the camera
  makes room for the flight path, rail lights keep their rhythm, and if Zip crosses the
  boundary the edge marker and sound name exactly where the stock was lost.

## Stack

- Three.js, **pinned exact version** in `package.json` (chosen and posted by `shell`).
- `ws` for the room server, `vite` for dev/build. **No other runtime or dev dependencies.**
  No Playwright, no test framework: use `node --test`, and for browser work use the
  `browser-check` skill (`check-browser visit`) or the `browser` namespace in `eval`.
- ES modules everywhere. Node 20+.
- `src/sim/**` is pure JavaScript: no DOM, no Three.js, no Node built-ins, no `Math.random`,
  no `Date.now`, no `performance.now`. It must run identically in the browser and in Node.
- `docs/`, `README.md` at the end; `scratch/<your-name>/` for throwaway files, deleted
  before you post `[done]`.

## Path ownership — exactly one writer per path

| Path | Owner |
| --- | --- |
| `src/sim/data/**` | `data` |
| `src/sim/*.js` except `bots.js` | `simcore` |
| `src/sim/bots.js` | `bots` |
| `server/**`, `src/client/net/**`, `tools/netlab/**` | `net` |
| `package.json`, `vite.config.js`, `index.html`, `src/client/main.js`, `src/client/app/**`, `src/client/render/{renderer,scene,lighting,post,quality,assets,materials}.js` | `shell` |
| `src/client/render/stages/**` | `stages` |
| `src/client/render/fighters/**` | `fighters` |
| `src/client/render/fx/**`, `src/client/render/camera/**` | `fx` |
| `src/client/ui/**` | `ui` |
| `src/client/hud/**` | `hud` |
| `src/client/input/**` | `input` |
| `src/client/audio/**` | `audio` |
| `tests/**`, `tools/perf/**`, `tools/capture/**`, `docs/VERIFICATION.md`, `README.md` | `qa` |
| `docs/CONTRACT.md` | coordinator |

Never edit another worker's path. If you need something changed there, post to the board
naming that worker. `shell` initialises the git repo; nobody else runs `git init`. Commit
only files you own, with the `commit` namespace in `eval`.

## Simulation plane

- x right, y up, units are the reference's pixels, origin as in the reference.
- Fighters and stage collision live on one plane. Everything else is presentation.
- One fixed 60 Hz tick, independent of rendering. Presentation timers, camera, particles,
  audio and HUD animation never enter simulation state.

## Data modules (`data` owns, everyone imports)

```js
// src/sim/data/fighters.js
export const FIGHTERS; // { blaze, bruno, zip, mystic }
// each: { id, name, stats:{ runAccel, maxRun, airAccel, airMaxSpeed, gravity, fastFallSpeed,
//          jumpVel, doubleJumpVel, weight, ... },
//         body:{ w, h },               // hurtbox base rect
//         moves:{ forward, up, down, special },  // + per-fighter extras the reference has
//         projectile:{ speed, life, size, damage, ... } }
// move: { startup, active, recovery,            // in ticks
//         hitboxes:[{ from, to, x, y, w, h }],  // tick window + rect relative to fighter
//         damage, angle, baseKb, kbScale, hitstun, hitstop,
//         charge:{ maxTicks, minTicks, curve, ... } }

// src/sim/data/stages.js
export const STAGES; // { plains, towers, isles, citadel, neon, crystal, forge }
// each: { id, name, size:'compact'|'xl',
//         platforms:[{ id, x, y, w, h, oneWay }],   // x,y = rect min corner, y up
//         spawns:[{ x, y }],
//         blast:{ left, right, top, bottom },
//         view:{ minX, maxX, minY, maxY, pad },   // camera framing hints
//         theme:{ ... } }                          // visual direction, consumed by `stages`

// src/sim/data/items.js
export const ITEMS; // { heal, bat, hammer, blaster, bomb } with counts/limits/fuse/damage

// src/sim/data/tuning.js
export const TUNING; // gravity, jumpBuffer, lateJumpGrace, fastFall, dropThrough,
//                     knockback formula, hitstop scaling, stocks, startHealth,
//                     respawnInvulnTicks, itemSpawnInterval, ...

// src/sim/data/controls.js
export const ACTIONS;        // ['left','right','up','down','jump','attack','special','menu','mute','rematch']
export const DEFAULT_KEYS;   // { action: [codes] } — A/D/arrows, W/Up/Space, S/Down, F/period, G/slash, Esc, M, Enter
export const DEFAULT_PAD;    // Xbox layout: stick or D-pad move, A attack, X special, B jump
```

Values come from the reference. Anything the reference does not state is marked `// TUNED:`
with a one-line reason.

## Simulation API (`simcore` owns, everyone imports from `src/sim/index.js`)

```js
export const TICK_HZ;   // 60
export const DT;        // 1/60

export function createMatch(cfg);
// cfg: { seed:int, stageId, rules:{ stocks, startHealth }, slots:[{ fighterId, kind:'human'|'bot' }] }
// -> state

export function step(state, inputs);
// inputs[i] is the InputFrame for slot i. Mutates state. Appends to state.events.

export function snapshot(state);   // plain JSON, stable key order, no functions, no cycles
export function restore(snap);     // -> state
export function stateHash(state);  // -> hex string over the authoritative fields

export const NO_INPUT;
export function makeInput({ mx, my, jump, attack, special }); // normalises edges
// InputFrame: { mx:-1..1, my:-1..1, jump, attack, special,
//               jumpPressed, attackPressed, specialPressed, specialReleased }
// The caller latches edges between ticks; the sim only reads them.

export function createBot(slot, level, seed); // -> { think(state) -> InputFrame }
```

State the rest of the game can rely on (read-only for everyone else):

```js
state = { tick, seed, rng, stageId, rules, phase:'countdown'|'fight'|'over', winner,
  slots:[{ slot, fighterId, kind, stocks, health, eliminated, spectator,
           x, y, vx, vy, facing, onGround, jumpsLeft, action, actionTick, actionTotal,
           charge01, invulnTicks, hitstunTicks, heldItem, itemAmmo, respawnTicks,
           lastHitBy, ... }],
  projectiles:[{ id, owner, kind, x, y, vx, vy, life }],
  items:[{ id, kind, x, y, state, fuseTicks, ammo }],
  events:[ ... ] }
```

Events (`state.events`, drained by the caller every tick; each carries `t` = tick and `type`):

`spawn_item`, `pickup`, `item_use`, `item_break`, `hit` (attacker, target, damage, kb, angle,
heavy, hitstopTicks, x, y), `ko` (slot, cause:`'health'|'ringout'`, x, y, dirX, dirY),
`stock_lost`, `respawn`, `eliminated`, `match_end` (winner or draw), `jump`, `double_jump`,
`land`, `charge_start`, `charge_ready`, `charge_release`, `projectile_spawn`,
`projectile_hit`, `projectile_expire`, `explosion`, `countdown`, `fight_start`.

Rules that must hold, and are tested by `qa`:

- 100% start health, three stocks. Knockback rises as health falls.
- Zero health **or** crossing any blast boundary costs exactly one stock.
- Respawn at full health with clearly signalled invulnerability while stocks remain.
- Match ends with one fighter left; simultaneous final-stock KOs are an explicit draw.
- Double jumps are limited; a late-jump grace window consumes the first jump and can never
  grant an extra aerial jump.
- One-way platforms are drop-through and landable from below only.
- Each pickup and each attack hit resolves once per eligible target.
- Charge release and held fire work; projectiles expire on their own lifetime.
- Identical seed + identical inputs produce identical state hashes, every time.

## Client interfaces (owners implement, `shell` wires)

`shell` provides a shared context object `ctx` to every view factory:
`{ THREE, scene, camera, quality, assets, palette, settings, rng /* presentation-only */ }`.

```js
// stages
buildStage(stageData, ctx) -> { group, update(dt, time), dispose() }
// Walkable meshes must line up exactly with stageData.platforms rects: every visible lip is
// a real collision edge.

// fighters
buildFighter(fighterId, ctx) -> { group, setTint(hex), setPose(pose, t, opts), update(dt), dispose() }
poseFor(fighterState) -> { pose, t, extras }   // maps sim action state to a pose
// One silhouette per fighter readable at the farthest playable zoom, by shape and motion.

// fx
createFx(ctx) -> { handle(event, view), update(dt), clear(), dispose() }
// Also owns blob contact shadows, launch trails, hit sparks, KO cues, off-screen KO edge markers.

// camera (fx owns the module, shell calls it)
createCamera(stageData, settings) -> { update(focusPoints, dt), impulse(dx, dy, mag),
                                        viewRect(), setReducedMotion(b), reset() }
// ONE rect convention everywhere: `viewRect` is CENTRE plus size —
//   { x: centreX, y: centreY, w, h, minX, maxX, minY, maxY }
// Never min-corner plus size. `shell` publishes `ctx.cameraInfo.viewRect` in exactly this
// shape (and may also publish `hudRect: { left, right, top, bottom }`, which is unambiguous
// and preferred by `hud`), plus `cameraInfo.shake` for the render-only offset. `viewRect`
// never contains shake; `hud` projects world-anchored elements through the steady rect so
// tags, markers, indicators, the practice overlay and the minimap view rectangle all land
// on the fighters during an impulse.

// hud — the first three are the minimum; the rest are required for the prompt's
// minimap, practice overlay, online state and results, so shell must call them.
createHud(root, ctx) -> { update(viewModel, cameraInfo), announce(text), dispose(),
                           handle(event, viewModel),        // every drained sim event
                           setStage(stageData),             // minimap + blast bounds
                           setData(FIGHTERS, ITEMS),        // fighter names, item glyphs
                           setPractice(bool), pushInput(inputFrame),
                           setConnection({ state, room, players }),
                           setSpectator(bool), showResults(data), hideResults(),
                           clear() }

// ui
createUi(root, ctx, api) -> { show(screen, data), hide(), on(event, fn) }
// screens: lobby, fighter-select (with live 3D rig preview + signature motion), stage-select,
// settings (graphics, audio, accessibility, input remap showing active bindings), pause, results

// input
createInput(settings) -> { poll() -> InputFrame, bindings(), remap(action, binding),
                           reset(), onChange(fn), isPadConnected() }

// audio
createAudio(settings) -> { unlock(), play(name, opts), setMuted(b), setVolumes({ music, sfx }),
                           startMusic(trackId), stopMusic() }

// net
createNetClient(url, opts) -> { connect(), createRoom(), joinRoom(code), setReady(), ... }
```

View model `shell` hands to views each render frame (built from sim state + interpolation):

```js
view = { tick, alpha, phase, slots:[{ slot, fighterId, playerColor, tag, x, y, vx, vy, facing,
          onGround, action, actionTick, actionTotal, charge01, health, stocks, invuln,
          heldItem, itemAmmo, eliminated, isLocal }],
         projectiles:[...], items:[...], camera:{ x, y, zoom, viewRect } }
```

## Working rules

- Build for acceptance step 1 first (offline match: Battle Plains, four fighters, three bots,
  keyboard + pad, one of each item, a repeatable heavy-hit and KO scenario), then your area's
  later steps. Post `[ready]` the moment your slice is usable by others, then keep going and
  post `[done]` when the slice is complete.
- Start every completion post with `[done]` after the mention: `@coordinator [done] ...`.
- Tag only the peer who acts next. `@coordinator` is for `[ready]`, `[done]`, blockers and
  decisions.
- Reference earlier posts by `#seq`. Never paste another worker's report into a new post.
- No full builds or whole-suite runs mid-flight. Run only checks scoped to your own files.
- Report measured results with the command that produced them. Label anything you did not
  measure as inferred.
