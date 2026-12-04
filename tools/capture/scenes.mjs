// Page-side scenario helpers for the QA captures.
//
// These run inside the game page (they read `window.__brawl`, the shell's debug handle) and are
// loaded from the dev server using the browser's developer console:
//
//   const scenes = await import('/tools/capture/scenes.mjs');
//   await scenes.startXlScramble({ stageId: 'neon', seed: 7 });
//
// They only *start* matches through the shell's own `startMatch`; they never write simulation
// state, never touch the camera and never fake a screen. Every capture in
// `tools/capture/README.md` is taken after one of these calls.

const app = () => {
  const a = globalThis.__brawl;
  if (!a) throw new Error('window.__brawl is not present — the shell has not booted');
  return a;
};

const FIGHTER_IDS = ['blaze', 'bruno', 'zip', 'mystic'];

/** Wait until the offline match reaches the fight phase. */
export async function waitForFight(timeoutMs = 30000) {
  const deadline = performance.now() + timeoutMs;
  while (performance.now() < deadline) {
    const m = app().match;
    if (m && m.state && m.state.phase === 'fight') return m.state.tick;
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the match never reached the fight phase');
}

/** Eight slots: one local human plus seven bots, cycling the roster. */
export function eightSlots() {
  return Array.from({ length: 8 }, (_, i) => ({
    fighterId: FIGHTER_IDS[i % FIGHTER_IDS.length],
    kind: i === 0 ? 'human' : 'bot',
    level: 3,
  }));
}

/** Start an offline match through the shell. */
export async function startMatch({ stageId = 'plains', seed = 20261204, stocks = 3, slots } = {}) {
  app().startMatch({ stageId, seed, rules: { stocks }, slots: slots ?? eightSlots() });
  await waitForFight();
  return describe();
}

/** The eight-player XL scramble used for the minimum-zoom capture and the performance runs. */
export async function startXlScramble(opts = {}) {
  return startMatch({ stageId: 'neon', seed: 7, stocks: 3, slots: eightSlots(), ...opts });
}

/** Everything the captures and the perf runs need to know about the live match. */
export function describe() {
  const a = app();
  const m = a.match;
  const st = m.state;
  const cam = a.ctx.cameraInfo;
  const stage = a.mods.data.STAGES[st.stageId];
  return {
    stageId: st.stageId,
    size: stage.size,
    minZoom: stage.view.minZoom,
    phase: st.phase,
    tick: st.tick,
    slots: st.slots.length,
    living: st.slots.filter((s) => !s.eliminated && s.respawnTicks === 0).length,
    projectiles: st.projectiles.length,
    items: st.items.length,
    camera: { x: cam.x, y: cam.y, zoom: cam.zoom, viewRect: cam.viewRect },
    drawCalls: a.perf().drawCalls,
    tier: a.perf().tier,
  };
}

/**
 * The camera's minimum readable scale in pixels per world unit: the 960-wide design frame divided
 * by the stage's `view.minZoom`, which is how `src/client/render/camera` derives it. The widest
 * view a match can ask for is therefore `960 / minZoom` world units wide, independent of the
 * viewport, so the floor is only reached when the living fighters span that much of the arena.
 */
export function minZoomPx() {
  const a = app();
  const stage = a.mods.data.STAGES[a.match.state.stageId];
  const vw = a.perf().buffer.cssW;
  return vw / (960 / stage.view.minZoom);
}

/**
 * Wait until the camera has zoomed out to the stage's minimum readable scale and the scene is
 * busy (items or projectiles in play). Returns the description at that moment, or the widest
 * framing seen before the deadline — `atMinZoom` says which.
 */
export async function waitForMinZoom({ timeoutMs = 30000, needBusy = true } = {}) {
  const deadline = performance.now() + timeoutMs;
  const floor = minZoomPx();
  let last = describe();
  let widest = last;
  while (performance.now() < deadline) {
    last = describe();
    if (last.camera.zoom < widest.camera.zoom) widest = last;
    const atMin = last.camera.zoom <= floor * 1.02;
    const busy = !needBusy || last.items > 0 || last.projectiles > 0;
    if (atMin && busy) return { ...last, atMinZoom: true, floor };
    await new Promise((r) => setTimeout(r, 100));
  }
  return { ...widest, atMinZoom: widest.camera.zoom <= floor * 1.02, floor };
}

/** Turn the practice overlay on or off through the shell's own switch. */
export function setPracticeOverlay(on) {
  app().setPracticeOverlay(!!on);
}
