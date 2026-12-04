# Captures

Browser captures taken for the acceptance steps, plus the page-side helpers that set the scenes up.

## Files

| File | What it is |
| --- | --- |
| `scenes.mjs` | page-side scenario helpers: start an offline match through the shell, describe the live scene, wait for the camera's minimum scale, toggle the practice overlay |
| `online.mjs` | page-side recorder for an online session: counts the client's deduplicated events, finds ticks with two attackers, keeps pickup/KO samples, reads the client's own metrics |
| `out/*.png` | the captures themselves |

## Captures

| Capture | Scene | Measured with it |
| --- | --- | --- |
| `out/01-lobby.png` | lobby over the live stage backdrop | boot ready, "Practice ready", online room panel |
| `out/02-fighter-select.png` | fighter select with the live rig preview and the signature motion | CPU opponent / level / stock pickers |
| `out/03-battle-plains-normal-zoom.png` | Battle Plains, four fighters, normal zoom | camera zoom 1, `viewRect.w` 960, 112 draw calls |
| `out/04-neon-xl-widest.png` | Neon City XL, eight fighters, widest framing reached in 25 s | zoom 1.146, 1745-unit view, 7 living, 185 draw calls |
| `out/05-citadel-xl-min-zoom.png` | Citadel XL, eight fighters, camera at its minimum readable scale | zoom 1.087 against a floor of 1.100, 8 living, 6 items, 186 draw calls |
| `out/06-online-results-a.png` | results screen after a two-session online match | places, stocks, KOs, damage, health, rematch |
| `out/07-room-full-refusal.png` | ninth client refused by a full room | `ROOM_FULL`, "Room T2EB is full (8/8)…" |
| `out/08-offline-practice.png` | practice with the network cut | 178 ticks in 3 s, 112 draw calls |

## How they were taken

The dev server reloads the page whenever another worker edits a source file, so the captures use
the **production build** (`npx vite build` → `npx vite preview --port 4174`) and inject the helpers
as a blob module:

```js
// eval browser cell, Chromium on the real GPU
const src = await Bun.file("D:/Projects/Brawl/tools/capture/scenes.mjs").text();
await tab.run(async ({ page }, src) => {
  await page.evaluate(async (source) => {
    const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
    globalThis.__scenes = await import(url);
    await globalThis.__scenes.startXlScramble({ stageId: 'citadel', seed: 31 });
  }, src);
}, { args: [src] });
```

From the dev server the same helpers load directly: `await import('/tools/capture/scenes.mjs')`.

`waitForMinZoom` reports whether the camera actually reached the floor: the floor is
`cssWidth / (960 / stage.view.minZoom)` pixels per world unit, so it is the same 1745-unit-wide view
at any viewport and is only reached when the living fighters span that much of the arena.

The scenarios never write simulation state and never move the camera; they only start matches
through the shell's own `startMatch`.
