// Swing arcs: the swept arc of an attack, and the reason the signature sequence reads as
// "the arc stops at contact".
//
// The arc is drawn from the fighter's own action state (which the view model carries:
// action, actionTick, actionTotal, actionStage, move, aim, attackKind) and from the real
// frame data in `data`, so it opens with the windup, sweeps through the active window, and
// — when a `hit` event lands — freezes its leading edge at the contact point for the
// impact pause instead of sweeping past it.
//
// No GPU resources of its own: every segment is an immediate instance in the shared
// additive layer, so an arc costs no draw call and no allocation.
import { FIGHTERS } from '../../../sim/data/fighters.js';
import { SHAPE } from './particles.js';
import { colorOf, clamp } from './util.js';

const MAX_SLOTS = 16;
const SEGMENTS = 12;
const HOLD = 0.5;   // seconds a stopped arc holds at the contact point
const FADE = 0.3;   // tail of that hold, over which it fades out

// The reference's swing arcs (Brawl_Arena_Online.html, drawF): pivot above the feet,
// radius, and the swept range in the facing frame (0 = forward, + = up).
const SWINGS = {
  f: { px: 0, py: 24, r: 40, a0: 1.0, a1: -1.0 },
  u: { px: 0, py: 48, r: 38, a0: 2.4, a1: 0.7 },
  d: { px: 0, py: 4, r: 38, a0: -0.7, a1: -2.4 },
};
const AIM_INDEX = { f: 0, u: 1, d: 2 };

/** A held weapon swings further than a fist, so the arc grows with it. */
function reachScale(s) {
  if (s.attackKind === 'hammer') return 1.28;
  if (s.attackKind === 'bat') return 1.15;
  return 1;
}

const timing = { startup: 0, active: 1 };

function timingFor(fighterId, move, actionTotal) {
  const def = FIGHTERS[fighterId];
  const m = def && def.moves && move ? def.moves[move] : null;
  if (m && Number.isFinite(m.startup) && Number.isFinite(m.active) && m.active > 0) {
    timing.startup = m.startup;
    timing.active = m.active;
  } else {
    // No frame data for this action: split the action the way the reference's arcs do.
    const total = Math.max(3, actionTotal || 16);
    timing.startup = Math.round(total * 0.4);
    timing.active = Math.max(1, Math.round(total * 0.25));
  }
  return timing;
}

function aimOf(s) {
  if (s.action === 'attack_up') return 'u';
  if (s.action === 'attack_down') return 'd';
  if (s.action === 'attack_forward') return 'f';
  const a = s.aim || 'f';
  return a === 'u' || a === 'd' ? a : 'f';
}

function isAttack(action) {
  return action === 'attack_forward' || action === 'attack_up' || action === 'attack_down';
}

export function createArcs({ layer }) {
  const lastAction = new Array(MAX_SLOTS).fill('');
  const lastTick = new Float32Array(MAX_SLOTS);
  const stop = new Uint8Array(MAX_SLOTS);        // a hit stopped this swing
  const stopAngle = new Float32Array(MAX_SLOTS); // leading angle at contact, facing frame
  const stopT = new Float32Array(MAX_SLOTS);     // hold/fade timer
  const holdAngle = new Float32Array(MAX_SLOTS); // end angle kept for the hold
  const holdAim = new Uint8Array(MAX_SLOTS);
  const col = new Float32Array(3);

  /** A hit landed: freeze this attacker's arc at the contact point. */
  function onHit(ev, view) {
    const a = view && view.slots ? view.slots.find((s) => s && s.slot === ev.attacker) : null;
    if (!a) return;
    const i = a.slot | 0;
    if (i < 0 || i >= MAX_SLOTS) return;
    const key = aimOf(a);
    const sw = SWINGS[key];
    const f = a.facing < 0 ? -1 : 1;
    const pvx = a.x + sw.px * f;
    const pvy = a.y + sw.py;
    const dx = (ev.x - pvx) * f;
    const dy = ev.y - pvy;
    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
    let ang = Math.atan2(dy, dx);
    // Keep the contact inside this swing's own sweep so the arc always ends on it.
    const lo = Math.min(sw.a0, sw.a1);
    const hi = Math.max(sw.a0, sw.a1);
    ang = clamp(ang, lo, hi);
    stop[i] = 1;
    stopAngle[i] = ang;
    holdAngle[i] = ang;
    holdAim[i] = AIM_INDEX[key];
    stopT[i] = HOLD;
  }

  function drawArc(s, key, endAngle, alpha, stopped) {
    const sw = SWINGS[key];
    const radius = sw.r * reachScale(s);
    const f = s.facing < 0 ? -1 : 1;
    const pvx = s.x + sw.px * f;
    const pvy = s.y + sw.py;
    const span = endAngle - sw.a0;
    if (Math.abs(span) < 0.02) return;
    colorOf(s.playerColor, col);
    let prevX = 0;
    let prevY = 0;
    for (let k = 0; k <= SEGMENTS; k++) {
      const t = k / SEGMENTS;
      const a = sw.a0 + span * t;
      const x = pvx + Math.cos(a) * radius * f;
      const y = pvy + Math.sin(a) * radius;
      if (k > 0) {
        const len = Math.hypot(x - prevX, y - prevY);
        if (len > 0.5) {
          // Tapered swoosh: thin at the tail, heavy at the leading edge, with the
          // reference's white core over the player colour so it reads over a bright hit.
          const width = 4 + 9 * t;
          const a2 = alpha * (0.3 + 0.7 * t);
          const rot = Math.atan2(y - prevY, x - prevX);
          layer.immediate(
            (prevX + x) / 2, (prevY + y) / 2, len + width * 0.6, width, rot,
            col[0] + (stopped ? 0.35 * t : 0), col[1] + (stopped ? 0.35 * t : 0), col[2] + (stopped ? 0.35 * t : 0),
            a2, SHAPE.STREAK,
          );
          layer.immediate(
            (prevX + x) / 2, (prevY + y) / 2, len + width * 0.4, width * 0.42, rot,
            1, 1, 1, a2 * 0.85, SHAPE.STREAK,
          );
        }
      }
      prevX = x;
      prevY = y;
    }
    // Leading cap: where the swing is right now, or where it stopped.
    const a = endAngle;
    const hx = pvx + Math.cos(a) * radius * f;
    const hy = pvy + Math.sin(a) * radius;
    const cap = stopped ? 26 : 16;
    layer.immediate(hx, hy, cap, cap, 0, 1, 1, 1, alpha * (stopped ? 0.95 : 0.7), SHAPE.SOFT);
  }

  /**
   * @param view   the view model
   * @param dt     presentation seconds for this frame (0 while the impact pause holds)
   */
  function draw(view, dt) {
    const slots = view && view.slots;
    if (!slots) return;
    for (let si = 0; si < slots.length; si++) {
      const s = slots[si];
      if (!s) continue;
      const i = s.slot | 0;
      if (i < 0 || i >= MAX_SLOTS) continue;
      const attacking = isAttack(s.action);
      const restarted = attacking && (s.action !== lastAction[i] || (s.actionTick ?? 0) < lastTick[i]);
      if (restarted) {
        stop[i] = 0;
        stopT[i] = 0;
      }
      lastAction[i] = s.action;
      lastTick[i] = s.actionTick ?? 0;

      if (stopT[i] > 0) {
        stopT[i] -= dt;
        if (stopT[i] <= 0) {
          stop[i] = 0;
          stopT[i] = 0;
        }
      }

      if (attacking) {
        const key = aimOf(s);
        const tm = timingFor(s.fighterId, s.move, s.actionTotal);
        const tick = s.actionTick ?? 0;
        let q;
        if (tick < tm.startup) {
          // Windup: the arc only starts to show, so anticipation stays readable.
          q = 0.3 * (tick / Math.max(1, tm.startup));
        } else {
          q = 0.3 + 0.7 * clamp((tick - tm.startup + 1) / tm.active, 0, 1);
        }
        const sw = SWINGS[key];
        let end = sw.a0 + (sw.a1 - sw.a0) * q;
        let alpha = 0.32 + 0.5 * q;
        if (stop[i]) {
          // The swing connected: the arc ends at the contact point and holds there.
          end = stopAngle[i];
          alpha = 1;
        }
        holdAngle[i] = end;
        holdAim[i] = AIM_INDEX[key];
        drawArc(s, key, end, alpha, stop[i] === 1);
      } else if (stop[i] && stopT[i] > 0) {
        // The action moved on (hitstun, recovery) but the stopped arc is still holding.
        const key = holdAim[i] === 1 ? 'u' : holdAim[i] === 2 ? 'd' : 'f';
        const alpha = clamp(stopT[i] / FADE, 0, 1);
        if (alpha > 0.01) drawArc(s, key, holdAngle[i], alpha, true);
      }
    }
  }

  function clear() {
    stop.fill(0);
    stopT.fill(0);
    lastAction.fill('');
    lastTick.fill(0);
  }

  return { onHit, draw, clear };
}
