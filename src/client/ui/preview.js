// Live 3D fighter preview for the select screen.
//
// The preview owns a small WebGLRenderer, scene and orthographic camera, so it never
// disturbs the match renderer. Rigs come from the fighters module (`buildFighter`) and
// are posed through `poseFor`, driven by a timeline built from the fighter's own move
// data, so the preview shows the same startup / active / recovery phases the sim uses.
// If the fighters module is not wired yet, a simple placeholder rig stands in.

import * as THREE from 'three';
import { FIGHTERS, fighterById } from './data.js';

const TICK_HZ = 60;
const SIGNATURE_DEFAULT = { blaze: 'special', bruno: 'forward', zip: 'up', mystic: 'special' };

/** The move the preview plays for a fighter: its own `signature` field, else a default. */
export function signatureMoveId(fighter) {
  const moves = fighter?.moves || {};
  return fighter?.signature || fighter?.signatureMove
    || SIGNATURE_DEFAULT[fighter?.id]
    || (moves.special ? 'special' : 'forward');
}

export function createPreview({ host, app, onPhase }) {
  const ctx = app.ctx || {};
  const THREE_ = ctx.THREE || THREE;
  const buildFighter = pick(app, 'buildFighter');
  const poseFor = pick(app, 'poseFor');
  const signatureMotion = pick(app, 'signatureMotion');
  const forceTimeline = !!(app.api && app.api.preview && app.api.preview.forceTimeline);

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let fighterId = null;
  let timeline = null;
  let clock = 0;
  let raf = 0;
  let running = false;
  let lastNow = 0;
  let placeholder = false;
  let pedestal = null;
  let resizeObs = null;
  let frame = { w: 0, h: 0 };

  function pick(a, name) {
    return (a?.api?.preview && a.api.preview[name])
      || (a?.api && a.api[name])
      || (a?.ctx && a.ctx[name])
      || null;
  }

  // The rigs place their pose keys on the sim's frame data once it is registered.
  try {
    const register = pick(app, 'registerFighterData');
    if (register) register(FIGHTERS);
  } catch { /* the rigs fall back to the reference timings */ }

  function ensureRenderer() {
    if (renderer || !host) return;
    const w = Math.max(160, host.clientWidth || 320);
    const h = Math.max(140, host.clientHeight || 240);
    renderer = new THREE_.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
    renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
    renderer.setSize(w, h, false);
    renderer.setClearColor(0x000000, 0);
    const canvas = renderer.domElement;
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);

    scene = new THREE_.Scene();
    camera = new THREE_.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
    camera.position.set(0, 0, 600);

    // Strong key, soft fill, local rim — the same contrast recipe the arena uses.
    scene.add(new THREE_.HemisphereLight(0xbfd4ff, 0x1a1830, 0.9));
    const key = new THREE_.DirectionalLight(0xfff2dc, 2.1);
    key.position.set(-0.6, 1.1, 1.4);
    scene.add(key);
    const rim = new THREE_.DirectionalLight(0x66d9ff, 1.5);
    rim.position.set(1.2, 0.5, -1.0);
    scene.add(rim);

    frame = { w, h };
    if (typeof ResizeObserver === 'function') {
      resizeObs = new ResizeObserver(() => resize());
      resizeObs.observe(host);
    }
  }

  function resize() {
    if (!renderer || !host) return;
    const w = Math.max(160, host.clientWidth || 320);
    const h = Math.max(140, host.clientHeight || 240);
    if (w === frame.w && h === frame.h) return;
    frame = { w, h };
    renderer.setSize(w, h, false);
    fitCamera();
  }

  function disposeRig() {
    if (!rig) return;
    try {
      if (rig.group && rig.group.parent) rig.group.parent.remove(rig.group);
      rig.dispose?.();
    } catch (err) {
      console.warn('[ui] preview rig dispose failed', err);
    }
    rig = null;
  }

  function setFighter(id) {
    if (id === fighterId && rig) return;
    fighterId = id;
    ensureRenderer();
    disposeRig();
    placeholder = false;
    const data = fighterById(id);
    const derived = { ...ctx, scene, camera };
    let built = null;
    if (buildFighter) {
      try {
        built = buildFighter(id, derived);
      } catch (err) {
        console.warn('[ui] buildFighter failed, using placeholder', err);
      }
    }
    if (built && built.group) {
      rig = built;
      try {
        rig.setTint?.(ctx?.palette?.playerColors?.[0] ?? 0xff5a4e);
      } catch { /* tint is cosmetic */ }
      scene.add(rig.group);
    } else {
      placeholder = true;
      rig = makePlaceholder(THREE_);
      scene.add(rig.group);
    }
    timeline = (signatureMotion && !forceTimeline && buildSignatureTimeline(signatureMotion(id)))
      || buildTimeline(data);
    clock = 0;
    fitCamera();
    if (running) draw(0);
    onPhase?.(placeholder ? 'placeholder' : 'idle');
  }

  function fitCamera() {
    if (!camera || !rig?.group) return;
    rig.group.updateMatrixWorld?.(true);
    const box = new THREE_.Box3().setFromObject(rig.group);
    let size = box.getSize(new THREE_.Vector3());
    let center = box.getCenter(new THREE_.Vector3());
    if (!Number.isFinite(size.y) || size.y < 1e-3) {
      size = new THREE_.Vector3(60, 90, 60);
      center = new THREE_.Vector3(0, 45, 0);
    }
    const pad = 1.35;
    const aspect = frame.w / Math.max(1, frame.h);
    const halfH = Math.max((size.y * pad) / 2, (size.x * pad) / 2 / aspect, 20);
    camera.left = -halfH * aspect;
    camera.right = halfH * aspect;
    camera.top = halfH;
    camera.bottom = -halfH;
    camera.position.set(center.x, center.y + size.y * 0.04, 600);
    camera.near = 0.1;
    camera.far = 2000;
    camera.updateProjectionMatrix();

    if (pedestal) {
      scene.remove(pedestal);
      pedestal.geometry?.dispose?.();
      pedestal.material?.dispose?.();
    }
    const r = Math.max(size.x * 0.75, 24);
    const geo = new THREE_.CylinderGeometry(r, r * 1.08, Math.max(2, size.y * 0.035), 40);
    const mat = new THREE_.MeshStandardMaterial({ color: 0x1b2148, roughness: 0.75, metalness: 0.1 });
    pedestal = new THREE_.Mesh(geo, mat);
    pedestal.position.set(center.x, box.min.y - Math.max(1, size.y * 0.02), 0);
    scene.add(pedestal);
  }

  function start() {
    if (running) return;
    running = true;
    lastNow = performance.now();
    raf = requestAnimationFrame(loop);
  }

  function stop() {
    running = false;
    cancelAnimationFrame(raf);
  }

  function loop(now) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.1, Math.max(0, (now - lastNow) / 1000));
    lastNow = now;
    draw(dt);
  }

  function draw(dt) {
    if (!renderer || !rig) return;
    clock += dt;
    const step = timeline ? sampleTimeline(timeline, clock) : { state: idleState(0), phase: 'Idle' };
    if (step.direct && !placeholder) {
      try {
        rig.setPose?.(step.direct.pose, step.direct.t, step.direct.extras);
      } catch (err) {
        if (!draw.warned) {
          draw.warned = true;
          console.warn('[ui] preview setPose failed', err);
        }
      }
    } else if (poseFor && !placeholder) {
      try {
        const p = poseFor(step.state);
        if (p) rig.setPose?.(p.pose, p.t, p.extras);
      } catch (err) {
        if (!draw.warned) {
          draw.warned = true;
          console.warn('[ui] poseFor failed in preview', err);
        }
      }
    } else if (placeholder) {
      rig.setPose?.(step.state.action, step.state.actionTick / Math.max(1, step.state.actionTotal), step.state);
    }
    try {
      rig.update?.(dt);
    } catch { /* a rig that cannot update still renders its rest pose */ }
    if (step.phase !== draw.phase) {
      draw.phase = step.phase;
      onPhase?.(step.phase);
    }
    renderer.render(scene, camera);
  }

  function dispose() {
    stop();
    disposeRig();
    resizeObs?.disconnect();
    resizeObs = null;
    if (pedestal) {
      pedestal.geometry?.dispose?.();
      pedestal.material?.dispose?.();
      pedestal = null;
    }
    renderer?.dispose?.();
    renderer?.domElement?.remove?.();
    renderer = null;
    scene = null;
    camera = null;
  }

  return {
    setFighter,
    start,
    stop,
    dispose,
    resize,
    get placeholder() { return placeholder; },
    get available() { return !!buildFighter; },
  };
}

// ---------------------------------------------------------------- timeline

const POSE_PHASES = {
  idle: 'Idle', run: 'Run', jump: 'Jump', fall: 'Jump', fastfall: 'Jump', land: 'Land',
  attack_forward: 'Attack', attack_up: 'Launcher', attack_down: 'Sweep',
  special_charge: 'Charging', special_release: 'Release',
  item_fire: 'Item', item_throw: 'Item', hitstun: 'Hit', launch: 'Launch',
  respawn: 'Respawn', victory: 'Victory', defeat: 'Defeat', out: 'Out',
};

/**
 * The fighters module's own authored signature loop (`signatureMotion(id)` ->
 * `{ duration, steps:[{ pose, t, hold }] }`), used when it is wired.
 */
function buildSignatureTimeline(motion) {
  const steps = motion && Array.isArray(motion.steps) ? motion.steps : [];
  if (!steps.length) return null;
  const segs = [];
  let total = 0;
  for (const s of steps) {
    const hold = typeof s.hold === 'number' && s.hold > 0 ? s.hold : 0.2;
    segs.push({ kind: 'sig', start: total, secs: hold, pose: s.pose, t: s.t ?? 0 });
    total += hold;
  }
  return { segs, total };
}

function idleState(tick) {
  return {
    action: 'idle', actionTick: tick, actionTotal: 60, charge01: 0, facing: 1, onGround: true,
    vx: 0, vy: 0, heldItem: null, invuln: false, invulnTicks: 0, hitstunTicks: 0,
  };
}

/**
 * Cycle: idle → signature move (with a charge windup and release when the move has one)
 * → jump → idle. Built from the fighter's own data so the phases match the sim: the sim
 * sets `actionTotal = charge.maxTicks` while charging and `= special.recovery` on release.
 */
function buildTimeline(fighter) {
  const moves = fighter?.moves || {};
  const sigName = signatureMoveId(fighter);
  const move = moves[sigName] || null;
  const segs = [{ kind: 'idle', secs: 0.85 }];

  if (move) {
    const startup = num(move.startup, 0);
    const active = num(move.active, 0);
    const recovery = num(move.recovery, 0);
    if (move.charge) {
      const maxTicks = num(move.charge.maxTicks, 60);
      segs.push({ kind: 'charge', secs: clamp(maxTicks / TICK_HZ * 0.75, 0.5, 1.1), move: sigName, total: maxTicks });
      const release = Math.max(recovery, 12);
      segs.push({ kind: 'release', secs: release / TICK_HZ, move: sigName, total: release });
    } else {
      const total = startup + active + recovery;
      if (total > 0) {
        segs.push({ kind: 'move', secs: total / TICK_HZ, move: sigName, startup, active, recovery });
      } else {
        segs.push({ kind: 'move', secs: 0.3, move: sigName, startup: 8, active: 4, recovery: 6 });
      }
    }
    segs.push({ kind: 'idle', secs: 0.45 });
  }
  segs.push({ kind: 'jump', secs: 0.34 });
  segs.push({ kind: 'fall', secs: 0.26 });
  segs.push({ kind: 'land', secs: 0.16 });
  segs.push({ kind: 'idle', secs: 0.55 });

  let total = 0;
  for (const s of segs) {
    s.start = total;
    total += s.secs;
  }
  return { segs, total };
}

function num(v, fallback) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sampleTimeline(tl, clock) {
  const t = ((clock % tl.total) + tl.total) % tl.total;
  let seg = tl.segs[tl.segs.length - 1];
  for (const s of tl.segs) {
    if (t >= s.start && t < s.start + s.secs) {
      seg = s;
      break;
    }
  }
  const local = t - seg.start;
  const base = idleState(Math.floor(local * TICK_HZ));

  if (seg.kind === 'sig') {
    return {
      phase: POSE_PHASES[seg.pose] || seg.pose,
      state: base,
      direct: {
        pose: seg.pose,
        t: seg.t,
        extras: { facing: 1, onGround: true, vx: 0, vy: 0, tick: 0, total: 0 },
      },
    };
  }

  if (seg.kind === 'charge') {
    const charge01 = Math.min(1, local / seg.secs);
    return {
      phase: 'Charging',
      state: {
        ...base, action: seg.move, actionTick: Math.round(charge01 * seg.total), actionTotal: seg.total, charge01,
      },
    };
  }
  if (seg.kind === 'release') {
    const tick = Math.min(seg.total, Math.floor(local * TICK_HZ));
    return {
      phase: 'Release',
      state: { ...base, action: seg.move, actionTick: tick, actionTotal: seg.total, charge01: 0 },
    };
  }
  if (seg.kind === 'move') {
    const total = seg.startup + seg.active + seg.recovery;
    const tick = Math.min(total, Math.floor(local * TICK_HZ));
    const phase = tick < seg.startup ? 'Windup' : tick < seg.startup + seg.active ? 'Active' : 'Recovery';
    return { phase, state: { ...base, action: seg.move, actionTick: tick, actionTotal: total, charge01: 0 } };
  }
  if (seg.kind === 'jump') {
    return { phase: 'Jump', state: { ...base, action: 'jump', actionTick: Math.floor(local * TICK_HZ), actionTotal: 20, onGround: false, vy: 9 } };
  }
  if (seg.kind === 'fall') {
    return { phase: 'Jump', state: { ...base, action: 'fall', actionTick: Math.floor(local * TICK_HZ), actionTotal: 16, onGround: false, vy: -9 } };
  }
  if (seg.kind === 'land') {
    return { phase: 'Land', state: { ...base, action: 'land', actionTick: Math.floor(local * TICK_HZ), actionTotal: 10 } };
  }
  return { phase: 'Idle', state: base };
}

// ---------------------------------------------------------------- placeholder

function makePlaceholder(THREE_) {
  const group = new THREE_.Group();
  const mat = new THREE_.MeshStandardMaterial({ color: 0xff5a4e, roughness: 0.55 });
  const dark = new THREE_.MeshStandardMaterial({ color: 0x2b3160, roughness: 0.7 });
  const body = new THREE_.Mesh(new THREE_.BoxGeometry(34, 46, 24), mat);
  body.position.y = 30;
  const head = new THREE_.Mesh(new THREE_.SphereGeometry(15, 20, 14), mat);
  head.position.y = 66;
  const arm = new THREE_.Mesh(new THREE_.BoxGeometry(10, 30, 10), dark);
  arm.position.set(22, 40, 0);
  const foot = new THREE_.Mesh(new THREE_.BoxGeometry(38, 8, 26), dark);
  foot.position.y = 4;
  group.add(body, head, arm, foot);
  let t = 0;
  return {
    group,
    setPose(action, k) {
      const wind = action === 'forward' || action === 'special' || action === 'up' ? Math.min(1, k * 2) : 0;
      arm.rotation.z = -0.4 - wind * 2.2;
      arm.position.y = 40 + wind * 12;
      group.position.y = action === 'jump' || action === 'fall' ? 16 : 0;
    },
    update(dt) {
      t += dt;
      body.scale.y = 1 + Math.sin(t * 3) * 0.03;
    },
    dispose() {
      for (const m of [body, head, arm, foot]) {
        m.geometry?.dispose?.();
        m.material?.dispose?.();
      }
    },
  };
}
