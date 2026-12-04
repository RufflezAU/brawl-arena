// Page-side performance harness for the QA runs.
//
// Loaded inside the game page (production build) and driven from a browser cell:
//
//   const perf = await import('/tools/perf/perf.mjs');   // dev server
//   // or inject this file's source as a blob module on the production preview
//   const run = await perf.stress({ stageId: 'neon', seed: 7, warmupSeconds: 5, seconds: 20 });
//
// It never changes what is rendered: it starts matches through the shell's own `startMatch`, wraps
// the shell's own render / tick / frame entry points to time them, and samples `requestAnimationFrame`
// timestamps. GPU time uses `EXT_disjoint_timer_query_webgl2` when the driver exposes it.

const app = () => {
  const a = globalThis.__brawl;
  if (!a) throw new Error('window.__brawl is not present — the shell has not booted');
  return a;
};

const FIGHTER_IDS = ['blaze', 'bruno', 'zip', 'mystic'];

export function eightSlots() {
  return Array.from({ length: 8 }, (_, i) => ({
    fighterId: FIGHTER_IDS[i % FIGHTER_IDS.length],
    kind: i === 0 ? 'human' : 'bot',
    level: 3,
  }));
}

/** Start an offline match through the shell and wait for the fight phase. */
export async function start({ stageId = 'neon', seed = 7, stocks = 3, slots } = {}) {
  const a = app();
  a.startMatch({ stageId, seed, rules: { stocks }, slots: slots ?? eightSlots() });
  const deadline = performance.now() + 30000;
  while (performance.now() < deadline) {
    const m = a.match;
    if (m && m.state && m.state.phase === 'fight') return describe();
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('the match never reached the fight phase');
}

export function describe() {
  const a = app();
  const st = a.match.state;
  const cam = a.ctx.cameraInfo;
  return {
    stageId: st.stageId,
    tick: st.tick,
    phase: st.phase,
    slots: st.slots.length,
    living: st.slots.filter((s) => !s.eliminated && s.respawnTicks === 0).length,
    projectiles: st.projectiles.length,
    items: st.items.length,
    zoom: cam.zoom,
    viewW: cam.viewRect.w,
    tier: a.perf().tier,
    buffer: a.perf().buffer,
  };
}

/** Apply a settings patch through the shell's own settings store and wait a frame. */
export async function setSettings(patch) {
  const a = app();
  a.settings.set(patch);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { tier: a.perf().tier, buffer: a.perf().buffer };
}

function percentile(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}

function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    n: sorted.length,
    mean: sorted.length ? sum / sorted.length : null,
    p50: percentile(sorted, 50),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
    max: sorted.length ? sorted[sorted.length - 1] : null,
    min: sorted.length ? sorted[0] : null,
  };
}

/**
 * Wrap the shell's own entry points so their CPU cost can be read, and reset the renderer's
 * per-frame counters so `renderer.info` accumulates across every pass of a frame.
 */
function instrument() {
  const a = app();
  const info = a.render.renderer.info;
  const render = a.render;
  const origRender = render.render.bind(render);
  const match = a.match;
  const origTick = match.tick.bind(match);
  const origFrame = match.frame.bind(match);
  const gl = a.render.renderer.getContext();

  const cpu = { render: [], tick: [], frame: [] };
  const callsPerFrame = [];
  let triangles = 0;
  let frames = 0;

  info.autoReset = false;
  render.render = (...args) => {
    info.reset();
    const t = performance.now();
    const out = origRender(...args);
    cpu.render.push(performance.now() - t);
    callsPerFrame.push(info.render.calls);
    triangles = info.render.triangles;
    frames++;
    return out;
  };
  match.tick = (...args) => {
    const t = performance.now();
    const out = origTick(...args);
    cpu.tick.push(performance.now() - t);
    return out;
  };
  match.frame = (...args) => {
    const t = performance.now();
    const out = origFrame(...args);
    cpu.frame.push(performance.now() - t);
    return out;
  };

  // GPU time through disjoint timer queries, when the driver allows it.
  const ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const gpu = { supported: !!ext, samples: [], pending: [] };
  if (ext) {
    render.render = ((inner) => (...args) => {
      const q = gl.createQuery();
      gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
      const out = inner(...args);
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      gpu.pending.push(q);
      return out;
    })(render.render);
    const poll = () => {
      for (let i = gpu.pending.length - 1; i >= 0; i--) {
        const q = gpu.pending[i];
        const available = gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE);
        const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
        if (!available) continue;
        if (!disjoint) gpu.samples.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(q);
        gpu.pending.splice(i, 1);
      }
    };
    gpu.poll = poll;
  }

  return {
    cpu,
    gpu,
    callsPerFrame,
    read() {
      return { triangles, frames };
    },
    restore() {
      render.render = origRender;
      match.tick = origTick;
      match.frame = origFrame;
      info.autoReset = true;
    },
  };
}

/**
 * Sample frame intervals for `seconds` after `warmupSeconds`, with the shell's own entry points
 * timed. Returns frame-interval percentiles, dropped frames, per-subsystem CPU, GPU time where
 * available, draw calls and triangles across all passes, and memory.
 */
export async function measure({ seconds = 20, warmupSeconds = 5 } = {}) {
  const a = app();
  const hooks = instrument();
  const intervals = [];
  let last = null;
  let running = true;

  const sample = (ts) => {
    if (!running) return;
    if (last !== null) intervals.push(ts - last);
    last = ts;
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);

  await new Promise((r) => setTimeout(r, warmupSeconds * 1000));
  intervals.length = 0;
  hooks.cpu.render.length = 0;
  hooks.cpu.tick.length = 0;
  hooks.cpu.frame.length = 0;
  hooks.gpu.samples.length = 0;
  const before = hooks.read();
  const heapBefore = performance.memory ? performance.memory.usedJSHeapSize : null;
  hooks.callsPerFrame.length = 0;

  // Sample what the scene is doing during the window: the run is only a fair stress test if items,
  // projectiles and effects are actually in play while it is measured.
  const activity = { items: [], projectiles: [], living: [], zoom: [] };
  const sampler = setInterval(() => {
    const d = describe();
    activity.items.push(d.items);
    activity.projectiles.push(d.projectiles);
    activity.living.push(d.living);
    activity.zoom.push(d.zoom);
  }, 250);

  await new Promise((r) => setTimeout(r, seconds * 1000));
  running = false;
  clearInterval(sampler);
  if (hooks.gpu.poll) hooks.gpu.poll();

  const after = hooks.read();
  const frames = Math.max(1, after.frames - before.frames);
  const scene = describe();
  const result = {
    scene,
    seconds,
    frames,
    fps: frames / seconds,
    frameInterval: stats(intervals),
    droppedFrames: intervals.filter((v) => v > 25).length,
    longFrames: intervals.filter((v) => v > 33.4).length,
    overBudgetFrames: intervals.filter((v) => v > 16.7).length,
    activity: {
      items: { max: Math.max(0, ...activity.items), mean: activity.items.reduce((a, b) => a + b, 0) / Math.max(1, activity.items.length) },
      projectiles: { max: Math.max(0, ...activity.projectiles), mean: activity.projectiles.reduce((a, b) => a + b, 0) / Math.max(1, activity.projectiles.length) },
      living: { min: Math.min(...activity.living), max: Math.max(...activity.living) },
      zoom: { min: Math.min(...activity.zoom), max: Math.max(...activity.zoom) },
      samples: activity.items.length,
    },
    cpu: {
      render: stats(hooks.cpu.render),
      tick: stats(hooks.cpu.tick),
      frame: stats(hooks.cpu.frame),
    },
    gpu: {
      supported: hooks.gpu.supported,
      ms: hooks.gpu.samples.length ? stats(hooks.gpu.samples) : null,
    },
    drawCalls: {
      ...stats(hooks.callsPerFrame),
      triangles: after.triangles,
      note: 'renderer.info accumulated across every pass of a frame (autoReset off, reset per frame)',
    },
    memory: {
      jsHeapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
      jsHeapDeltaMB: performance.memory ? (performance.memory.usedJSHeapSize - heapBefore) / 1048576 : null,
      geometries: a.render.renderer.info.memory.geometries,
      textures: a.render.renderer.info.memory.textures,
      programs: a.render.renderer.info.programs ? a.render.renderer.info.programs.length : null,
    },
    settings: a.settings.get ? a.settings.get().graphics : null,
    tier: a.perf().tier,
    buffer: a.perf().buffer,
  };
  hooks.restore();
  return result;
}

/** Start the eight-player XL stress scene, warm up, and measure it. */
export async function stress(opts = {}) {
  const { stageId = 'neon', seed = 7, warmupSeconds = 5, seconds = 20 } = opts;
  await start({ stageId, seed });
  return measure({ warmupSeconds, seconds });
}

/** Rematch and stage-change lifecycle: build and tear down matches and report memory growth. */
export async function lifecycle({ cycles = 10, stageIds = ['plains', 'neon', 'citadel', 'forge'] } = {}) {
  const a = app();
  const snapshot = () => ({
    geometries: a.render.renderer.info.memory.geometries,
    textures: a.render.renderer.info.memory.textures,
    programs: a.render.renderer.info.programs ? a.render.renderer.info.programs.length : null,
    jsHeapMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
    sceneChildren: a.ctx.scene.children.length,
  });
  const before = snapshot();
  const rows = [];
  for (let i = 0; i < cycles; i++) {
    const stageId = stageIds[i % stageIds.length];
    await start({ stageId, seed: 100 + i });
    await new Promise((r) => setTimeout(r, 700));
    rows.push({ cycle: i, stageId, ...snapshot() });
    a.quit({ to: 'lobby' });
    await new Promise((r) => setTimeout(r, 300));
  }
  return { before, after: snapshot(), rows };
}
