// Page-side recorder for the two-session online QA run.
//
// Injected into each browser session (it reads `window.__brawl.net`, the shipped client) and used
// to collect what the two sessions actually saw:
//
//   const rec = await import('/tools/capture/online.mjs');   // dev server
//   rec.install();                                            // start counting deduplicated events
//   rec.summary();                                            // counts, samples, client metrics
//
// It only subscribes to the client's own event stream and reads its own metrics; it never sends
// inputs, never touches simulation state and never changes what is rendered.

const app = () => {
  const a = globalThis.__brawl;
  if (!a) throw new Error('window.__brawl is not present — the shell has not booted');
  return a;
};

const state = {
  installed: false,
  counts: {},
  hitTicks: new Map(), // tick -> attackers seen in that tick
  simultaneousHitTicks: [],
  samples: [],
  matchStarts: 0,
  matchEnds: [],
  errors: [],
};

export function install() {
  if (state.installed) return true;
  const net = app().net;
  if (!net || !net.on) throw new Error('this build has no net client');
  net.on('events', (payload) => {
    const list = payload && Array.isArray(payload.ev) ? payload.ev : [];
    for (const e of list) {
      state.counts[e.type] = (state.counts[e.type] ?? 0) + 1;
      if (e.type === 'hit') {
        const set = state.hitTicks.get(e.t) ?? new Set();
        set.add(e.attacker);
        state.hitTicks.set(e.t, set);
        if (set.size > 1) state.simultaneousHitTicks.push({ t: e.t, attackers: [...set] });
      }
      if (e.type === 'pickup' && state.samples.length < 40) {
        state.samples.push({ kind: 'pickup', t: e.t, slot: e.slot, item: e.kind, itemId: e.itemId });
      }
      if (e.type === 'ko' && state.samples.length < 40) {
        state.samples.push({ kind: 'ko', t: e.t, slot: e.slot, cause: e.cause });
      }
      if (e.type === 'match_end') state.matchEnds.push({ t: e.t, winner: e.winner ?? null, draw: !!e.draw });
    }
  });
  net.on('match_start', () => { state.matchStarts++; });
  net.on('error', (e) => { state.errors.push(e && e.code ? e.code : String(e)); });
  state.installed = true;
  return true;
}

export function summary() {
  const a = app();
  const net = a.net;
  const s = net.state();
  const m = s.match || {};
  return {
    clientId: s.clientId,
    roomCode: s.roomCode,
    status: s.status,
    connected: s.connected,
    isHost: s.isHost,
    localSlot: s.localSlot,
    spectator: s.spectator,
    eliminated: s.eliminated,
    spectating: s.spectating,
    rttMs: s.rttMs,
    mode: s.mode,
    phase: s.phase,
    stageId: s.stageId,
    occupancy: s.room ? s.room.occupancy : null,
    players: (s.room ? s.room.players : []).map((p) => ({ id: p.id, name: p.name, ready: p.ready, connected: p.connected, slot: p.slot, stocks: p.stocks, health: p.health, eliminated: p.eliminated })),
    matchSlots: (m.slots || []).map((x) => ({ slot: x.slot, fighterId: x.fighterId, kind: x.kind, playerId: x.playerId })),
    counts: { ...state.counts },
    simultaneousHitTicks: state.simultaneousHitTicks.slice(0, 12),
    simultaneousHitTickCount: state.simultaneousHitTicks.length,
    samples: state.samples,
    matchStarts: state.matchStarts,
    matchEnds: state.matchEnds,
    errors: state.errors,
    metrics: net.metrics ? net.metrics() : null,
    liveSample: a.match && a.match.sample ? {
      tick: a.match.sample.tick,
      slots: a.match.sample.slots.map((x) => ({ slot: x.slot, x: Math.round(x.x), y: Math.round(x.y), stocks: x.stocks, health: Math.round(x.health), eliminated: x.eliminated })),
      items: a.match.sample.items.length,
      projectiles: a.match.sample.projectiles.length,
    } : null,
  };
}

/** What the local player is holding in the rendered sample, for the spectating check. */
export function localView() {
  const a = app();
  const s = a.match && a.match.sample;
  if (!s) return null;
  return { tick: s.tick, phase: s.phase, localSlot: a.net.state().localSlot };
}
