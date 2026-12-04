# Performance harness

`perf.mjs` is a page-side harness: it starts the eight-player XL stress scene through the shell,
wraps the shell's own entry points to time them, samples `requestAnimationFrame` timestamps, reads
`renderer.info` across every pass of a frame, and reads GPU time from
`EXT_disjoint_timer_query_webgl2` when the driver exposes it. It never changes what is rendered.

## Running it

From the repository root, run `npm install` and `npm run build`. Copy `tools/perf/perf.mjs` to
`dist/perf.mjs`, run `npm run preview`, and open the URL printed by Vite. Once the lobby loads,
run these commands in the browser's developer console:

```js
const perf = await import('/perf.mjs');
await perf.setSettings({ graphics: { tier: 'high', bloom: true } });
await perf.start({ stageId: 'neon', seed: 7 });          // 8 slots: one local + seven bots
const run = await perf.measure({ warmupSeconds: 10, seconds: 20 });
const shadows = window.__brawl.measureShadows({ frames: 60, mapSize: 1024 });
const life = await perf.lifecycle({ cycles: 10 });      // rematch + stage changes
```

For a quick run on `npm run dev`, import `/tools/perf/perf.mjs` instead. Use the production
preview when comparing timings with the results below.

## Results in this folder

| File | What it holds |
| --- | --- |
| `results/baseline-high-1080p.json` | 1920×1080, tier `high`, 8-player Neon City XL, seed 7, 10 s warm-up, 20 s window |
| `results/baseline-high-1080p-warm12.json` | the same run with a 12 s warm-up (the 5 s warm-up run showed one 4.4 s frame) |
| `results/tier-medium-1600x900.json`, `results/tier-low-1280x720.json` | resolution comparison |
| `results/high-bloom-off.json`, `results/high-direct-no-post.json` | post-processing comparison |
| `results/high-shadows-setting-on.json` | the `graphics.shadows` setting on (shadow map enabled, no casters) |
| `results/shadows-cost.json` | the shell's own `measureShadows` in the same scene |
| `results/lifecycle-10-cycles.json` | ten rematches across four stages, renderer memory and heap before/after |
| `results/cold-start.json` | navigation start → boot ready → first fight tick |
| `results/netlab-*.json`, `results/netlab-*.md` | `tools/netlab` runs: clean 8-player, 80 ms and 150 ms message mode, 150 ms packet mode, room-full, reconnect, slow client |

## Machine the numbers were taken on

AMD Ryzen 9 9950X (16 cores / 32 threads), AMD Radeon RX 9070 XT (driver 32.0.32029.2010),
63.6 GB RAM, Windows 11 10.0.26200, Chromium 158.0.0.0 headless with the real GPU
(`ANGLE (AMD, AMD Radeon RX 9070 XT … Direct3D11 …)`), production build served by `vite preview`.

The full numbers, the settings used and the remaining limitations are in `docs/VERIFICATION.md`.
