// Bounded snapshot buffer plus the interpolation used for everything the client does
// not predict: remote fighters, projectiles and items.
//
// The buffer holds a fixed number of recent authoritative snapshots. Rendering picks
// the two that bracket the render tick and blends the continuous fields; discrete
// fields (action, stocks, held item) come from the older one so a state change is
// never blended into a half-value.

const LERP_FIELDS = ['x', 'y', 'vx', 'vy'];

export class SnapshotBuffer {
  constructor(capacity = 32) {
    this.capacity = capacity;
    /** @type {Array<{tick:number, snap:any, recv:number}>} oldest first */
    this.items = [];
  }

  get length() {
    return this.items.length;
  }

  clear() {
    this.items.length = 0;
  }

  push(snap, recv) {
    const items = this.items;
    const last = items[items.length - 1];
    if (last && snap.tick <= last.tick) {
      if (snap.tick === last.tick) {
        items[items.length - 1] = { tick: snap.tick, snap, recv };
        return;
      }
      // Out-of-order arrival cannot happen on one TCP stream; drop it rather than sort.
      return;
    }
    items.push({ tick: snap.tick, snap, recv });
    while (items.length > this.capacity) items.shift();
  }

  latest() {
    const last = this.items[this.items.length - 1];
    return last ? last.snap : null;
  }

  latestEntry() {
    return this.items[this.items.length - 1] || null;
  }

  /**
   * @returns {{a:any,b:any,alpha:number}|null} the pair bracketing `renderTick`.
   *          Falls back to the newest snapshot when the buffer does not reach that far.
   */
  sample(renderTick) {
    const items = this.items;
    if (!items.length) return null;
    if (renderTick >= items[items.length - 1].tick) {
      const snap = items[items.length - 1].snap;
      return { a: snap, b: null, alpha: 0, extrapolated: true };
    }
    if (renderTick <= items[0].tick) {
      const snap = items[0].snap;
      return { a: snap, b: null, alpha: 0, extrapolated: false };
    }
    // Linear scan from the end: the render tick is always close to the newest snapshot.
    for (let i = items.length - 1; i > 0; i--) {
      const hi = items[i];
      const lo = items[i - 1];
      if (renderTick >= lo.tick && renderTick <= hi.tick) {
        const span = hi.tick - lo.tick;
        return { a: lo.snap, b: hi.snap, alpha: span > 0 ? (renderTick - lo.tick) / span : 0, extrapolated: false };
      }
    }
    const snap = items[items.length - 1].snap;
    return { a: snap, b: null, alpha: 0, extrapolated: true };
  }
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/** Blend one fighter slot between two snapshots. */
export function interpolateSlot(a, b, alpha) {
  if (!a) return null;
  if (!b || alpha <= 0) return { ...a };
  const out = { ...a };
  for (const f of LERP_FIELDS) {
    const av = a[f];
    const bv = b[f];
    if (typeof av === 'number' && typeof bv === 'number') out[f] = lerp(av, bv, alpha);
  }
  // An action that continues across both snapshots advances smoothly; a change snaps.
  if (a.action === b.action && typeof a.actionTick === 'number' && typeof b.actionTick === 'number') {
    out.actionTick = lerp(a.actionTick, b.actionTick, alpha);
  }
  return out;
}

/** Blend a list of entities (projectiles, items) matched by `id`. */
export function interpolateList(aList, bList, alpha, idKey = 'id') {
  const a = aList || [];
  if (!bList || alpha <= 0) return a.map((e) => ({ ...e }));
  const byId = new Map();
  for (const e of bList) byId.set(e[idKey], e);
  const out = [];
  for (const e of a) {
    const b = byId.get(e[idKey]);
    if (!b) {
      out.push({ ...e });
      continue;
    }
    const merged = { ...e };
    for (const f of LERP_FIELDS) {
      if (typeof e[f] === 'number' && typeof b[f] === 'number') merged[f] = lerp(e[f], b[f], alpha);
    }
    out.push(merged);
  }
  return out;
}
