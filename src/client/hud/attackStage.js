// Attack-stage and collision-box maths, derived from the same data the
// simulation collides with (`src/sim/data/fighters.js`, `stages.js`).
//
// Conventions (matching docs/CONTRACT.md: x right, y up, world units):
//   - a fighter's (x, y) is the centre of its feet;
//   - `body: { w, h, cx, cy }` is the hurt volume centred at (x + cx, y + cy)
//     (`body: { x, y, w, h }` as a min-corner rect is honoured when present);
//   - a hitbox `{ from, to, x, y, w, h }` is a rect relative to the fighter
//     origin, mirrored across the fighter's x when facing left;
//   - `move.startup / active / recovery` are tick counts and `hitboxes[].from /
//     to` are tick windows counted from the start of the move, with `to`
//     EXCLUSIVE (`{ from: 4, to: 10 }` is live on ticks 4..9, which is exactly
//     `active: 6`).
// The overlay reads these values and never re-derives collision, so what it
// draws is what the simulation tests.

import { clamp, num } from './theme.js';

const ALIAS = {
  attack: 'forward',
  neutral: 'forward',
  f: 'forward',
  fwd: 'forward',
  u: 'up',
  d: 'down',
  sp: 'special',
  charge: 'special',
  smash: 'forward',
};

/** Pick the move a slot is currently performing, or null. */
export function resolveMove(fighter, slot) {
  if (!fighter || !slot) return null;
  const action = slot.action;
  if (typeof action !== 'string' || action === '' || action === 'idle' || action === 'none') return null;
  const moves = fighter.moves;
  if (!moves) return null;
  const itemMoves = fighter.itemMoves || moves.itemMoves || null;
  const candidates = [];
  if (slot.heldItem) {
    const im = itemMoves && itemMoves[slot.heldItem];
    if (im) candidates.push(im[action]);
    candidates.push(moves[`${slot.heldItem}_${action}`]);
    if (moves[slot.heldItem]) candidates.push(moves[slot.heldItem][action]);
  }
  candidates.push(moves[action]);
  const alias = ALIAS[action];
  if (alias) candidates.push(moves[alias]);
  for (const m of candidates) {
    if (m && (m.startup != null || m.recovery != null || Array.isArray(m.hitboxes))) return m;
  }
  return null;
}

/**
 * Tick window covered by a move's hitboxes, or null when it has none.
 * `to` is EXCLUSIVE (simcore's convention, and `toExclusive: true` in the
 * data): `{ from: 4, to: 10 }` is live on ticks 4..9.
 */
export function hitboxWindow(move) {
  const hb = move && Array.isArray(move.hitboxes) ? move.hitboxes : null;
  if (!hb || hb.length === 0) return null;
  let from = Infinity;
  let to = -Infinity;
  for (const h of hb) {
    from = Math.min(from, num(h.from, 0));
    to = Math.max(to, num(h.to, num(h.from, 0)));
  }
  return { from, to, exclusive: true };
}

/** True while `tick` falls inside a hitbox window (`to` exclusive). */
export function hitboxLive(hb, tick) {
  const from = num(hb.from, 0);
  const to = num(hb.to, from);
  return hb.toExclusive === false ? tick >= from && tick <= to : tick >= from && tick < to;
}

/**
 * Which stage of an attack a tick falls in.
 *
 * The hitbox windows are authoritative for the active window: the overlay shows
 * the move as live from the tick the first hitbox opens until the last one
 * closes, so the bar can never disagree with what the simulation tests. When
 * `actionTotal` is supplied (the simulation's own action length) the recovery
 * segment is derived from it, so the bar spans the real action.
 */
export function stageOf(move, tick, actionTotal) {
  if (!move) return null;
  const win = hitboxWindow(move);
  let startup = Math.max(0, Math.round(num(move.startup, 0)));
  let active = move.active == null ? 0 : Math.max(0, Math.round(num(move.active, 0)));
  if (win) {
    startup = Math.max(0, Math.round(win.from));
    active = Math.max(0, Math.round(win.to - win.from));
  }
  let recovery = Math.max(0, Math.round(num(move.recovery, 0)));
  let total = startup + active + recovery;
  const given = Math.round(num(actionTotal, 0));
  if (given > 0) {
    total = given;
    recovery = Math.max(0, total - startup - active);
  }
  if (total <= 0) return null;
  const t = clamp(Math.round(num(tick, 0)), 0, total - 1);
  const stage = t < startup ? 'startup' : t < startup + active ? 'active' : 'recovery';
  return { stage, t, startup, active, recovery, total };
}

/** Hitboxes live on this tick, in move-tick space (`to` exclusive). */
export function activeHitboxes(move, tick) {
  const hb = move && Array.isArray(move.hitboxes) ? move.hitboxes : [];
  const out = [];
  for (const h of hb) {
    if (hitboxLive(h, tick)) out.push(h);
  }
  return out;
}

/** World rect of a hitbox for a fighter at (x, y) facing `facing`. */
export function hitboxRect(slot, hb) {
  const facing = num(slot.facing, 1) < 0 ? -1 : 1;
  const w = num(hb.w, 0);
  const h = num(hb.h, 0);
  const ox = num(hb.x, 0);
  const oy = num(hb.y, 0);
  const left = facing >= 0 ? num(slot.x) + ox : num(slot.x) - ox - w;
  return { left, bottom: num(slot.y) + oy, right: left + w, top: num(slot.y) + oy + h };
}

/**
 * World rect of a fighter's hurtbox.
 * `body: { w, h, cx, cy }` is the volume centred at (x + cx, y + cy) that the
 * simulation tests; `body: { x, y, w, h }` (min corner) is also accepted.
 */
export function hurtboxRect(fighter, slot) {
  const body = (fighter && fighter.body) || {};
  const w = num(body.w, 72);
  const h = num(body.h, 76);
  const fx = num(slot.x);
  const fy = num(slot.y);
  if (body.cx != null || body.cy != null) {
    const cx = fx + num(body.cx, 0);
    const cy = fy + num(body.cy, h / 2);
    return { left: cx - w / 2, bottom: cy - h / 2, right: cx + w / 2, top: cy + h / 2 };
  }
  const ox = num(body.x, -w / 2);
  const oy = num(body.y, 0);
  return { left: fx + ox, bottom: fy + oy, right: fx + ox + w, top: fy + oy + h };
}

/** Height of the drawn silhouette above the feet, for marker anchoring. */
export function artHeight(fighter) {
  const art = fighter && fighter.art;
  if (art && art.h != null) return num(art.h, 48);
  const body = (fighter && fighter.body) || {};
  return num(body.h, 48);
}

/** Stage blast rectangle, or null when the stage data is missing. */
export function blastRect(stage) {
  const b = stage && stage.blast;
  if (!b) return null;
  return { left: num(b.left), right: num(b.right), top: num(b.top), bottom: num(b.bottom) };
}
