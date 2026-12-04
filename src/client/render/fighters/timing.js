// Move timing used to place pose keys on the same boundaries as the collision windows.
//
// The simulation owns the authoritative frame data (`src/sim/data/fighters.js`) and
// exposes it per slot as `move`, `actionStage`, `actionTick` and `actionTotal`.
// `registerFighterData` swaps these fallbacks for the real numbers; until then the
// fallbacks are the reference prototype's (startup 4, active 6, recovery 6).
const FALLBACK = {
  body: { w: 30, h: 46 },
  moves: {
    forward: { startup: 4, active: 6, recovery: 6 },
    up: { startup: 4, active: 6, recovery: 6 },
    down: { startup: 4, active: 6, recovery: 6 },
    special: { startup: 0, active: 0, recovery: 14 },
  },
};

// Drawn silhouette sizes (`FIGHTERS[id].art`), used until data is registered.
// Heights include the identity feature: flame crest, horns, hat tip.
const ART = {
  blaze: { w: 32, h: 69 },
  bruno: { w: 36, h: 60 },
  zip: { w: 32, h: 48 },
  mystic: { w: 44, h: 80 },
};

let data = null;

/** Point the rigs at the authoritative frame data (`FIGHTERS` from sim/data). */
export function registerFighterData(fighters) {
  data = fighters || null;
}

function entry(fighterId, move) {
  const f = data && data[fighterId];
  const m = f && f.moves && f.moves[move];
  if (m && m.startup != null && m.active != null && m.recovery != null) return m;
  return FALLBACK.moves[move] || FALLBACK.moves.forward;
}

/**
 * Phase boundaries in ticks for one move.
 * `total` (the sim's actionTotal) wins for the overall length; startup and active
 * come from the data, with recovery taking whatever is left.
 */
export function moveTiming(fighterId, move, total) {
  const src = entry(fighterId, move);
  const dTotal = src.startup + src.active + src.recovery;
  const t = total > 0 ? total : dTotal;
  if (t === dTotal) {
    return { startup: src.startup, active: src.active, recovery: src.recovery, total: t };
  }
  const k = t / dTotal;
  const startup = Math.max(1, Math.round(src.startup * k));
  const active = Math.max(1, Math.round(src.active * k));
  return { startup, active, recovery: Math.max(1, t - startup - active), total: t };
}

/** Drawn silhouette rect the rig is scaled to (feet at the origin, y up). */
export function artSize(fighterId) {
  const f = data && data[fighterId];
  if (f && f.art && f.art.h > 0) return { w: f.art.w, h: f.art.h };
  return ART[fighterId] || ART.blaze;
}
