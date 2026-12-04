// Bridge between `net`'s client events and the event names `ui` subscribes to, plus a
// normalised `state()` for `ui`'s `readNet`. Neither module owns this join, so shell does.
//
// `ui` listens for 'state' | 'status' | 'room' | 'players' | 'update' | 'snapshot' | 'open' |
// 'close' | 'error' | 'ready'; `net` emits 'welcome' | 'room_state' | 'joined' | 'left' |
// 'match_start' | 'match_end' | 'snap' | 'events' | 'resync' | 'error' | 'close' |
// 'reconnect_failed'. Every real event fires every legacy name, which is what `ui` wants: any
// change rebuilds the room screen from a fresh `state()`.

const UI_EVENTS = ['state', 'status', 'room', 'players', 'update', 'snapshot', 'open', 'close', 'error', 'ready'];
const REAL_EVENTS = [
  'welcome', 'room_state', 'joined', 'left', 'match_start', 'match_end',
  'snap', 'events', 'resync', 'error', 'close', 'reconnect_failed',
];

export function bridgeNet(net) {
  const legacy = new Map();
  const bridge = Object.create(net);

  bridge.on = (event, fn) => {
    if (!UI_EVENTS.includes(event)) return net.on(event, fn);
    if (!legacy.has(event)) legacy.set(event, new Set());
    legacy.get(event).add(fn);
    return () => { const set = legacy.get(event); if (set) set.delete(fn); };
  };

  bridge.off = (event, fn) => {
    const set = legacy.get(event);
    if (set) { set.delete(fn); return; }
    if (net.off) net.off(event, fn);
  };

  for (const ev of REAL_EVENTS) {
    net.on(ev, (payload) => {
      for (const set of legacy.values()) {
        for (const fn of set) {
          try { fn(payload); } catch (err) { console.warn('[shell] net bridge listener failed', err); }
        }
      }
    });
  }

  bridge.state = () => {
    const st = net.state();
    const room = st.room || {};
    const players = (room.players || st.players || []).map((p) => ({
      ...p,
      isLocal: p.id === st.clientId || !!p.isLocal,
      isHost: p.id === st.hostId || !!p.isHost,
    }));
    const code = room.code ?? st.roomCode ?? null;
    return {
      ...st,
      players,
      code,
      url: code && typeof location !== 'undefined' ? `${location.origin}${location.pathname}?room=${code}` : null,
      capacity: room.maxPlayers ?? 8,
      error: st.lastError ? st.lastError.message : null,
      ping: st.rttMs ?? null,
    };
  };

  return bridge;
}
