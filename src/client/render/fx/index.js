// Presentation effects for Brawl Arena Online.
//
// Everything here is derived from simulation events and the read-only view model. This
// module never writes simulation state, never mutates the event or view objects it is
// handed, and never blocks: the only thing it does on an event is queue instances into
// preallocated pools, and `update(dt)` is pure presentation work.
//
// Pools (all created once, reused for the lifetime of the module):
//   addLayer    1024 instanced quads, additive  — sparks, streaks, rings, glints, ribbons
//   alphaLayer   512 instanced quads, alpha     — dust, smoke, debris
//   shadowLayer   16 instanced quads, alpha     — blob contact shadows
//   markers        8 sprites + 8 label canvases — off-screen KO edge markers
//   flash          1 quad, governed             — rate-limited full-screen flash
import * as THREE from 'three';
import { createParticleLayer, SHAPE } from './particles.js';
import { createFlashGovernor } from './flash.js';
import { createMarkers } from './markers.js';
import { createArcs } from './arcs.js';
import { createProps } from './props.js';
import { makeRng, colorOf, clamp, ITEM_COLORS, WHITE } from './util.js';
import { readAccessibility } from '../camera/index.js';

const TAU = Math.PI * 2;
const CY = 24;             // body centre above the feet (reference: f.y - 24 in y-down)
const MAX_SLOTS = 16;
const TRAIL_MAX = 14;      // ribbon points per fighter
const TRAIL_LIFE = 0.3;    // seconds a ribbon point stays
const TRAIL_SPEED = 380;   // world units / s before a fighter leaves a trail
const FX_Z = 80;           // shell's fx layer depth (see #23)

/**
 * @param {object} ctx shell context: { THREE?, scene, camera?, cameraInfo?, quality?, settings?, rng? }
 */
export function createFx(ctx = {}) {
  const THREE_ = ctx.THREE || THREE;
  const rng = makeRng(ctx.rng);
  const settings = ctx.settings || {};

  const parent = (ctx.layers && ctx.layers.fx) || ctx.scene || null;
  const group = new THREE_.Group();
  group.name = 'fx';
  group.position.z = parent && parent !== ctx.scene ? 0 : FX_Z;
  if (parent) parent.add(group);

  const density = () => clamp(
    (ctx.quality && (ctx.quality.fxDensity ?? ctx.quality.particles)) ?? 1, 0.25, 1,
  );

  const addLayer = createParticleLayer({ max: 1024, additive: true, renderOrder: 20, z: 6, name: 'fx-add' });
  const alphaLayer = createParticleLayer({ max: 512, additive: false, renderOrder: 19, z: 5, name: 'fx-alpha' });
  const shadowLayer = createParticleLayer({ max: 16, additive: false, renderOrder: 18, z: 4, name: 'fx-shadows' });
  const markers = createMarkers({ max: 8, z: 8 });
  const arcs = createArcs({ layer: addLayer });
  const props = createProps();
  group.add(shadowLayer.mesh, alphaLayer.mesh, addLayer.mesh, markers.group);

  const flashGov = createFlashGovernor();
  const flashGeo = new THREE_.PlaneGeometry(1, 1);
  const flashMat = new THREE_.MeshBasicMaterial({
    color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false,
  });
  const flashMesh = new THREE_.Mesh(flashGeo, flashMat);
  flashMesh.name = 'fx-flash';
  flashMesh.renderOrder = 50;
  flashMesh.visible = false;
  flashMesh.frustumCulled = false;
  group.add(flashMesh);

  // ---- state -------------------------------------------------------------------------
  let lastView = null;
  let stage = null;            // stageData (for platform tops under the blob shadows)
  let platforms = null;
  let clock = 0;
  let propsDrawn = 0;
  let hitstop = 0;             // presentation freeze, seconds
  const later = [];            // deferred cues: { t, kind, x, y, a, b, c, r, g, bl }
  const rect = { x: 480, y: 270, w: 960, h: 540 };
  const shake = { x: 0, y: 0 };
  const ZERO_SHAKE = { x: 0, y: 0 };
  const dir = { x: 1, y: 0 };
  const pt = { x: 0, y: 0 };
  const col = new Float32Array(3);
  const col2 = new Float32Array(3);

  const launchT = new Float32Array(MAX_SLOTS);
  const prevX = new Float32Array(MAX_SLOTS);
  const prevY = new Float32Array(MAX_SLOTS);
  const hasPrev = new Uint8Array(MAX_SLOTS);
  const lastKoTick = new Float64Array(MAX_SLOTS).fill(-1);
  const trail = [];
  for (let i = 0; i < MAX_SLOTS; i++) {
    trail.push({
      x: new Float32Array(TRAIL_MAX),
      y: new Float32Array(TRAIL_MAX),
      t: new Float32Array(TRAIL_MAX),
      n: 0,
      puff: 0,
    });
  }

  const impulseOut = { dx: 0, dy: 0, mag: 0, any: false };
  const pending = { dx: 0, dy: 0, mag: 0, any: false };

  // ---- helpers -----------------------------------------------------------------------
  function n(count) {
    return Math.max(1, Math.round(count * density()));
  }

  function findSlot(view, id) {
    if (!view || !view.slots || id === undefined || id === null) return null;
    const s = view.slots;
    for (let i = 0; i < s.length; i++) if (s[i] && s[i].slot === id) return s[i];
    return null;
  }

  function findProjectile(view, id) {
    if (!view || !view.projectiles || id === undefined || id === null) return null;
    const ps = view.projectiles;
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i];
      if (p && (p.id === id || p.projectileId === id)) return p;
    }
    return null;
  }

  function slotColor(s, out) {
    return colorOf(s ? s.playerColor : WHITE, out, WHITE);
  }

  function readRect(view) {
    // shell's `cameraInfo.viewRect` is `{x, y, w, h}` with x/y at the MIN corner and
    // `cameraInfo.x/y` at the centre, and it is expanded to the canvas aspect — so it is
    // the authoritative visible rectangle. Fall back to the view model's camera block.
    const ci = ctx.cameraInfo;
    const src = (ci && ci.viewRect) || (view && view.camera && view.camera.viewRect) || null;
    if (!src) {
      rect.x = 480; rect.y = 270; rect.w = 960; rect.h = 540;
      return rect;
    }
    const centre = ci || (view && view.camera) || null;
    if (src.w !== undefined && src.h !== undefined) {
      rect.w = src.w;
      rect.h = src.h;
    } else if (src.width !== undefined) {
      rect.w = src.width;
      rect.h = src.height;
    } else {
      rect.w = src.maxX - src.minX;
      rect.h = src.maxY - src.minY;
    }
    if (centre && Number.isFinite(centre.x) && Number.isFinite(centre.y)) {
      rect.x = centre.x;
      rect.y = centre.y;
    } else if (src.minX !== undefined) {
      rect.x = (src.minX + src.maxX) / 2;
      rect.y = (src.minY + src.maxY) / 2;
    } else {
      rect.x = src.x + rect.w / 2;
      rect.y = src.y + rect.h / 2;
    }
    return rect;
  }

  function readShake(view) {
    const s = (view && view.camera && view.camera.shake)
      || (ctx.cameraInfo && ctx.cameraInfo.shake)
      || ZERO_SHAKE;
    shake.x = s.x || 0;
    shake.y = s.y || 0;
    return shake;
  }

  function clampToView(x, y, marginPx, out) {
    const m = marginPx * (rect.w / 960);
    out.x = clamp(x, rect.x - rect.w / 2 + m, rect.x + rect.w / 2 - m);
    out.y = clamp(y, rect.y - rect.h / 2 + m, rect.y + rect.h / 2 - m);
    return out;
  }

  function addImpulse(dx, dy, mag) {
    if (typeof ctx.onImpulse === 'function') ctx.onImpulse(dx, dy, mag);
    if (!pending.any || mag > pending.mag) {
      pending.dx = dx; pending.dy = dy; pending.mag = mag; pending.any = true;
    } else {
      // Blend concurrent impulses so a flurry does not fight itself.
      pending.dx += dx * mag * 0.25;
      pending.dy += dy * mag * 0.25;
    }
  }

  /** Launch direction: explicit fields, then the target's own velocity, then the angle. */
  function hitDir(ev, view) {
    if (Number.isFinite(ev.dirX) || Number.isFinite(ev.dirY)) {
      const dx = ev.dirX || 0;
      const dy = ev.dirY || 0;
      const l = Math.hypot(dx, dy);
      if (l > 1e-4) { dir.x = dx / l; dir.y = dy / l; return dir; }
    }
    const tgt = findSlot(view, ev.target);
    if (tgt) {
      const l = Math.hypot(tgt.vx || 0, tgt.vy || 0);
      if (l > 1.5) { dir.x = tgt.vx / l; dir.y = tgt.vy / l; return dir; }
    }
    if (Number.isFinite(ev.angle)) {
      let a = ev.angle;
      if (Math.abs(a) > TAU + 1e-6) a = (a * Math.PI) / 180; // degrees
      dir.x = Math.cos(a); dir.y = Math.sin(a);
      return dir;
    }
    const atk = findSlot(view, ev.attacker);
    const f = atk && atk.facing < 0 ? -1 : 1;
    const l = Math.hypot(f, 0.45);
    dir.x = f / l; dir.y = 0.45 / l;
    return dir;
  }

  function defer(delay, kind, x, y, a, b, c, r, g, bl) {
    if (later.length >= 64) later.shift();
    later.push({ t: delay, kind, x, y, a, b, c, r, g, bl });
  }

  // ---- emitters ----------------------------------------------------------------------
  function burstSparks(layer, x, y, count, baseAng, spread, sMin, sMax, lMin, lMax, wMin, wMax, r, g, b, whiteMix, grav, drag, stretchK) {
    for (let i = 0; i < count; i++) {
      const a = spread >= TAU ? rng() * TAU : baseAng + (rng() * 2 - 1) * spread;
      const sp = sMin + rng() * (sMax - sMin);
      const life = lMin + rng() * (lMax - lMin);
      const size = wMin + rng() * (wMax - wMin);
      const white = rng() < whiteMix;
      // Start a few units out along the flight direction so the frozen hitstop frame
      // already reads as a burst pointed along the launch, not as a single dot.
      const off = Math.min(22, sp * 0.022) * rng();
      layer.emit(
        x + Math.cos(a) * off, y + Math.sin(a) * off, Math.cos(a) * sp, Math.sin(a) * sp, life,
        size, stretchK > 0 ? Math.max(3, size * 0.32) : size, a,
        white ? 1 : r, white ? 1 : g, white ? 1 : b, 1,
        stretchK > 0 ? SHAPE.STREAK : SHAPE.SOFT,
        grav, drag, -size * 0.5, 1, stretchK,
      );
    }
  }

  function ring(layer, x, y, r0, r1, life, r, g, b, a) {
    const d0 = r0 * 2;
    layer.emit(x, y, 0, 0, life, d0, d0, 0, r, g, b, a, SHAPE.RING, 0, 0, (2 * (r1 - r0)) / life, 1.4, 0);
  }

  function glint(layer, x, y, size, life, r, g, b, a, rot) {
    layer.emit(x, y, 0, 0, life, size, size, rot || 0, r, g, b, a, SHAPE.DIAMOND, 0, 0, -size * 0.6, 1.2, 0);
  }

  function dust(x, y, count, spreadX) {
    for (let i = 0; i < count; i++) {
      const s = 10 + rng() * 12;
      alphaLayer.emit(
        x + (rng() - 0.5) * spreadX, y + rng() * 4,
        (rng() - 0.5) * 130, 30 + rng() * 70, 0.22 + rng() * 0.2,
        s, s, 0, 0.78, 0.78, 0.84, 0.5, SHAPE.SOFT, 0, 2.4, 26, 1.6, 0,
      );
    }
  }

  function shards(x, y, count, r, g, b) {
    for (let i = 0; i < count; i++) {
      const a = rng() * TAU;
      const sp = 140 + rng() * 320;
      const s = 6 + rng() * 6;
      alphaLayer.emit(
        x, y, Math.cos(a) * sp, Math.abs(Math.sin(a)) * sp + 120, 0.45 + rng() * 0.3,
        s, s, rng() * TAU, r, g, b, 0.95, SHAPE.HARD, 900, 0.6, 0, 1, 0,
      );
    }
  }

  // ---- event cues --------------------------------------------------------------------
  function onHit(ev, view) {
    const tgt = findSlot(view, ev.target);
    const atk = findSlot(view, ev.attacker);
    const x = Number.isFinite(ev.x) ? ev.x : (tgt ? tgt.x : rect.x);
    const y = Number.isFinite(ev.y) ? ev.y : (tgt ? tgt.y + CY : rect.y);
    hitDir(ev, view);
    const kb = Number.isFinite(ev.kb) ? ev.kb : 0;
    const dmg = Number.isFinite(ev.damage) ? ev.damage : 0;
    const heavy = !!ev.heavy || kb >= 14 || dmg >= 14;
    const power = clamp(0.4 + kb / 24 + dmg / 70, 0.4, 1.6);
    slotColor(atk, col);
    const ang = Math.atan2(dir.y, dir.x);

    if (Number.isFinite(ev.hitstopTicks) && ev.hitstopTicks > 0) {
      hitstop = Math.max(hitstop, Math.min(0.25, ev.hitstopTicks / 60));
    } else if (heavy) {
      hitstop = Math.max(hitstop, 0.08);
    }

    if (!heavy) {
      // Light hit: one sharp transient, a couple of rings, nothing that hides the fight.
      glint(addLayer, x, y, 30 * power, 0.09, 1, 1, 1, 1, ang);
      burstSparks(addLayer, x, y, n(6 + Math.min(6, dmg)), ang, 1.2, 160, 420, 0.14, 0.28, 5, 10, 1, 1, 1, 1, 300, 1.4, 0);
      ring(addLayer, x, y, 8, 26 * power, 0.16, 1, 1, 1, 0.9);
      // Hit confirm in the attacker's colour.
      glint(addLayer, x, y, 20, 0.16, col[0], col[1], col[2], 0.9, ang + 0.785);
      ring(addLayer, x, y, 12, 40 * power, 0.22, col[0], col[1], col[2], 0.75);
      burstSparks(addLayer, x, y, n(3), ang, 0.3, 320, 620, 0.12, 0.2, 6, 9, col[0], col[1], col[2], 0, 0, 1.5, 0.04);
      addImpulse(dir.x, dir.y, 2 + 2.5 * power);
    } else {
      // Heavy hit: a deeper impact — bigger core, a directional cone along the launch
      // direction, a second slower ring and recoil dust behind the target.
      glint(addLayer, x, y, 54 * power, 0.13, 1, 1, 1, 1, ang);
      glint(addLayer, x, y, 40 * power, 0.2, col[0], col[1], col[2], 0.95, ang + 0.785);
      burstSparks(addLayer, x, y, n(20), 0, TAU, 240, 780, 0.28, 0.58, 7, 15, 1, 1, 1, 0.7, 480, 1.5, 0);
      burstSparks(addLayer, x, y, n(11), ang, 0.34, 520, 1150, 0.2, 0.34, 9, 15, col[0], col[1], col[2], 0.15, 0, 1.6, 0.05);
      ring(addLayer, x, y, 14, 72 * power, 0.28, 1, 1, 1, 1);
      ring(addLayer, x, y, 20, 124 * power, 0.42, col[0], col[1], col[2], 0.85);
      defer(0.07, 0, x, y, 10, 150 * power, 0.5, col[0], col[1], col[2]);
      dust(x - dir.x * 22, y - dir.y * 12, n(5), 26);
      addImpulse(dir.x, dir.y, 7 + 5 * power);
    }

    if (tgt && tgt.slot >= 0 && tgt.slot < MAX_SLOTS) {
      launchT[tgt.slot] = Math.max(launchT[tgt.slot], heavy ? 0.6 : 0.35);
    }
    // The swing arc stops at the contact point.
    arcs.onHit(ev, view);
  }

  function onProjectileSpawn(ev, view) {
    const owner = findSlot(view, ev.owner);
    slotColor(owner, col);
    // simcore's projectile_spawn carries the spawn point but no velocity; the live
    // projectile in the view model does.
    const p = findProjectile(view, ev.projectileId);
    const x = Number.isFinite(ev.x) ? ev.x : (owner ? owner.x + (owner.facing < 0 ? -22 : 22) : rect.x);
    const y = Number.isFinite(ev.y) ? ev.y : (owner ? owner.y + CY : rect.y);
    let dx = Number.isFinite(ev.vx) ? ev.vx : (p && Number.isFinite(p.vx) ? p.vx : (owner && owner.facing < 0 ? -1 : 1));
    let dy = Number.isFinite(ev.vy) ? ev.vy : (p && Number.isFinite(p.vy) ? p.vy : 0);
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const ang = Math.atan2(dy, dx);
    addLayer.emit(x, y, 0, 0, 0.12, 34, 34, 0, col[0], col[1], col[2], 0.9, SHAPE.SOFT, 0, 0, -14, 1.4, 0);
    burstSparks(addLayer, x, y, n(6), ang, 0.42, 300, 640, 0.1, 0.2, 7, 11, col[0], col[1], col[2], 0.3, 0, 2, 0.05);
    ring(addLayer, x, y, 6, 24, 0.16, col[0], col[1], col[2], 0.8);
  }

  function onProjectileHit(ev, view) {
    const owner = findSlot(view, ev.owner);
    slotColor(owner, col);
    const x = Number.isFinite(ev.x) ? ev.x : rect.x;
    const y = Number.isFinite(ev.y) ? ev.y : rect.y;
    glint(addLayer, x, y, 30, 0.1, 1, 1, 1, 1, 0.6);
    burstSparks(addLayer, x, y, n(7), 0, TAU, 160, 480, 0.16, 0.3, 5, 10, col[0], col[1], col[2], 0.5, 300, 1.5, 0);
    ring(addLayer, x, y, 8, 34, 0.2, col[0], col[1], col[2], 0.85);
  }

  function onExplosion(ev) {
    const x = Number.isFinite(ev.x) ? ev.x : rect.x;
    const y = Number.isFinite(ev.y) ? ev.y : rect.y;
    const r = Number.isFinite(ev.radius) ? clamp(ev.radius, 40, 260) : 95;
    colorOf(ITEM_COLORS.bomb, col);
    ring(addLayer, x, y, r * 0.2, r * 1.15, 0.36, 1, 1, 1, 1);
    ring(addLayer, x, y, r * 0.26, r * 1.8, 0.5, col[0], col[1], col[2], 0.9);
    burstSparks(addLayer, x, y, n(26), 0, TAU, 220, 900, 0.3, 0.65, 8, 18, col[0], col[1], col[2], 0.35, 420, 1.5, 0);
    glint(addLayer, x, y, r * 1.15, 0.16, 1, 1, 1, 1, 0);
    dust(x, y, n(8), 60);
    shards(x, y, n(6), 0.25, 0.2, 0.2);
    addImpulse(0, 0, 10);
    hitstop = Math.max(hitstop, 0.05);
  }

  function onPickup(ev, view) {
    const s = findSlot(view, ev.slot);
    const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
    const y = Number.isFinite(ev.y) ? ev.y : (s ? s.y + CY : rect.y);
    const kind = ev.item || ev.kind || '';
    colorOf(ITEM_COLORS[kind] || 0xfff2a8, col);
    ring(addLayer, x, y, 8, 46, 0.28, col[0], col[1], col[2], 0.95);
    glint(addLayer, x, y, 34, 0.18, 1, 1, 1, 0.9, 0.785);
    for (let i = 0; i < n(8); i++) {
      const s2 = 6 + rng() * 6;
      addLayer.emit(
        x + (rng() - 0.5) * 34, y + (rng() - 0.5) * 20,
        (rng() - 0.5) * 60, 130 + rng() * 170, 0.35 + rng() * 0.25,
        s2, s2, 0, col[0], col[1], col[2], 1, SHAPE.DIAMOND, 0, 1.2, -s2 * 0.5, 1.2, 0,
      );
    }
  }

  function onChargeReady(ev, view) {
    const s = findSlot(view, ev.slot);
    if (!s) return;
    slotColor(s, col);
    const x = s.x + (s.facing < 0 ? -22 : 22);
    const y = s.y + 26;
    ring(addLayer, x, y, 10, 52, 0.3, 1, 1, 1, 1);
    ring(addLayer, x, y, 6, 34, 0.22, col[0], col[1], col[2], 1);
    glint(addLayer, x, y, 42, 0.22, 1, 1, 1, 1, 0.785);
    defer(0.12, 0, x, y, 8, 46, 0.28, col[0], col[1], col[2]);
    for (let i = 0; i < n(6); i++) {
      const a = rng() * TAU;
      const d = 54;
      const s2 = 7 + rng() * 4;
      addLayer.emit(
        x + Math.cos(a) * d, y + Math.sin(a) * d,
        -Math.cos(a) * d * 4.2, -Math.sin(a) * d * 4.2, 0.22,
        s2, s2, a, 1, 1, 1, 0.95, SHAPE.DIAMOND, 0, 0, -s2 * 0.5, 1, 0,
      );
    }
    addImpulse(0, 0, 2);
  }

  function onChargeRelease(ev, view) {
    const s = findSlot(view, ev.slot);
    if (!s) return;
    slotColor(s, col);
    const f = s.facing < 0 ? -1 : 1;
    const x = s.x + f * 22;
    const y = s.y + 26;
    const ang = f > 0 ? 0 : Math.PI;
    const c = Number.isFinite(ev.charge01) ? clamp(ev.charge01, 0, 1) : 0.5;
    burstSparks(addLayer, x, y, n(6 + 8 * c), ang, 0.45, 380, 700 + 400 * c, 0.14, 0.2 + 0.1 * c, 8, 12 + 5 * c, col[0], col[1], col[2], 0.3, 0, 2, 0.05);
    ring(addLayer, x, y, 8, 34 + 30 * c, 0.2, col[0], col[1], col[2], 0.9);
  }

  function onRespawn(ev, view) {
    const s = findSlot(view, ev.slot);
    if (!s) return;
    slotColor(s, col);
    const x = Number.isFinite(ev.x) ? ev.x : s.x;
    const y = Number.isFinite(ev.y) ? ev.y + CY : s.y + CY;
    ring(addLayer, x, y, 12, 80, 0.4, col[0], col[1], col[2], 0.95);
    ring(addLayer, x, y, 6, 46, 0.28, 1, 1, 1, 0.9);
    for (let i = 0; i < n(10); i++) {
      addLayer.emit(
        x + (rng() - 0.5) * 44, y - 20 + rng() * 20,
        (rng() - 0.5) * 40, 380 + rng() * 520, 0.35 + rng() * 0.3,
        30, 8, Math.PI / 2, col[0], col[1], col[2], 0.9, SHAPE.STREAK, 0, 1.2, -10, 1.2, 0.05,
      );
    }
  }

  function onKoHealth(ev, view, s) {
    // simcore reports the KO at the feet; the cue belongs on the body.
    const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
    const y = (Number.isFinite(ev.y) ? ev.y : (s ? s.y : rect.y)) + CY;
    slotColor(s, col);
    // Centred, radial, with a vertical pillar: reads as "this fighter went down here".
    ring(addLayer, x, y, 18, 132, 0.45, 1, 1, 1, 1);
    ring(addLayer, x, y, 26, 196, 0.62, col[0], col[1], col[2], 0.9);
    burstSparks(addLayer, x, y, n(26), 0, TAU, 260, 900, 0.35, 0.7, 7, 16, col[0], col[1], col[2], 0.4, 420, 1.5, 0);
    glint(addLayer, x, y, 96, 0.16, 1, 1, 1, 1, 0);
    for (let i = 0; i < n(8); i++) {
      addLayer.emit(
        x + (rng() - 0.5) * 46, y - 10,
        (rng() - 0.5) * 70, 420 + rng() * 540, 0.35 + rng() * 0.3,
        28, 9, Math.PI / 2, col[0], col[1], col[2], 1, SHAPE.STREAK, 0, 1.2, -8, 1.2, 0.05,
      );
    }
    shards(x, y, n(8), col[0], col[1], col[2]);
    flashGov.request(1);
    addImpulse(0, 1, 9);
  }

  function onKoRingout(ev, view, s) {
    const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
    const y = Number.isFinite(ev.y) ? ev.y : (s ? s.y + CY : rect.y);
    slotColor(s, col);
    let dx = Number.isFinite(ev.dirX) ? ev.dirX : x - rect.x;
    let dy = Number.isFinite(ev.dirY) ? ev.dirY : y - rect.y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l; dy /= l;
    // Blast inward from the boundary the fighter crossed, clamped to the visible edge.
    clampToView(x, y, 16, pt);
    const ang = Math.atan2(-dy, -dx);
    burstSparks(addLayer, pt.x, pt.y, n(22), ang, 0.5, 420, 1150, 0.26, 0.5, 9, 20, col[0], col[1], col[2], 0.25, 0, 1.6, 0.05);
    burstSparks(addLayer, pt.x, pt.y, n(12), ang, 1.2, 200, 640, 0.3, 0.6, 6, 13, col[0], col[1], col[2], 0.35, 300, 1.4, 0);
    ring(addLayer, pt.x, pt.y, 16, 150, 0.5, col[0], col[1], col[2], 0.9);
    ring(addLayer, pt.x, pt.y, 10, 92, 0.34, 1, 1, 1, 0.9);
    defer(0.09, 0, pt.x, pt.y, 12, 120, 0.42, col[0], col[1], col[2]);
    // The marker names the exact point where the stock was lost.
    markers.spawn(x, y, hexOf(s), (s && s.tag) || (s ? `P${s.slot + 1}` : 'KO'), 'ringout');
    flashGov.request(0.8);
    addImpulse(dx, dy, 11);
    hitstop = Math.max(hitstop, 0.05);
  }

  function hexOf(s) {
    if (!s) return 0xffffff;
    const c = s.playerColor;
    if (typeof c === 'number' && Number.isFinite(c)) return c;
    if (typeof c === 'string' && c.charCodeAt(0) === 35) {
      const h = c.slice(1);
      const v = h.length === 3
        ? parseInt(h[0] + h[0] + h[1] + h[1] + h[2] + h[2], 16)
        : parseInt(h.slice(0, 6), 16);
      if (Number.isFinite(v)) return v;
    }
    return 0xffffff;
  }

  function onKo(ev, view) {
    const s = findSlot(view, ev.slot);
    if (s && s.slot >= 0 && s.slot < MAX_SLOTS) lastKoTick[s.slot] = ev.t;
    let cause = ev.cause;
    if (cause !== 'health' && cause !== 'ringout') {
      const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
      const y = Number.isFinite(ev.y) ? ev.y : (s ? s.y + CY : rect.y);
      const inside = Math.abs(x - rect.x) < rect.w / 2 && Math.abs(y - rect.y) < rect.h / 2;
      cause = inside ? 'health' : 'ringout';
    }
    if (cause === 'health') onKoHealth(ev, view, s);
    else onKoRingout(ev, view, s);
  }

  // ---- public: events ----------------------------------------------------------------
  function handle(ev, view) {
    if (!ev || typeof ev.type !== 'string') return;
    if (view) lastView = view;
    readRect(view);
    switch (ev.type) {
      case 'hit':
        onHit(ev, view);
        break;
      case 'projectile_spawn':
        onProjectileSpawn(ev, view);
        break;
      case 'projectile_hit':
        onProjectileHit(ev, view);
        break;
      case 'projectile_expire': {
        const x = Number.isFinite(ev.x) ? ev.x : rect.x;
        const y = Number.isFinite(ev.y) ? ev.y : rect.y;
        slotColor(findSlot(view, ev.owner), col);
        for (let i = 0; i < 3; i++) {
          const sz = 14 + rng() * 10;
          alphaLayer.emit(
            x + (rng() - 0.5) * 10, y + (rng() - 0.5) * 10,
            (rng() - 0.5) * 60, 30 + rng() * 50, 0.25 + rng() * 0.15,
            sz, sz, 0, col[0], col[1], col[2], 0.5, SHAPE.SOFT, 0, 2, 20, 1.5, 0,
          );
        }
        break;
      }
      case 'explosion':
        onExplosion(ev);
        break;
      case 'pickup':
        onPickup(ev, view);
        break;
      case 'item_use': {
        const s = findSlot(view, ev.slot);
        if (s) dust(s.x, s.y + CY, n(3), 18);
        break;
      }
      case 'item_break': {
        const s = findSlot(view, ev.slot);
        const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
        const y = Number.isFinite(ev.y) ? ev.y : (s ? s.y + CY : rect.y);
        colorOf(ITEM_COLORS[ev.kind || ev.item] || 0xd8d8e8, col);
        shards(x, y, n(8), col[0], col[1], col[2]);
        ring(addLayer, x, y, 6, 34, 0.2, col[0], col[1], col[2], 0.8);
        break;
      }
      case 'spawn_item': {
        const x = Number.isFinite(ev.x) ? ev.x : rect.x;
        const y = Number.isFinite(ev.y) ? ev.y : rect.y;
        colorOf(ITEM_COLORS[ev.item || ev.kind] || 0xfff2a8, col);
        glint(addLayer, x, y, 30, 0.22, col[0], col[1], col[2], 0.9, 0.785);
        ring(addLayer, x, y, 4, 22, 0.2, col[0], col[1], col[2], 0.7);
        break;
      }
      case 'charge_start': {
        const s = findSlot(view, ev.slot);
        if (s) {
          slotColor(s, col);
          // Gathering cue: a ring that closes in on the casting hand.
          addLayer.emit(
            s.x + (s.facing < 0 ? -22 : 22), s.y + 26, 0, 0, 0.26,
            88, 88, 0, col[0], col[1], col[2], 0.7, SHAPE.RING, 0, 0, -260, 1, 0,
          );
        }
        break;
      }
      case 'charge_ready':
        onChargeReady(ev, view);
        break;
      case 'charge_release':
        onChargeRelease(ev, view);
        break;
      case 'jump': {
        const s = findSlot(view, ev.slot);
        if (s) dust(s.x, s.y + 2, n(4), 16);
        break;
      }
      case 'double_jump': {
        const s = findSlot(view, ev.slot);
        if (s) {
          ring(addLayer, s.x, s.y + 2, 6, 28, 0.2, 1, 1, 1, 0.85);
          dust(s.x, s.y + 2, n(3), 12);
        }
        break;
      }
      case 'land': {
        const s = findSlot(view, ev.slot);
        const x = Number.isFinite(ev.x) ? ev.x : (s ? s.x : rect.x);
        const y = Number.isFinite(ev.y) ? ev.y + 2 : (s ? s.y + 2 : rect.y);
        const hard = !!ev.hard;
        dust(x, y, n(hard ? 9 : 6), hard ? 40 : 24);
        if (hard) ring(addLayer, x, y, 8, 44, 0.22, 0.85, 0.85, 0.9, 0.5);
        break;
      }
      case 'respawn':
        onRespawn(ev, view);
        break;
      case 'ko':
        onKo(ev, view);
        break;
      case 'stock_lost': {
        // Only if the KO cue did not already fire for this tick.
        const s = findSlot(view, ev.slot);
        if (s && s.slot >= 0 && s.slot < MAX_SLOTS && lastKoTick[s.slot] === ev.t) break;
        onKo({ ...ev, cause: ev.cause || 'ringout' }, view);
        break;
      }
      case 'eliminated': {
        const s = findSlot(view, ev.slot);
        if (s) {
          slotColor(s, col);
          const x = Number.isFinite(ev.x) ? ev.x : s.x;
          const y = Number.isFinite(ev.y) ? ev.y : s.y + CY;
          ring(addLayer, x, y, 30, 220, 0.7, col[0], col[1], col[2], 0.8);
          burstSparks(addLayer, x, y, n(14), 0, TAU, 300, 950, 0.4, 0.8, 7, 15, col[0], col[1], col[2], 0.3, 380, 1.4, 0);
        }
        break;
      }
      case 'match_end': {
        const s = findSlot(view, ev.winner);
        if (s) {
          slotColor(s, col);
          for (let k = 0; k < 3; k++) {
            defer(k * 0.16, 0, s.x, s.y + CY, 14, 120 + k * 50, 0.5, col[0], col[1], col[2]);
          }
          burstSparks(addLayer, s.x, s.y + CY, n(18), 0, TAU, 260, 820, 0.5, 0.9, 7, 14, col[0], col[1], col[2], 0.4, 320, 1.2, 0);
        }
        break;
      }
      default:
        break;
    }
  }

  // ---- public: frame -----------------------------------------------------------------
  function drawTrails(dt) {
    const view = lastView;
    if (!view || !view.slots) return;
    const slots = view.slots;
    for (let si = 0; si < slots.length; si++) {
      const s = slots[si];
      if (!s) continue;
      const i = s.slot | 0;
      if (i < 0 || i >= MAX_SLOTS) continue;
      const tr = trail[i];
      const dist = hasPrev[i] ? Math.hypot(s.x - prevX[i], s.y - prevY[i]) : 0;
      // A respawn or a snapshot jump is not motion: drop the ribbon instead of drawing
      // a streak across the arena.
      if (dist > 600) {
        tr.n = 0;
        hasPrev[i] = 0;
        continue;
      }
      const speed = dt > 0 && hasPrev[i] ? dist / dt : 0;
      prevX[i] = s.x;
      prevY[i] = s.y;
      hasPrev[i] = 1;
      if (launchT[i] > 0) launchT[i] -= dt;

      const flying = !s.onGround && speed > TRAIL_SPEED;
      // simcore exposes the authoritative stun state as action === 'hitstun'; the
      // event-derived launch timer covers views that do not carry it.
      const stunned = s.action === 'hitstun';
      const emit = !s.eliminated && speed > TRAIL_SPEED && (launchT[i] > 0 || flying || stunned);
      if (emit && launchT[i] < 0.12) launchT[i] = 0.12;

      // Drop expired points from the tail.
      let drop = 0;
      while (drop < tr.n && clock - tr.t[drop] > TRAIL_LIFE) drop++;
      if (drop > 0) {
        const rem = tr.n - drop;
        for (let k = 0; k < rem; k++) {
          tr.x[k] = tr.x[k + drop];
          tr.y[k] = tr.y[k + drop];
          tr.t[k] = tr.t[k + drop];
        }
        tr.n = rem;
      }

      if (emit) {
        const lastX = tr.n > 0 ? tr.x[tr.n - 1] : s.x;
        const lastY = tr.n > 0 ? tr.y[tr.n - 1] : s.y;
        if (tr.n === 0 || Math.hypot(s.x - lastX, s.y - lastY) > 5) {
          if (tr.n === TRAIL_MAX) {
            for (let k = 1; k < TRAIL_MAX; k++) {
              tr.x[k - 1] = tr.x[k];
              tr.y[k - 1] = tr.y[k];
              tr.t[k - 1] = tr.t[k];
            }
            tr.n--;
          }
          tr.x[tr.n] = s.x;
          tr.y[tr.n] = s.y + CY;
          tr.t[tr.n] = clock;
          tr.n++;
        }
        tr.puff -= dt;
        if (tr.puff <= 0) {
          tr.puff = 0.035;
          slotColor(s, col);
          const sz = 16 + Math.min(18, speed / 60);
          alphaLayer.emit(
            s.x + (rng() - 0.5) * 8, s.y + CY + (rng() - 0.5) * 8,
            0, 0, 0.24, sz, sz, 0, col[0], col[1], col[2], 0.42, SHAPE.SOFT, 0, 0, 26, 1.4, 0,
          );
        }
      }

      if (tr.n > 1) {
        slotColor(s, col);
        for (let k = 1; k < tr.n; k++) {
          const age = clamp((clock - tr.t[k]) / TRAIL_LIFE, 0, 1);
          const x0 = tr.x[k - 1];
          const y0 = tr.y[k - 1];
          const x1 = tr.x[k];
          const y1 = tr.y[k];
          const len = Math.hypot(x1 - x0, y1 - y0);
          if (len < 0.5) continue;
          const width = 6 + 15 * (1 - age);
          addLayer.immediate(
            (x0 + x1) / 2, (y0 + y1) / 2, len + width, width, Math.atan2(y1 - y0, x1 - x0),
            col[0], col[1], col[2], 0.62 * (1 - age), SHAPE.STREAK,
          );
        }
      }
    }
  }

  function platformTop(p) {
    if (Number.isFinite(p.top)) return p.top;
    return p.y + (p.h || 0);
  }

  function drawShadows() {
    const view = lastView;
    if (!view || !view.slots || !platforms) return;
    const slots = view.slots;
    for (let si = 0; si < slots.length; si++) {
      const s = slots[si];
      if (!s || s.eliminated) continue;
      let gy = null;
      for (let k = 0; k < platforms.length; k++) {
        const p = platforms[k];
        const top = platformTop(p);
        if (s.x > p.x - 8 && s.x < p.x + p.w + 8 && top >= s.y - 3 && (gy === null || top < gy)) gy = top;
      }
      if (gy === null) continue;
      const d = Math.max(0, 1 - (gy - s.y) / 260);
      if (d <= 0.02) continue;
      const rx = 22 * d + 4;
      const ry = 5 * d + 1;
      shadowLayer.immediate(s.x, gy + 1.5, rx * 2, ry * 2, 0, 0, 0, 0, 0.34 * d, SHAPE.SOFT);
    }
  }

  function runDeferred(dt) {
    for (let i = later.length - 1; i >= 0; i--) {
      const d = later[i];
      d.t -= dt;
      if (d.t > 0) continue;
      if (d.kind === 0) ring(addLayer, d.x, d.y, d.a, d.b, d.c, d.r, d.g, d.bl, 0.85);
      later.splice(i, 1);
    }
  }

  function pulseMarkers(dt) {
    markers.forEachActive((m) => {
      m.pulse -= dt;
      if (m.pulse > 0) return;
      m.pulse = 0.42;
      ring(addLayer, m.px, m.py, 10, 44, 0.4, 1, 1, 1, 0.55);
    });
  }

  function update(dt) {
    const d = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
    clock += d;
    readRect(lastView);
    readShake(lastView);

    // Impact pause: effect time holds while the hitstop presentation runs. The world and
    // input polling are untouched; this only freezes our own particles.
    let pdt = d;
    if (hitstop > 0) {
      hitstop -= d;
      pdt = 0;
    }

    runDeferred(pdt);
    pulseMarkers(d);
    addLayer.update(pdt);
    alphaLayer.update(pdt);
    shadowLayer.update(0);
    drawTrails(pdt);
    arcs.draw(lastView, pdt);
    propsDrawn = props.draw(lastView, clock, addLayer, alphaLayer);
    drawShadows();
    markers.update(d, rect, shake);
    addLayer.commit();
    alphaLayer.commit();
    shadowLayer.commit();

    const acc = readAccessibility(settings);
    // The governor always advances so its rate window stays honest; the toggles only
    // decide whether the overlay is shown.
    const raw = flashGov.update(d);
    const a = acc.flashes === false || acc.reducedMotion ? 0 : raw;
    if (a > 0.002) {
      flashMesh.visible = true;
      flashMesh.position.set(rect.x + shake.x, rect.y + shake.y, 0);
      flashMesh.scale.set(rect.w * 1.12, rect.h * 1.12, 1);
      flashMat.opacity = a;
    } else if (flashMesh.visible) {
      flashMesh.visible = false;
      flashMat.opacity = 0;
    }
    return a;
  }

  /** Preferred per-frame entry point: set the view, then advance. */
  function frame(view, dt) {
    if (view) lastView = view;
    return update(dt);
  }

  function takeImpulse() {
    impulseOut.dx = pending.dx;
    impulseOut.dy = pending.dy;
    impulseOut.mag = pending.mag;
    impulseOut.any = pending.any;
    pending.dx = 0; pending.dy = 0; pending.mag = 0; pending.any = false;
    return impulseOut;
  }

  function setStage(stageData) {
    stage = stageData || null;
    platforms = (stage && stage.platforms) || null;
  }

  function clear() {
    addLayer.clear();
    alphaLayer.clear();
    shadowLayer.clear();
    markers.clear();
    arcs.clear();
    flashGov.reset();
    later.length = 0;
    hitstop = 0;
    launchT.fill(0);
    hasPrev.fill(0);
    lastKoTick.fill(-1);
    for (let i = 0; i < MAX_SLOTS; i++) { trail[i].n = 0; trail[i].puff = 0; }
    pending.dx = 0; pending.dy = 0; pending.mag = 0; pending.any = false;
    flashMesh.visible = false;
    flashMat.opacity = 0;
  }

  function dispose() {
    if (group.parent) group.parent.remove(group);
    addLayer.dispose();
    alphaLayer.dispose();
    shadowLayer.dispose();
    markers.dispose();
    flashGeo.dispose();
    flashMat.dispose();
    later.length = 0;
    lastView = null;
    stage = null;
    platforms = null;
  }

  if (ctx.stageData) setStage(ctx.stageData);

  return {
    handle,
    update,
    frame,
    clear,
    dispose,
    // fx draws the item and projectile visuals itself, so presentation skips its own
    // placeholder layer (see #111).
    ownsProps: true,
    // Additive API beyond the contract:
    setStage,          // stageData, for the blob contact shadows
    takeImpulse,       // strongest camera impulse raised since the last call
    /** Single tint for every item icon, for the monochrome legibility capture; null restores. */
    setPropTint(hex) { props.setTint(hex); },
    stats() {
      return {
        additive: addLayer.count,
        alpha: alphaLayer.count,
        // Instances actually submitted this frame: simulated particles plus the
        // immediate ones (trail ribbons, swing arcs, blob shadows, item icons).
        drawn: { additive: addLayer.drawn, alpha: alphaLayer.drawn, shadows: shadowLayer.drawn },
        shadows: shadowLayer.drawn,
        props: propsDrawn,
        markers: markers.activeCount,
        deferred: later.length,
        hitstop,
        pools: {
          additive: addLayer.capacity,
          alpha: alphaLayer.capacity,
          shadows: shadowLayer.capacity,
          markers: markers.capacity,
          trailPointsPerFighter: TRAIL_MAX,
          deferred: 64,
        },
        flash: flashGov.stats(),
      };
    },
    layers: { add: addLayer, alpha: alphaLayer, shadow: shadowLayer },
    markers,
    group,
  };
}
