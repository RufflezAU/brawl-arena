// Input tap latching. The simulation reads edges; a tap that starts and ends between two
// simulation ticks must still register exactly once.
//
// `poll()` runs once per rendered frame and ORs every edge it can see into a latch.
// `consume()` runs once per simulation tick, returns the full InputFrame and clears the latch,
// so an edge belongs to exactly one tick however many ticks a frame runs.

const clamp = (v) => (v < -1 ? -1 : v > 1 ? 1 : v);

export function createInputLatch(input, NO_INPUT) {
  const latch = { jump: false, attack: false, special: false, specialReleased: false };
  let held = { jump: false, attack: false, special: false };
  let axes = { mx: 0, my: 0 };
  let raw = NO_INPUT;

  function poll() {
    raw = (input && input.poll ? input.poll() : null) || NO_INPUT;
    axes.mx = clamp(Number(raw.mx) || 0);
    axes.my = clamp(Number(raw.my) || 0);
    for (const key of ['jump', 'attack', 'special']) {
      const now = !!raw[key];
      if (raw[key + 'Pressed']) latch[key] = true;
      else if (now && !held[key]) latch[key] = true;
      held[key] = now;
    }
    if (raw.specialReleased) latch.specialReleased = true;
    else if (!raw.special && held.special) latch.specialReleased = true;
  }

  function consume() {
    const frame = {
      mx: axes.mx,
      my: axes.my,
      jump: !!raw.jump,
      attack: !!raw.attack,
      special: !!raw.special,
      jumpPressed: latch.jump,
      attackPressed: latch.attack,
      specialPressed: latch.special,
      specialReleased: latch.specialReleased,
    };
    latch.jump = latch.attack = latch.special = latch.specialReleased = false;
    return frame;
  }

  function reset() {
    latch.jump = latch.attack = latch.special = latch.specialReleased = false;
    held = { jump: false, attack: false, special: false };
    axes = { mx: 0, my: 0 };
    raw = NO_INPUT;
    if (input && input.reset) input.reset();
  }

  return { poll, consume, reset, get raw() { return raw; } };
}
