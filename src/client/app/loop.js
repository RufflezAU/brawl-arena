// Fixed 60 Hz simulation with bounded catch-up and render interpolation.
//
// The simulation never sees a frame time: `step()` runs in whole ticks, at most `maxCatchUp`
// per frame, and any backlog beyond that is dropped instead of spiralling. `frame(dt, alpha)`
// runs once per animation frame with `alpha` = how far the renderer is between the last two
// simulation states.

export function createLoop({ tickHz = 60, step, frame, maxCatchUp = 5, maxFrameDelta = 0.25 }) {
  const STEP = 1 / tickHz;
  let running = false;
  let paused = false;
  let raf = 0;
  let last = 0;
  let acc = 0;
  let simTime = 0;

  const stats = {
    frames: 0, ticks: 0, droppedTicks: 0, catchUps: 0,
    frameMs: [], // recent frame intervals, for percentile reporting
    maxFrameMs: 0,
  };
  const HISTORY = 240;

  function record(ms) {
    stats.frameMs.push(ms);
    if (stats.frameMs.length > HISTORY) stats.frameMs.shift();
    if (ms > stats.maxFrameMs) stats.maxFrameMs = ms;
  }

  function tickOnce(now) {
    raf = requestAnimationFrame(tickOnce);
    const rawDt = last ? (now - last) / 1000 : STEP;
    last = now;
    if (rawDt > 0) record(rawDt * 1000);
    stats.frames++;

    // A hidden tab or a long stall must not turn into a burst of ticks.
    const dt = Math.min(Math.max(rawDt, 0), maxFrameDelta);
    let ticks = 0;
    if (!paused) {
      acc += dt;
      while (acc >= STEP && ticks < maxCatchUp) {
        step();
        acc -= STEP;
        ticks++;
        simTime += STEP;
      }
      if (ticks === maxCatchUp && acc >= STEP) {
        stats.droppedTicks += Math.floor(acc / STEP);
        acc = 0; // bounded catch-up: drop the backlog rather than chase it
      }
      if (ticks > 1) stats.catchUps++;
      stats.ticks += ticks;
    }
    frame(dt, paused ? 1 : acc / STEP, ticks);
  }

  function start() {
    if (running) return;
    running = true;
    last = 0;
    acc = 0;
    raf = requestAnimationFrame(tickOnce);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  /** Pausing freezes the simulation clock but keeps rendering (menus, pause screen). */
  function setPaused(on) {
    paused = !!on;
    acc = 0;
  }

  function percentiles() {
    const s = stats.frameMs.slice().sort((a, b) => a - b);
    if (!s.length) return { p50: 0, p95: 0, p99: 0, max: 0, samples: 0 };
    const at = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
    return { p50: at(0.5), p95: at(0.95), p99: at(0.99), max: s[s.length - 1], samples: s.length };
  }

  return {
    STEP,
    start,
    stop,
    setPaused,
    get running() { return running; },
    get paused() { return paused; },
    get simTime() { return simTime; },
    stats,
    percentiles,
    resetStats() {
      stats.frames = 0; stats.ticks = 0; stats.droppedTicks = 0; stats.catchUps = 0;
      stats.frameMs.length = 0; stats.maxFrameMs = 0;
    },
  };
}
