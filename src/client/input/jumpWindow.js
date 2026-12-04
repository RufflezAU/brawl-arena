// Jump-press bookkeeping helpers. Pure: no DOM, no state, safe to import from the
// simulation plane if `simcore` wants the same window arithmetic.
//
// The input module never decides whether a jump happens. It only reports, per frame:
//   frame.jumpPressed  — a jump press edge landed on this tick
//   frame.jumpSeq      — counter incremented once per jump press
//   frame.jumpAge      — ticks since the most recent jump press (0 on the press tick, -1 if none)
// so `simcore` can apply the jump buffer and the late-jump grace window itself and
// consume a press exactly once by remembering the `jumpSeq` it last used.

/** True while a jump press is still inside the buffer window (press not yet consumed). */
export function jumpBuffered(frame, bufferTicks) {
  if (!frame) return false;
  if (frame.jumpPressed) return true;
  return frame.jumpAge >= 0 && frame.jumpAge <= bufferTicks;
}

/** True when this frame's most recent jump press has not been consumed yet. */
export function jumpFresh(frame, consumedSeq) {
  return !!frame && frame.jumpSeq !== consumedSeq;
}

/**
 * True when a jump pressed just after leaving the ground may still be treated as the
 * ground jump. `ticksAirborne` is how many ticks the fighter has been off the ground.
 * A press older than the grace window, or a fighter airborne longer than it, is closed.
 */
export function lateJumpGraceOpen(frame, ticksAirborne, graceTicks) {
  if (!frame || frame.jumpAge < 0) return false;
  if (ticksAirborne < 0 || ticksAirborne > graceTicks) return false;
  return frame.jumpAge <= graceTicks;
}

/** Same window arithmetic for attack presses, which the prompt also wants buffered. */
export function attackBuffered(frame, bufferTicks) {
  if (!frame) return false;
  if (frame.attackPressed) return true;
  return frame.attackAge >= 0 && frame.attackAge <= bufferTicks;
}
