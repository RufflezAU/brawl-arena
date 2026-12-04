# Brawl Arena Online

A 2.5D platform fighter on Three.js: four fighters, seven arenas, five items, three stocks, an
offline practice mode against three CPU opponents, and private online rooms for up to eight
players. Gameplay runs on one fixed 60 Hz simulation shared by local play, the bots, the room
server and client prediction.

## Requirements

- Node 20.19 or newer
- A browser with WebGL 2 (Chromium, Edge, Firefox or Safari with WebGL 2 enabled)

```
npm install
```

## Local practice

```
npm run dev
```

Open <http://127.0.0.1:5173/> and press **PLAY PRACTICE · 3 CPU OPPONENTS** (or **QUICK FIGHT** to
go straight in). Pick a fighter, set the CPU opponents, level and stocks, and press **Fight now**.
The first fight starts about two seconds after the countdown.

A production build works the same way:

```
npm run build
npm run preview        # http://127.0.0.1:4173/
```

### Share a single offline HTML file

```sh
npm run export
```

Send `dist-offline/Brawl_Arena_Offline.html`. Your friend can save it and double-click it to play
against CPU opponents in a browser with WebGL 2. The file includes the game code, graphics and audio.
Playing needs no internet connection or installation. Online rooms are available through the hosted game.

### Controls

| Action | Keyboard | Gamepad (Xbox layout) |
| --- | --- | --- |
| Move | `A` / `D` or `←` / `→` | left stick or D-pad |
| Jump (twice in the air) | `W`, `↑` or `Space` | `B` (D-pad up and stick up also jump) |
| Drop through a platform / fast fall | `S` or `↓` | D-pad down or stick down |
| Attack | `F` or `.` | `A` |
| Special (hold to charge, release to fire) | `G` or `/` | `X` or `Y` |
| Menu / mute / rematch | `Esc` / `M` / `Enter` | Start / — / View |

Up or Down plus Attack is a launcher or a sweep. Actions can be remapped in **Settings**, which
also shows the active bindings. Every platform — the main floor included — is one-way: you can
jump up through it and drop back down with Down.

## Two-client online play

Start the room server:

```
node server/index.js --port 8787
```

For a single origin that serves the built game and the rooms together:

```
npm run build
node server/index.js --port 8787 --static dist     # http://127.0.0.1:8787/
```

Then, in two browser windows on that address:

1. Window 1: type a name, press **Create private room**, and copy the four-letter code or the link.
2. Window 2: paste the code into **ROOM CODE** and press **Join** (or open the link).
3. Both players press **Ready**.
4. The host presses **Start match**.

The host picks the stage with **Choose stage** in the room panel; both players can change fighter
with **Change fighter**. Rooms hold eight players; a ninth join is refused with
"Room … is full (8/8). Try again when someone leaves." A player who loses every stock spectates
until the match ends, and **Rematch (ask the room)** starts the next one.

> Known issue: in the room panel, **Choose stage** currently opens the practice stage picker and
> its START FIGHT starts a local practice match instead of changing the room's stage. Until that is
> fixed, set the stage from the page console with `__brawl.net.setStage('neon')` (any stage id:
> `plains`, `towers`, `isles`, `citadel`, `neon`, `crystal`, `forge`) before pressing Ready.

The dev server proxies the room socket for you (`/room` → `localhost:8787`), so `npm run dev` plus
`node server/index.js` also works.

## Asset sources

Every mesh, material, animation, effect and sound is generated in code at run time — there are no
downloaded or authored binary assets in the repository. Geometry is built from primitives and the
stage data, materials are created in `src/client/render/materials.js`, effects are pooled quads,
and all audio is synthesised with the Web Audio API (cues are pre-rendered into buffers before the
first play gesture, music is sequenced live). The only third-party code is the pinned `three`
runtime and its bundled addons.

## Tests

```
node --test "tests/*.test.mjs"
```

75 checks covering deterministic replay, the movement and combat rules, items, match rules,
reference fidelity of the tuning data and the input surface. No test framework and no browser
driver are needed.

## Verification

`docs/VERIFICATION.md` records every command used, the measured results (simulation, online play,
captures, performance, engines and offline practice) and the remaining limitations.

## Layout

| Path | What it is |
| --- | --- |
| `src/sim/` | the shared 60 Hz simulation and its data (`data/`) |
| `src/client/` | the browser client: shell, render, UI, HUD, input, audio, net |
| `server/` | the authoritative room server |
| `tools/netlab/` | network harness: clean and impaired runs, room-full, reconnect, slow client |
| `tools/perf/`, `tools/capture/` | performance harness and capture helpers used for verification |
| `tests/` | the `node --test` suites |
| `docs/` | the contract and the verification record |
