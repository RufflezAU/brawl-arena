// Shared harness for the simulation tests: builds matches, drives them tick by tick, records
// inputs and hashes for replay checks, and sets up scenarios by writing contract-shaped state.
//
// Nothing here implements game rules; it only drives `src/sim/index.js`.

import {
  createMatch,
  createBot,
  step,
  snapshot,
  restore,
  stateHash,
  NO_INPUT,
  makeInput,
  TICK_HZ,
  DT,
} from '../../src/sim/index.js';
import { STAGES, STAGE_IDS } from '../../src/sim/data/stages.js';
import { FIGHTERS, FIGHTER_IDS } from '../../src/sim/data/fighters.js';
import { TUNING } from '../../src/sim/data/tuning.js';
import { ITEMS } from '../../src/sim/data/items.js';
import { latcher } from './inputs.mjs';

export { createMatch, createBot, step, snapshot, restore, stateHash, NO_INPUT, makeInput, TICK_HZ, DT };
export { STAGES, STAGE_IDS, FIGHTERS, FIGHTER_IDS, TUNING, ITEMS };

/** Default four-slot roster used by most tests. */
export const ROSTER = ['blaze', 'bruno', 'zip', 'mystic'];

const IDLE_HELD = Object.freeze({ mx: 0, my: 0, jump: false, attack: false, special: false });

/**
 * Build a match. `slots` entries are `{fighterId, kind}`; kind defaults to 'human' so tests own
 * every input (the simulation never runs bots itself — see simcore's convention post).
 */
export function match({
  seed = 20261204,
  stageId = 'plains',
  stocks = 3,
  startHealth = 100,
  fighters = ROSTER,
  kinds,
  slots,
} = {}) {
  const list = slots ?? fighters.map((fighterId, i) => ({ fighterId, kind: (kinds && kinds[i]) || 'human' }));
  return createMatch({ seed, stageId, rules: { stocks, startHealth }, slots: list });
}

/** Step with neutral input until the fight phase starts; returns how many ticks that took. */
export function startFight(state, maxTicks = 600) {
  for (let i = 0; i < maxTicks; i++) {
    if (state.phase === 'fight') return i;
    step(state, []);
    state.events.length = 0;
  }
  throw new Error(`phase stayed '${state.phase}' for ${maxTicks} ticks`);
}

/** Collect every event the match emits, tagged with the index of the `step` call it came from. */
export function drain(state, into, stepIndex) {
  for (const e of state.events) into.push({ ...e, step: stepIndex });
  state.events.length = 0;
}

/**
 * Drive a match for `ticks` ticks. `input(stepIndex, slotIndex)` returns the InputFrame for a slot
 * (stepIndex counts the `step` calls made by this call, from 0), or undefined for neutral. Returns
 * `{events, hashes, inputs}`; `inputs[stepIndex][slot]` is the frame that was passed, so the run
 * can be replayed verbatim. Events carry `step`, the index of the call that emitted them, which is
 * what timing assertions use (it does not depend on how `step` numbers its ticks).
 */
export function drive(state, ticks, input, { recordHash = true } = {}) {
  const events = [];
  const hashes = [];
  const inputs = [];
  for (let t = 0; t < ticks; t++) {
    const frames = [];
    for (let s = 0; s < state.slots.length; s++) {
      const f = input ? input(t, s) : undefined;
      frames.push(f ?? NO_INPUT);
    }
    inputs.push(frames);
    step(state, frames);
    drain(state, events, t);
    if (recordHash) hashes.push(stateHash(state));
  }
  return { events, hashes, inputs };
}

/** Replay recorded frames (as produced by `drive`) into a fresh match and return the same shape. */
export function replay(state, recorded) {
  return drive(state, recorded.length, (stepIndex, slot) => recorded[stepIndex][slot]);
}

/** Hold `held` for `ticks` steps on one slot; every other slot stays neutral. */
export function runHeld(state, held, ticks, slot = 0) {
  const latch = latcher();
  const frames = Array.from({ length: ticks }, () => latch(held));
  return drive(state, ticks, (i, s) => (s === slot ? frames[i] : undefined));
}

/**
 * Press and release `held` on alternate steps, so every other step is a fresh press edge. Used to
 * prove that repeated presses cannot grant more than the rules allow.
 */
export function mash(state, held, ticks, slot = 0) {
  const latch = latcher();
  const frames = [];
  for (let i = 0; i < ticks; i++) frames.push(latch(i % 2 === 0 ? held : IDLE_HELD));
  return drive(state, ticks, (i, s) => (s === slot ? frames[i] : undefined));
}

/**
 * One `drive` call: hold `held` for `holdTicks` steps on one slot, then idle for `idleTicks`
 * steps. Events come back with `step` indices relative to the press, so timings read straight off
 * them.
 */
export function press(state, held, holdTicks = 1, idleTicks = 0, slot = 0) {
  const latch = latcher();
  const pressed = Array.from({ length: holdTicks }, () => latch(held));
  const idle = latch(IDLE_HELD);
  return drive(state, holdTicks + idleTicks, (i, s) => (s !== slot ? undefined : i < holdTicks ? pressed[i] : idle));
}

/** Events of one type. */
export const of = (events, type) => events.filter((e) => e.type === type);

/** The first event of one type, or undefined. */
export const first = (events, type) => events.find((e) => e.type === type);

/** Put a slot somewhere exact, standing still, with every timer cleared. */
export function place(state, slotIndex, { x, y, vx = 0, vy = 0, facing = 1, onGround = true, clearInvuln = true } = {}) {
  const s = state.slots[slotIndex];
  s.x = x;
  s.y = y;
  s.vx = vx;
  s.vy = vy;
  s.facing = facing;
  s.onGround = onGround;
  if (clearInvuln) s.invulnTicks = 0;
  s.respawnTicks = 0;
  s.hitstunTicks = 0;
  s.hitstopTicks = 0;
  s.action = onGround ? 'idle' : 'fall';
  s.actionTick = 0;
  s.actionTotal = 0;
  // The simulation counts `jumpsLeft` down from `maxJumps` (2) while grounded. A fighter placed
  // in mid-air is set up as if it had already spent the ground jump and its grace window.
  const maxJumps = FIGHTERS[s.fighterId].stats.maxJumps;
  s.jumpsLeft = onGround ? maxJumps : maxJumps - 1;
  s.lateJumpTicks = 0;
  s.jumpBufferTicks = 0;
  return s;
}

/** Top surface (y) of a platform by id. */
export function topOf(stageId, platformId) {
  const p = STAGES[stageId].platforms.find((q) => q.id === platformId);
  if (!p) throw new Error(`no platform '${platformId}' on ${stageId}`);
  return p.y + p.h;
}

/**
 * A thin one-way slab of a stage. Every platform is one-way since coordinator decision #107, so
 * "one-way" no longer identifies a ledge — the slabs are the platforms with `h <= 24`. With no
 * index this is the highest slab, which is what tests park fighters on to clear the ground.
 */
export function slab(stageId, index = -1) {
  const slabs = STAGES[stageId].platforms.filter((p) => p.h <= 24);
  if (!slabs.length) throw new Error(`no slab on ${stageId}`);
  return index < 0 ? slabs[slabs.length - 1] : slabs[index];
}

/** The widest platform of a stage (the one tests stand on by default). */
export function mainPlatform(stageId) {
  const ps = STAGES[stageId].platforms;
  return ps.reduce((a, b) => (b.w > a.w ? b : a), ps[0]);
}

/** Stand a slot on the centre of a platform. */
export function standOn(state, slotIndex, platformId, dx = 0) {
  const p = STAGES[state.stageId].platforms.find((q) => q.id === platformId);
  return place(state, slotIndex, { x: p.x + p.w / 2 + dx, y: p.y + p.h, onGround: true });
}

/** Park every slot on the main platform, standing still. */
export function parkOthers(state, keep = []) {
  const p = mainPlatform(state.stageId);
  state.slots.forEach((s, i) => {
    if (keep.includes(i)) return;
    place(state, i, { x: p.x + p.w / 2, y: p.y + p.h, onGround: true });
  });
}

/** Put every slot on the highest slab, standing still, so the ground is clear. */
export function parkOnTopLedge(state, from = 0) {
  const ledge = slab(state.stageId);
  for (let i = from; i < state.slots.length; i++) {
    place(state, i, { x: ledge.x + ledge.w / 2 + (i - from) * 4, y: ledge.y + ledge.h, onGround: true });
  }
}

/** Give a slot an item directly, as if it had just picked it up. */
export function give(state, slotIndex, kind, uses = ITEMS[kind].uses) {
  const s = state.slots[slotIndex];
  s.heldItem = kind;
  s.itemAmmo = uses;
  return s;
}

/**
 * Inject a field item. Every key the simulation's snapshot reads must be present and of a type
 * `stateHash` accepts, so this fills the whole shape.
 */
export function addItem(state, { kind, x, y, id = state.nextId++, itemState = 'rest', fuseTicks = 0, ammo = ITEMS[kind].uses, age = 0 }) {
  const item = { id, kind, owner: -1, x, y, vx: 0, vy: 0, state: itemState, fuseTicks, ammo, age };
  state.items.push(item);
  return item;
}

/** Rest an item of `kind` on the main platform at x. */
export function restItem(state, kind, x) {
  const main = mainPlatform(state.stageId);
  return addItem(state, { kind, x, y: main.y + main.h + ITEMS[kind].size });
}

/** Inject a projectile with the full authoritative shape. */
export function addProjectile(state, {
  owner, kind = 'special', x, y, vx, vy = 0, life, r,
  id = state.nextId++, damage = 4, kb = 0.7, heavy = false, angle = 21.8, dirX = 1, dirY = 0.4,
}) {
  const p = { id, owner, kind, x, y, vx, vy, life, r, damage, kb, heavy, angle, dirX, dirY };
  state.projectiles.push(p);
  return p;
}

/** True when a slot is inside a platform's walkable span (with the reference's edge pad). */
export function overPlatform(p, x, pad = 8) {
  return x > p.x - pad && x < p.x + p.w + pad;
}
