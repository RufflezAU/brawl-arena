// Defensive module registry: every other worker's module is resolved behind the contract's
// factory name, and a slice that is missing (or fails to import) degrades to a local fallback
// instead of crashing the app. Nothing here assumes a file exists.

import * as fallbackData from './fallbacks/data.js';
import * as fallbackSim from './fallbacks/sim.js';
import { createBot as fallbackCreateBot } from './fallbacks/bots.js';
import { buildStage as fallbackBuildStage } from './fallbacks/stage.js';
import { buildFighter as fallbackBuildFighter, poseFor as fallbackPoseFor } from './fallbacks/fighter.js';
import { createFx as fallbackCreateFx } from './fallbacks/fx.js';
import { createCamera as fallbackCreateCamera } from './fallbacks/camera.js';
import { createHud as fallbackCreateHud } from './fallbacks/hud.js';
import { createUi as fallbackCreateUi } from './fallbacks/ui.js';
import { createInput as fallbackCreateInput } from './fallbacks/input.js';
import { createAudio as fallbackCreateAudio } from './fallbacks/audio.js';

// Vite resolves these at build time; a pattern that matches nothing yields {}. Outside Vite
// (a plain Node import of this file) `import.meta.glob` does not exist, so every slice degrades
// to its fallback instead of throwing.
let GLOBS = {};
try {
  GLOBS = {
    sim: import.meta.glob('../../sim/index.js'),
    data: import.meta.glob('../../sim/data/*.js'),
    bots: import.meta.glob('../../sim/bots.js'),
    stages: import.meta.glob('../render/stages/**/*.js'),
    fighters: import.meta.glob('../render/fighters/**/*.js'),
    fx: import.meta.glob('../render/fx/**/*.js'),
    camera: import.meta.glob('../render/camera/**/*.js'),
    hud: import.meta.glob('../hud/**/*.js'),
    ui: import.meta.glob('../ui/**/*.js'),
    input: import.meta.glob('../input/**/*.js'),
    audio: import.meta.glob('../audio/**/*.js'),
    net: import.meta.glob('../net/**/*.js'),
  };
} catch {
  GLOBS = {};
}

const ENTRY = ['index.js'];

function orderKeys(keys) {
  const preferred = keys.filter((k) => ENTRY.some((e) => k === e || k.endsWith('/' + e)));
  return [...preferred, ...keys.filter((k) => !preferred.includes(k))];
}

/** Import every module of a slice and return the first one exporting one of `names`. */
async function resolveSlice(slice, names, warnings) {
  const mods = GLOBS[slice] || {};
  const keys = orderKeys(Object.keys(mods));
  for (const key of keys) {
    try {
      const mod = await mods[key]();
      if (names.some((n) => typeof mod[n] !== 'undefined')) return { mod, source: key };
    } catch (err) {
      warnings.push(`${slice}: ${key} failed to import (${err && err.message ? err.message : err})`);
    }
  }
  return { mod: null, source: null };
}

export async function loadModules() {
  const warnings = [];
  const status = {};
  const out = {};

  // --- data: merge every data module, fall back per export -------------------------------
  const dataMods = GLOBS.data || {};
  const merged = {};
  const dataSources = {};
  for (const key of orderKeys(Object.keys(dataMods))) {
    try {
      const mod = await dataMods[key]();
      for (const [name, value] of Object.entries(mod)) {
        if (merged[name] === undefined) { merged[name] = value; dataSources[name] = key; }
      }
    } catch (err) {
      warnings.push(`data: ${key} failed to import (${err && err.message ? err.message : err})`);
    }
  }
  const data = {};
  for (const name of ['FIGHTERS', 'STAGES', 'ITEMS', 'TUNING', 'ACTIONS', 'DEFAULT_KEYS', 'DEFAULT_PAD']) {
    if (merged[name] !== undefined) { data[name] = merged[name]; status['data.' + name] = 'real'; }
    else { data[name] = fallbackData[name]; status['data.' + name] = 'fallback'; }
  }
  out.data = data;

  // --- simulation ------------------------------------------------------------------------
  const sim = await resolveSlice('sim', ['createMatch', 'step'], warnings);
  const simMod = sim.mod || fallbackSim;
  status.sim = sim.mod ? 'real' : 'fallback';
  out.sim = {
    TICK_HZ: simMod.TICK_HZ ?? 60,
    DT: simMod.DT ?? 1 / 60,
    createMatch: simMod.createMatch,
    step: simMod.step,
    snapshot: simMod.snapshot,
    restore: simMod.restore,
    stateHash: simMod.stateHash,
    NO_INPUT: simMod.NO_INPUT,
    makeInput: simMod.makeInput,
    source: sim.source,
  };

  // --- bots ------------------------------------------------------------------------------
  let createBot = null;
  let botSource = null;
  if (sim.mod && typeof sim.mod.createBot === 'function') { createBot = sim.mod.createBot; botSource = sim.source; }
  else {
    const bots = await resolveSlice('bots', ['createBot'], warnings);
    if (bots.mod) { createBot = bots.mod.createBot; botSource = bots.source; }
  }
  if (!createBot) { createBot = fallbackCreateBot; botSource = null; }
  status.bots = botSource ? 'real' : 'fallback';
  out.createBot = createBot;

  // --- client views ----------------------------------------------------------------------
  // [slice, required names (fall back when missing), optional extras (copied when present)]
  const views = [
    ['stages', ['buildStage'], ['STAGE_BUILDER_IDS'], { buildStage: fallbackBuildStage }],
    ['fighters', ['buildFighter', 'poseFor'], ['registerFighterData', 'signatureMotion', 'applySignature', 'FIGHTER_IDS', 'POSES'], { buildFighter: fallbackBuildFighter, poseFor: fallbackPoseFor }],
    ['fx', ['createFx'], ['stats'], { createFx: fallbackCreateFx }],
    ['camera', ['createCamera'], [], { createCamera: fallbackCreateCamera }],
    ['hud', ['createHud'], [], { createHud: fallbackCreateHud }],
    ['ui', ['createUi'], [], { createUi: fallbackCreateUi }],
    ['input', ['createInput'], ['pollUi', 'resetBindings', 'windows'], { createInput: fallbackCreateInput }],
    ['audio', ['createAudio'], ['setBounds', 'setListener', 'whenReady', 'isUnlocked', 'cueNames', 'trackIds'], { createAudio: fallbackCreateAudio }],
  ];
  for (const [slice, names, optional, fallbacks] of views) {
    const found = await resolveSlice(slice, names, warnings);
    status[slice] = found.mod ? 'real' : 'fallback';
    for (const name of names) {
      const fn = found.mod && typeof found.mod[name] === 'function' ? found.mod[name] : fallbacks[name];
      out[name] = fn;
      if (found.mod && typeof found.mod[name] !== 'function') {
        status[slice + '.' + name] = 'fallback';
        warnings.push(`${slice}: ${found.source} does not export ${name}(); using the fallback`);
      }
    }
    if (found.mod) {
      for (const name of optional) {
        if (typeof found.mod[name] !== 'undefined') out[name] = found.mod[name];
      }
    }
    out[slice + 'Source'] = found.source;
  }

  // --- net client (optional; absent means "online unavailable") ---------------------------
  const net = await resolveSlice('net', ['createNetClient'], warnings);
  out.createNetClient = net.mod ? net.mod.createNetClient : null;
  status.net = net.mod ? 'real' : 'absent';
  out.netSource = net.source;

  out.status = status;
  out.warnings = warnings;
  out.fallbackSources = {
    sim: 'app/fallbacks/sim.js', bots: 'app/fallbacks/bots.js', data: 'app/fallbacks/data.js',
    stages: 'app/fallbacks/stage.js', fighters: 'app/fallbacks/fighter.js', fx: 'app/fallbacks/fx.js',
    camera: 'app/fallbacks/camera.js', hud: 'app/fallbacks/hud.js', ui: 'app/fallbacks/ui.js',
    input: 'app/fallbacks/input.js', audio: 'app/fallbacks/audio.js',
  };
  return out;
}
