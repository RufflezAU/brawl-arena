// Scoped checks for the fx-owned pure modules (camera controller + flash governor),
// run against the real stage data from `data`.
// Run: node --test scratch/fx/camera.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCamera } from '../../src/client/render/camera/index.js';
import { createFlashGovernor } from '../../src/client/render/fx/flash.js';
import { STAGES, STAGE_IDS } from '../../src/sim/data/stages.js';

const XL = STAGES.neon;
const COMPACT = STAGES.plains;
const DT = 1 / 60;

function settle(cam, points, seconds = 4) {
  for (let i = 0; i < Math.round(seconds / DT); i++) cam.update(points, DT);
  return cam.viewRect();
}

test('every stage in the real data frames sanely', () => {
  for (const id of STAGE_IDS) {
    const stage = STAGES[id];
    const cam = createCamera(stage, {});
    cam.setViewport(1280, 720);
    const pts = stage.spawns.slice(0, 4).map((s) => ({ x: s.x, y: s.y, vx: 0, vy: 0 }));
    const r = settle(cam, pts, 4);
    const v = stage.view;
    assert.ok(Number.isFinite(r.x) && Number.isFinite(r.y) && r.w > 0 && r.h > 0, `${id} produced no frame`);
    assert.ok(Math.abs(r.w / r.h - 1280 / 720) < 1e-6, `${id} frame aspect does not match the canvas`);
    if (stage.size === 'xl') {
      // XL follows the fighters, but never leaves the arena's own view rect
      assert.ok(r.minX >= v.minX - 1e-6 && r.maxX <= v.maxX + 1e-6, `${id} left its bounds: ${r.minX}..${r.maxX}`);
      assert.ok(r.minY >= v.minY - 1e-6 && r.maxY <= v.maxY + 1e-6, `${id} left its bounds: ${r.minY}..${r.maxY}`);
    } else {
      // compact: the whole arena is always on screen
      assert.ok(r.minX <= v.minX + 1e-6 && r.maxX >= v.maxX - 1e-6, `${id} crops horizontally: ${r.minX}..${r.maxX}`);
      assert.ok(r.minY <= v.minY + 1e-6 && r.maxY >= v.maxY - 1e-6, `${id} crops vertically: ${r.minY}..${r.maxY}`);
    }
  }
});

test('compact stages stay comfortably framed and never pan', () => {
  const cam = createCamera(COMPACT, {});
  cam.setViewport(1920, 1080);
  const before = cam.viewRect();
  for (let i = 0; i < 120; i++) cam.update([{ x: 100 + i * 5, y: -200 }], DT);
  const after = cam.viewRect();
  assert.equal(after.x, before.x);
  assert.equal(after.y, before.y);
  assert.equal(after.zoom, before.zoom);
  assert.ok(after.minX <= COMPACT.view.minX + 1e-6 && after.maxX >= COMPACT.view.maxX - 1e-6);
  assert.ok(after.minY <= COMPACT.view.minY + 1e-6 && after.maxY >= COMPACT.view.maxY - 1e-6);
});

test('compact stages keep the whole arena on a very wide canvas', () => {
  const cam = createCamera(COMPACT, {});
  cam.setViewport(2560, 1080);
  cam.update([], DT);
  const r = cam.viewRect();
  const v = COMPACT.view;
  assert.ok(r.minY <= v.minY + 1e-6 && r.maxY >= v.maxY - 1e-6, `vertical crop: ${r.minY}..${r.maxY}`);
  assert.ok(r.w > v.maxX - v.minX, 'a wide canvas should show extra world, not crop the arena');
});

test('XL: eight living fighters all fit inside the padded frame', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(1600, 900);
  const pts = [];
  for (let i = 0; i < 8; i++) pts.push({ x: 300 + i * 190, y: -900 + (i % 3) * 160, vx: 0, vy: 0 });
  const r = settle(cam, pts, 5);
  for (const p of pts) {
    assert.ok(p.x > r.minX && p.x < r.maxX, `x ${p.x} outside ${r.minX}..${r.maxX}`);
    assert.ok(p.y > r.minY && p.y < r.maxY, `y ${p.y} outside ${r.minY}..${r.maxY}`);
  }
  assert.ok(r.w >= 7 * 190, `frame ${r.w} clips the spread`);
  const tight = createCamera(XL, {});
  tight.setViewport(1600, 900);
  const rt = settle(tight, [{ x: 900, y: -500 }, { x: 1100, y: -480 }], 5);
  assert.ok(rt.minX <= 900 - 200 + 1e-6 && rt.maxX >= 1100 + 200 - 1e-6, `pad missing: ${rt.minX}..${rt.maxX}`);
});

test('XL: minimum readable scale is never breached', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  const b = XL.blast;
  const far = [{ x: b.left + 10, y: b.bottom + 10 }, { x: b.right - 10, y: b.top - 10 }];
  const r = settle(cam, far, 6);
  assert.ok(r.w <= 960 / XL.view.minZoom + 1e-6, `visible width ${r.w} exceeds the minimum scale`);
  assert.ok(r.zoom >= XL.view.minZoom - 1e-6);
});

test('XL: the frame stays inside the stage view bounds', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  const r = settle(cam, [{ x: 1000, y: -500 }], 5);
  const v = XL.view;
  assert.ok(r.minX >= v.minX - 1e-6, `left ${r.minX}`);
  assert.ok(r.maxX <= v.maxX + 1e-6, `right ${r.maxX}`);
  assert.ok(r.minY >= v.minY - 1e-6, `bottom ${r.minY}`);
  assert.ok(r.maxY <= v.maxY + 1e-6, `top ${r.maxY}`);
});

test('fighters outside the blast zone are ignored by the framing', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  const calm = settle(cam, [{ x: 1000, y: -500 }], 4);
  const b = XL.blast;
  const r = settle(cam, [{ x: 1000, y: -500 }, { x: b.right + 500, y: -500 }], 4);
  assert.ok(Math.abs(r.x - calm.x) < 1e-6, 'a fighter past the blast zone moved the frame');
});

test('a launch gets room before the fighter arrives (velocity look-ahead)', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  const still = [{ x: 1000, y: -500, vx: 0, vy: 0 }];
  settle(cam, still, 5);
  const calm = cam.viewRect();
  const launched = [{ x: 1000, y: -500, vx: 1400, vy: 300 }];
  for (let i = 0; i < 20; i++) cam.update(launched, DT);
  const moved = cam.viewRect();
  assert.ok(moved.maxX > calm.maxX + 20, `frame did not open to the right: ${calm.maxX} -> ${moved.maxX}`);
});

test('impulses never move the framing and decay to zero', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  const pts = [{ x: 1000, y: -500 }];
  settle(cam, pts, 5);
  const steady = cam.viewRect();
  cam.impulse(1, 0, 12);
  let maxShake = 0;
  for (let i = 0; i < 90; i++) {
    cam.update(pts, DT);
    maxShake = Math.max(maxShake, Math.hypot(cam.shake.x, cam.shake.y));
    const r = cam.viewRect();
    assert.equal(r.x, steady.x);
    assert.equal(r.y, steady.y);
    assert.equal(r.w, steady.w);
  }
  assert.ok(maxShake > 0, 'impulse produced no shake');
  assert.ok(maxShake <= 12.5, `shake ${maxShake} exceeds the impulse`);
  assert.equal(cam.shake.x, 0);
  assert.equal(cam.shake.y, 0);
});

test('reduced motion and the shake toggle silence impulses', () => {
  const a = createCamera(XL, { accessibility: { reducedMotion: true } });
  a.impulse(1, 0, 14);
  a.update([{ x: 0, y: 0 }], DT);
  assert.equal(a.shake.x, 0);
  assert.equal(a.shake.y, 0);

  const b = createCamera(XL, { accessibility: { screenShake: false } });
  b.impulse(1, 0, 14);
  b.update([{ x: 0, y: 0 }], DT);
  assert.equal(b.shake.x, 0);

  const c = createCamera(XL, { accessibility: { screenShake: true } });
  c.setReducedMotion(true);
  c.impulse(1, 0, 14);
  c.update([{ x: 0, y: 0 }], DT);
  assert.equal(c.shake.x, 0);
});

test('a resize keeps the visible world width', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  settle(cam, [{ x: 1000, y: -500 }], 3);
  const w0 = cam.viewRect().w;
  cam.setViewport(1920, 1080);
  assert.ok(Math.abs(cam.viewRect().w - w0) < 1e-6);
});

test('reset snaps to the framing target', () => {
  const cam = createCamera(XL, {});
  cam.setViewport(960, 540);
  settle(cam, [{ x: 400, y: -400 }], 3);
  cam.reset();
  cam.update([{ x: 1600, y: -700 }], DT);
  const r = cam.viewRect();
  assert.ok(r.maxX > 1600, 'reset did not jump to the new target');
  assert.ok(Math.abs(r.x - cam.viewRect().x) < 1e-9);
});

test('flash governor: eight simultaneous KOs produce one pulse', () => {
  const g = createFlashGovernor();
  let started = 0;
  for (let i = 0; i < 8; i++) if (g.request(1)) started++;
  assert.equal(started, 1);
  let peak = 0;
  for (let i = 0; i < 120; i++) peak = Math.max(peak, g.update(DT));
  assert.ok(peak <= g.config.maxAlpha + 1e-9);
  assert.equal(g.stats().pulsesStarted, 1);
  assert.equal(g.alpha, 0, 'the overlay must return to nothing');
});

test('flash governor: a KO storm stays under two pulses per second', () => {
  const g = createFlashGovernor();
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const startFrames = [];
  let seen = 0;
  let peak = 0;
  let litFrames = 0;
  for (let f = 0; f < 60 * 20; f++) {
    if (rnd() < 0.25) g.request(1);
    if (rnd() < 0.05) { g.request(1); g.request(1); }
    const a = g.update(DT);
    peak = Math.max(peak, a);
    if (a > 0.002) litFrames++;
    const now = g.stats().pulsesStarted;
    while (seen < now) { startFrames.push(f); seen++; }
  }
  assert.ok(peak <= g.config.maxAlpha + 1e-9, `peak ${peak}`);
  for (let i = 0; i < startFrames.length; i++) {
    let inWindow = 0;
    for (let k = i; k < startFrames.length && startFrames[k] - startFrames[i] < 60; k++) inWindow++;
    assert.ok(inWindow <= 2, `${inWindow} pulses inside one second at frame ${startFrames[i]}`);
  }
  assert.ok(startFrames.length > 5, `the storm should still flash sometimes (${startFrames.length})`);
  assert.ok(litFrames / (60 * 20) < 0.6, `overlay lit ${(litFrames / (60 * 20) * 100).toFixed(0)}% of the storm`);
});

test('flash governor: no pulses at all while cooling down after a burst', () => {
  const g = createFlashGovernor();
  assert.equal(g.request(1), true);
  for (let i = 0; i < 10; i++) g.update(DT);
  assert.equal(g.request(1), false);
  assert.equal(g.request(1), false);
  assert.equal(g.stats().pulsesStarted, 1);
});
