// Standalone fx/camera harness: a stub event stream on a Neon City XL layout, rendered
// through the real fx and camera modules with shell's cameraInfo/applyRect conventions.
import * as THREE from 'three';
import { createFx } from '../../src/client/render/fx/index.js';
import { createCamera } from '../../src/client/render/camera/index.js';
import { STAGES } from '../../src/sim/data/stages.js';

const W = 1280;
const H = 720;
const DT = 1 / 60;

// The real Neon City XL data from `data` (y-up, platform top = y + h).
const STAGE = STAGES.neon;
const MAIN = STAGE.platforms.find((p) => p.main) || STAGE.platforms[0];
const TOP = MAIN.y + MAIN.h;

const PAL = ['#ff5a4e', '#4e8bff', '#ffd43b', '#51d88a', '#b36bff', '#ff9f43', '#2ee6d6', '#ff6bd6'];
const TAGS = ['BRUNO', 'ZIP', 'BLAZE', 'MYSTIC', 'P4', 'P5', 'P6', 'P7'];

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0a0420);
const layers = {};
for (const [name, z] of Object.entries({ backdrop: -400, stage: 0, actors: 40, fx: 80, foreground: 140 })) {
  const g = new THREE.Group();
  g.name = 'layer:' + name;
  g.position.z = z;
  scene.add(g);
  layers[name] = g;
}

const camera = new THREE.OrthographicCamera(-480, 480, 270, -270, 1, 4000);
camera.position.set(480, -270, 1500);
camera.lookAt(480, -270, 0);

// shell's scene.js conventions, replicated
const cameraInfo = { x: 480, y: -270, zoom: 1, viewRect: { x: 0, y: -540, w: 960, h: 540 }, halfW: 480, halfH: 270, aspect: W / H, shake: { x: 0, y: 0 } };
let base = {
  cx: (STAGE.view.minX + STAGE.view.maxX) / 2,
  cy: (STAGE.view.minY + STAGE.view.maxY) / 2,
  w: STAGE.view.maxX - STAGE.view.minX,
  h: STAGE.view.maxY - STAGE.view.minY,
};
function applyRect(rect, aspect) {
  const a = aspect > 0 ? aspect : base.w / base.h;
  let w = Math.max(1, rect.w);
  let h = Math.max(1, rect.h);
  if (w / h < a) h = w / a; else w = h * a;
  const cx = rect.x;
  const cy = rect.y;
  camera.left = -w / 2; camera.right = w / 2; camera.top = h / 2; camera.bottom = -h / 2;
  camera.position.x = cx + cam.shake.x;
  camera.position.y = cy + cam.shake.y;
  camera.updateProjectionMatrix();
  cameraInfo.x = cx; cameraInfo.y = cy;
  cameraInfo.zoom = base.w / w;
  cameraInfo.halfW = w / 2; cameraInfo.halfH = h / 2;
  cameraInfo.aspect = a;
  cameraInfo.viewRect = { x: cx - w / 2, y: cy - h / 2, w, h };
  cameraInfo.shake = { x: cam.shake.x, y: cam.shake.y };
}

// stage stand-in meshes
const platGeo = new THREE.BoxGeometry(1, 1, 1);
const platMat = new THREE.MeshBasicMaterial({ color: 0x2c1b73 });
const lipMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff });
for (const p of STAGE.platforms) {
  const m = new THREE.Mesh(platGeo, platMat);
  m.scale.set(p.w, p.h, 60);
  m.position.set(p.x + p.w / 2, p.y + p.h / 2, 0);
  layers.stage.add(m);
  const lip = new THREE.Mesh(platGeo, lipMat);
  lip.scale.set(p.w + 6, 5, 62);
  lip.position.set(p.x + p.w / 2, p.y + p.h + 2, 0);
  layers.stage.add(lip);
}

// fighter stand-ins
const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
const bodies = [];
for (let i = 0; i < 8; i++) {
  const mat = new THREE.MeshBasicMaterial({ color: PAL[i] });
  const m = new THREE.Mesh(bodyGeo, mat);
  m.visible = false;
  layers.actors.add(m);
  bodies.push(m);
}

const settings = { accessibility: { reducedMotion: false, screenShake: true, flashes: true } };
const cam = createCamera(STAGE, settings);
cam.setViewport(W, H);

const ctx = {
  THREE, scene, camera, cameraInfo, layers, quality: { id: 'high', fxDensity: 1 },
  settings, rng: null,
};
const fx = createFx(ctx);
fx.setStage(STAGE);

// ---- stub world ----------------------------------------------------------------------
const fighters = [];
for (let i = 0; i < 8; i++) {
  fighters.push({
    slot: i, fighterId: i === 0 ? 'bruno' : i === 1 ? 'zip' : 'blaze',
    playerColor: PAL[i], tag: TAGS[i], x: 0, y: 0, vx: 0, vy: 0, facing: 1,
    onGround: false, health: 100, stocks: 3, eliminated: false, invuln: false,
    action: 'idle', actionTick: 0, actionTotal: 0, charge01: 0, heldItem: null, itemAmmo: 0,
    isLocal: i === 0, dead: false, respawn: 0, hitstun: 0,
  });
}
const events = [];
let tick = 0;
let scenario = 'idle';
let scenarioT = 0;
let rngState = 12345;
const rnd = () => ((rngState = (rngState * 1103515245 + 12345) >>> 0) / 4294967296);

function emit(ev) {
  ev.t = tick;
  events.push(ev);
}

function spawnPoint(i) {
  const s = STAGE.spawns[i % STAGE.spawns.length];
  return { x: s.x + (i % 3) * 40, y: TOP };
}

function place(i, x, y) {
  const f = fighters[i];
  f.x = x; f.y = y; f.vx = 0; f.vy = 0; f.onGround = false; f.dead = false;
  f.health = 100; f.eliminated = false; f.hitstun = 0;
}

function resetWorld() {
  events.length = 0;
  tick = 0;
  scenarioT = 0;
  rngState = 12345;
  for (let i = 0; i < 8; i++) {
    const p = spawnPoint(i);
    place(i, p.x, p.y);
    fighters[i].stocks = 3;
  }
}

function startScenario(name) {
  scenario = name;
  resetWorld();
  fx.clear();
  cam.reset();
  if (name === 'signature') {
    // Bruno planted on the main rooftop, Zip skimming the ledge to his right.
    place(0, 1240, TOP);
    fighters[0].onGround = true;
    place(1, 1400, (TOP + 90));
    fighters[1].vx = -120;
    fighters[1].vy = 40;
    for (let i = 2; i < 8; i++) {
      place(i, 300 + i * 180, (TOP + 220));
      fighters[i].onGround = true;
    }
  } else if (name === 'storm') {
    for (let i = 0; i < 8; i++) {
      place(i, 200 + i * 210, TOP + (i % 2) * 160);
      fighters[i].onGround = true;
      fighters[i].stocks = 99;   // keep the chaos going for the measurement
    }
  } else if (name === 'heavy') {
    place(0, 1100, TOP);
    fighters[0].onGround = true;
    place(1, 1190, TOP);
    fighters[1].onGround = true;
  }
}

function ko(f, cause) {
  if (f.dead) return;
  f.dead = true;
  f.stocks = Math.max(0, f.stocks - 1);
  const dirX = f.vx || 1;
  const dirY = f.vy || 0;
  emit({ type: 'ko', slot: f.slot, cause, x: f.x, y: f.y + 24, dirX, dirY });
  emit({ type: 'stock_lost', slot: f.slot, cause, x: f.x, y: f.y });
  if (f.stocks === 0) {
    f.eliminated = true;
    emit({ type: 'eliminated', slot: f.slot, x: f.x, y: f.y });
  } else {
    f.respawn = 1.2;
  }
}

function stepWorld() {
  tick++;
  scenarioT += DT;

  if (scenario === 'signature') {
    if (tick === 18) {
      // Bruno's hammer connects with Zip.
      emit({
        type: 'hit', attacker: 0, target: 1, damage: 24, kb: 22, angle: 32,
        heavy: true, hitstopTicks: 9, x: 1330, y: (TOP + 80),
      });
      const z = fighters[1];
      z.vx = 1500; z.vy = 900; z.hitstun = 1.2; z.health = 100 - 60;
    }
  } else if (scenario === 'storm') {
    // eight-player chaos: constant hits and KOs
    if (tick % 3 === 0) {
      const a = Math.floor(rnd() * 8);
      const b = Math.floor(rnd() * 8);
      if (a !== b && !fighters[a].dead && !fighters[b].dead) {
        const heavy = rnd() < 0.4;
        emit({
          type: 'hit', attacker: a, target: b, damage: heavy ? 18 : 6, kb: heavy ? 20 : 6,
          angle: rnd() * 90 - 20, heavy, hitstopTicks: heavy ? 8 : 3,
          x: fighters[b].x, y: fighters[b].y + 24,
        });
        const t = fighters[b];
        const kb = heavy ? 900 : 320;
        t.vx = (rnd() < 0.5 ? -1 : 1) * kb * (0.6 + rnd() * 0.6);
        t.vy = kb * (0.5 + rnd() * 0.8);
        t.hitstun = 0.6;
        t.onGround = false;
      }
    }
    if (tick % 7 === 0) {
      const v = fighters[Math.floor(rnd() * 8)];
      if (!v.dead) ko(v, rnd() < 0.5 ? 'health' : 'ringout');
    }
    if (tick % 40 === 0) emit({ type: 'explosion', x: 600 + rnd() * 900, y: (TOP + 80) });
    if (tick % 25 === 0) emit({ type: 'pickup', slot: Math.floor(rnd() * 8), item: 'heal' });
    if (tick % 30 === 0) emit({ type: 'charge_ready', slot: Math.floor(rnd() * 8) });
    if (tick % 22 === 0) emit({ type: 'projectile_spawn', owner: 2, x: 900, y: (TOP + 80), vx: 12, vy: 0 });
  } else if (scenario === 'heavy') {
    if (tick === 10) {
      emit({
        type: 'hit', attacker: 0, target: 1, damage: 26, kb: 24, angle: 40,
        heavy: true, hitstopTicks: 10, x: 1150, y: (TOP + 20),
      });
      const z = fighters[1];
      z.vx = 900; z.vy = 700; z.hitstun = 1;
    }
  }

  for (const f of fighters) {
    if (f.dead) {
      f.respawn -= DT;
      if (f.respawn <= 0 && !f.eliminated) {
        const p = spawnPoint(f.slot);
        place(f.slot, p.x, p.y);
        emit({ type: 'respawn', slot: f.slot });
      }
      continue;
    }
    if (f.hitstun > 0) f.hitstun -= DT;
    const prevY = f.y;
    f.vy -= 1800 * DT;
    f.x += f.vx * DT;
    f.y += f.vy * DT;
    f.onGround = false;
    if (f.vy <= 0) {
      for (const p of STAGE.platforms) {
        const top = p.y + p.h;
        if (f.x > p.x - 8 && f.x < p.x + p.w + 8 && prevY >= top - 1 && f.y <= top) {
          f.y = top; f.vy = 0; f.onGround = true;
          if (f.hitstun > 0) { f.vx *= 0.4; f.hitstun = 0; }
        }
      }
    }
    if (f.onGround) f.vx *= 0.8;
    if (f.x < STAGE.blast.left || f.x > STAGE.blast.right || f.y > STAGE.blast.top || f.y < STAGE.blast.bottom) {
      ko(f, 'ringout');
    }
  }
}

function view() {
  const slots = [];
  for (const f of fighters) {
    slots.push({
      slot: f.slot, fighterId: f.fighterId, playerColor: f.playerColor, tag: f.tag,
      x: f.x, y: f.y, vx: f.vx, vy: f.vy, facing: f.facing, onGround: f.onGround,
      action: f.action, actionTick: 0, actionTotal: 0, charge01: 0, health: f.health,
      stocks: f.stocks, invuln: f.invuln, heldItem: null, itemAmmo: 0,
      eliminated: f.eliminated, isLocal: f.isLocal,
    });
  }
  return {
    tick, alpha: 1, phase: 'fight', slots, projectiles: [], items: [],
    camera: { x: cameraInfo.x, y: cameraInfo.y, zoom: cameraInfo.zoom, viewRect: cameraInfo.viewRect },
  };
}

const focus = () => {
  const pts = [];
  for (const f of fighters) {
    if (f.dead || f.eliminated) continue;
    pts.push({ x: f.x, y: f.y, vx: f.vx, vy: f.vy, h: 100 });
  }
  return pts;
};

let renderEnabled = true;

function frame(dt) {
  stepWorld();
  const v = view();
  for (const ev of events) fx.handle(ev, v);
  events.length = 0;
  fx.frame(v, dt);
  const im = fx.takeImpulse();
  if (im.any) cam.impulse(im.dx, im.dy, im.mag);
  cam.update(focus(), dt);
  applyRect(cam.viewRect(), W / H);

  for (let i = 0; i < 8; i++) {
    const f = fighters[i];
    const m = bodies[i];
    m.visible = !f.dead;
    if (!f.dead) {
      const wide = f.fighterId === 'bruno' ? 1.25 : f.fighterId === 'zip' ? 0.8 : 1;
      m.scale.set(44 * wide, 64, 30);
      m.position.set(f.x, f.y + 32, 0);
    }
  }
  if (renderEnabled) renderer.render(scene, camera);
}

/** Step without rendering and sample the pools and the flash governor every frame. */
function measure(seconds) {
  renderEnabled = false;
  const steps = Math.round(seconds / DT);
  const out = {
    steps,
    maxAdditive: 0, maxAlpha: 0, maxShadows: 0, maxMarkers: 0, maxDeferred: 0,
    maxPulsesInAnySecond: 0, peakFlashAlpha: 0, pulsesStarted: 0, coalesced: 0, rateLimited: 0,
    kos: 0, maxDrawCalls: 0,
  };
  for (let i = 0; i < steps; i++) {
    frame(DT);
    const s = fx.stats();
    if (s.additive > out.maxAdditive) out.maxAdditive = s.additive;
    if (s.alpha > out.maxAlpha) out.maxAlpha = s.alpha;
    if (s.shadows > out.maxShadows) out.maxShadows = s.shadows;
    if (s.markers > out.maxMarkers) out.maxMarkers = s.markers;
    if (s.deferred > out.maxDeferred) out.maxDeferred = s.deferred;
    if (s.flash.pulsesInLastSecond > out.maxPulsesInAnySecond) out.maxPulsesInAnySecond = s.flash.pulsesInLastSecond;
    if (s.flash.peakAlpha > out.peakFlashAlpha) out.peakFlashAlpha = s.flash.peakAlpha;
  }
  const s = fx.stats();
  out.pulsesStarted = s.flash.pulsesStarted;
  out.coalesced = s.flash.coalesced;
  out.rateLimited = s.flash.rateLimited;
  out.pools = s.pools;
  renderEnabled = true;
  return out;
}

function advance(seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) frame(DT);
  return stats();
}

function stats() {
  return {
    tick,
    scenario,
    fx: fx.stats(),
    camera: cam.viewRect(),
    shake: { x: cam.shake.x, y: cam.shake.y },
    cameraInfo: { ...cameraInfo, viewRect: { ...cameraInfo.viewRect } },
    fighters: fighters.map((f) => ({ slot: f.slot, x: Math.round(f.x), y: Math.round(f.y), dead: f.dead, stocks: f.stocks })),
    markers: fx.markers.activeCount,
    drawCalls: renderer.info.render.calls,
  };
}

let auto = false;
let last = 0;
let acc = 0;
function loop(t) {
  if (!auto) return;
  acc += Math.min(50, t - last);
  last = t;
  while (acc >= 1000 / 60) { acc -= 1000 / 60; frame(DT); }
  requestAnimationFrame(loop);
}

const logEl = document.getElementById('log');
function paintLog() {
  const s = stats();
  logEl.textContent = `scenario ${s.scenario}  tick ${s.tick}\n`
    + `add ${s.fx.additive}/${s.fx.pools.additive}  alpha ${s.fx.alpha}/${s.fx.pools.alpha}  shadows ${s.fx.shadows}\n`
    + `markers ${s.markers}  flash ${s.fx.flash.pulsesStarted} pulses  peak ${s.fx.flash.peakAlpha.toFixed(3)}\n`
    + `cam ${s.camera.x.toFixed(0)},${s.camera.y.toFixed(0)} w ${s.camera.w.toFixed(0)} zoom ${s.camera.zoom.toFixed(2)}  calls ${s.drawCalls}`;
}

window.__harness = {
  ready: true,
  run(name) { startScenario(name); return advance(0); },
  advance(seconds) { const s = advance(seconds); paintLog(); return s; },
  measure,
  stats,
  fx, cam, settings, STAGE,
  start(name) { startScenario(name || scenario); auto = true; last = performance.now(); requestAnimationFrame(loop); },
  stop() { auto = false; },
};

startScenario('signature');
advance(0.5);
paintLog();
if (!new URLSearchParams(location.search).has('manual')) window.__harness.start('signature');
