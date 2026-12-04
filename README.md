# Brawl Arena Online

A 2.5D browser platform fighter built with Three.js and WebGL 2. Pick one of four fighters, battle
across seven arenas, and win by knocking your opponents out. Practice offline against three CPU
opponents or host a private online room for up to eight players.

**[Download the offline game](../../releases/latest/download/Brawl_Arena_Offline.html)** ·
[Gameplay screenshots](#gameplay-screenshots) · [Run from source](#run-from-source) ·
[Host a private room](#host-a-private-multiplayer-room)

![Blaze, Bruno, Zip, and Mystic trading hits above the grassy platforms of Battle Plains](tools/capture/out/03-battle-plains-normal-zoom.png)

## Play offline

1. [Download the standalone HTML](../../releases/latest/download/Brawl_Arena_Offline.html) and save it.
2. Double-click the file to open it in a browser with WebGL 2.
3. Pick **Quick Fight** to start on the last-used arena, or select **Play Practice** and then
   **Next: choose stage**. **Practice stage** opens the seven-arena picker directly from the lobby.

The download includes the game, graphics, and sound in one file. It runs without an internet
connection, account, or installation.

## Gameplay screenshots

| Neon City XL | Citadel XL |
| --- | --- |
| [![Fighters and glowing platforms over the pink skyline of Neon City XL](tools/capture/out/04-neon-xl-widest.png)](tools/capture/out/04-neon-xl-widest.png) | [![Fighters launch each other between stone platforms against a sunset at Citadel XL](tools/capture/out/05-citadel-xl-min-zoom.png)](tools/capture/out/05-citadel-xl-min-zoom.png) |
| **Fighter selection** | **Arena selection** |
| [![Four fighter cards with combat stats and a live 3D preview of Blaze](tools/capture/out/02-fighter-select.png)](tools/capture/out/02-fighter-select.png) | [![Stage picker showing Battle Plains, Sky Towers, Floating Isles, Citadel XL, Neon City XL, Crystal Caves XL, and Lava Forge XL](docs/images/arena-select.png)](docs/images/arena-select.png) |

### Fighters and arenas

**Blaze** balances speed and power, **Bruno** hits hard, **Zip** is the fastest, and **Mystic**
pressures opponents from range. Set CPU difficulty and stocks before a practice match. Five items
spawn during matches, and XL arenas use a tracking camera and minimap.

- **Compact arenas** — Battle Plains, Sky Towers, Floating Isles
- **XL arenas** — Citadel XL, Neon City XL, Crystal Caves XL, Lava Forge XL

## Controls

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

## Run from source

Install Node.js 20.19 or newer and use a WebGL 2 browser.

```sh
npm install
npm run dev
```

Open <http://127.0.0.1:5173/>. For a production preview, run `npm run build` and
`npm run preview`, then open <http://127.0.0.1:4173/>.

Run `npm run export` to build a shareable copy at `dist-offline/Brawl_Arena_Offline.html`.

## Host a private multiplayer room

Start the room server:

```
node server/index.js --port 8787
```

For a single origin that serves the built game and the rooms together:

```
npm run build
node server/index.js --port 8787 --static dist     # http://127.0.0.1:8787/
```

Open <http://127.0.0.1:8787/> in two browser windows to try a local multiplayer session.

1. Window 1: type a name, press **Create private room**, and copy the four-letter code or the link.
2. Window 2: paste the code into **ROOM CODE** and press **Join** (or open the link).
3. Both players press **Ready**.
4. The host presses **Start match**.

The host picks the stage with **Choose stage** in the room panel; both players can change fighter
with **Change fighter**. Rooms hold eight players; a ninth join is refused with
"Room … is full (8/8). Try again when someone leaves." A player who loses every stock spectates
until the match ends, and **Rematch (ask the room)** starts the next one.

The dev server proxies the room socket for you (`/room` → `localhost:8787`), so `npm run dev` plus
`node server/index.js` also works.

## How it works

A fixed 60 Hz simulation drives CPU practice, server-side match state, and client prediction.
Three.js renders the procedural stages, fighters, and effects. The Web Audio API synthesises sound
effects and music. The Node.js room server uses WebSockets for private multiplayer.

## Tests

```
node --test "tests/*.test.mjs"
```

The tests cover deterministic replay, movement and combat rules, items, match rules, tuning data,
and input. They run on Node.js's built-in test runner.

## Verification

See the [verification report](docs/VERIFICATION.md) for simulation, online play, performance, and
browser results, or the [capture notes](tools/capture/README.md) for screenshot details.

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
