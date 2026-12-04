// A presentation-side replica of the melee hit test, used only to measure disagreement
// between what a client is showing and what the server confirmed.
//
// It follows simcore's stated conventions: a hit lands when the TARGET'S HURTBOX CENTRE
// lies inside the attacker's hitbox rect, and a hitbox is live for
// `from <= actionTick < to`. The clean (zero-latency) run validates this probe against
// the server's own hit events, so the impaired runs can trust it.

const ACTION_TO_MOVE = {
  attack_forward: 'forward',
  attack_up: 'up',
  attack_down: 'down',
};

export function moveIdFor(slot) {
  if (slot.move) return slot.move;
  return ACTION_TO_MOVE[slot.action] || null;
}

function hitboxWorld(attacker, hb) {
  const face = attacker.facing < 0 ? -1 : 1;
  const minX = face > 0 ? attacker.x + hb.x : attacker.x - (hb.x + hb.w);
  return { minX, minY: attacker.y + hb.y, w: hb.w, h: hb.h };
}

/** @returns {boolean} whether `target` would be hit by `attacker`'s current melee frame */
export function wouldHit(attacker, target, fighter, targetFighter) {
  if (!attacker || !target || !fighter) return false;
  const moveId = moveIdFor(attacker);
  if (!moveId) return false;
  const move = fighter.moves && fighter.moves[moveId];
  if (!move || !Array.isArray(move.hitboxes) || !move.hitboxes.length) return false;
  const tick = attacker.actionTick;
  const body = (targetFighter && targetFighter.body) || fighter.body;
  const cx = target.x + (body.cx || 0);
  const cy = target.y + (body.cy || 0);
  if (target.invulnTicks > 0 || target.eliminated || target.respawnTicks > 0) return false;
  for (const hb of move.hitboxes) {
    if (tick < hb.from || tick >= hb.to) continue;
    const r = hitboxWorld(attacker, hb);
    if (cx >= r.minX && cx <= r.minX + r.w && cy >= r.minY && cy <= r.minY + r.h) return true;
  }
  return false;
}
