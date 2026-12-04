// Room server tuning. Everything here is a server-side knob; gameplay rules live in
// src/sim/data/tuning.js and are owned by `data`.

export const DEFAULTS = Object.freeze({
  host: '127.0.0.1',
  port: 8787,

  /** Authoritative simulation rate. */
  tickHz: 60,
  /** Broadcast a snapshot every N ticks (2 -> 30 Hz). Events go out every tick. */
  snapshotEvery: 2,
  /** Bounded catch-up: at most this many ticks per loop iteration before skipping. */
  maxCatchUpTicks: 5,

  maxPlayers: 8,
  stocks: 3,
  startHealth: 100,
  /** Bot skill used for lobby bots and for players replaced after a long disconnect. */
  botLevel: 3,

  /** Outbound queue cap per connection: stop writing above the high-water mark. */
  outHighWaterBytes: 64 * 1024,
  /** Unsent events tolerated before the server forces a resync on that client. */
  maxPendingEvents: 256,
  /** A connection that stays above the high-water mark this long is closed. */
  slowClientTimeoutMs: 3000,
  /** Inputs queued per slot before the oldest are dropped (and reported to the client). */
  maxPendingInputs: 12,

  /** A disconnected player's slot is handed to a bot after this many ticks. */
  disconnectGraceTicks: 60 * 20,
  /** Rooms with nobody connected are deleted after this long. */
  roomIdleTimeoutMs: 5 * 60 * 1000,

  /** Inbound rate limit, messages per second per connection. */
  maxMessagesPerSecond: 400,
  /** Serve this directory over HTTP when it exists (the built browser client). */
  staticDir: null,
});

export function resolveConfig(opts = {}) {
  const cfg = { ...DEFAULTS };
  for (const key of Object.keys(DEFAULTS)) {
    if (opts[key] !== undefined && opts[key] !== null) cfg[key] = opts[key];
  }
  cfg.tickHz = Math.max(10, Math.min(240, cfg.tickHz | 0));
  cfg.snapshotEvery = Math.max(1, cfg.snapshotEvery | 0);
  cfg.maxPlayers = Math.max(2, Math.min(8, cfg.maxPlayers | 0));
  cfg.tickMs = 1000 / cfg.tickHz;
  return cfg;
}
