// Client-side estimate of server time, from ping/pong round trips.
//
// Only used for presentation: choosing which two snapshots to interpolate between and
// when to ask for a resync. Nothing here feeds back into simulation state.

const MAX_SAMPLES = 8;

export class ServerClock {
  /** @param {() => number} now monotonic milliseconds */
  constructor(now) {
    this.now = now;
    /** serverTime - clientTime, in ms */
    this.offset = null;
    this.rttMs = 0;
    this.samples = [];
    this.tickBase = null; // { ts, tick } from the newest snapshot
    this.tickMs = 1000 / 60;
  }

  /** A pong carries our own send time, so the round trip is exact. */
  onPong(cts, sts) {
    const t1 = this.now();
    const rtt = t1 - cts;
    if (!(rtt >= 0) || rtt > 5000) return;
    const offset = sts - (cts + rtt / 2);
    this.samples.push({ rtt, offset });
    if (this.samples.length > MAX_SAMPLES) this.samples.shift();
    const rtts = this.samples.map((s) => s.rtt).sort((a, b) => a - b);
    const offs = this.samples.map((s) => s.offset).sort((a, b) => a - b);
    this.rttMs = rtts[rtts.length >> 1];
    this.offset = offs[offs.length >> 1];
  }

  /** Snapshots give a one-way sample; use it only until a pong arrives. */
  onSnapshot(ts, tick, tickMs) {
    if (tickMs) this.tickMs = tickMs;
    this.tickBase = { ts, tick };
    if (this.offset === null) this.offset = ts - this.now();
  }

  /** Forget everything: after a reconnect or a long hidden tab the estimate is stale. */
  reset() {
    this.offset = null;
    this.rttMs = 0;
    this.samples.length = 0;
    this.tickBase = null;
  }

  serverTime(clientNow = this.now()) {
    return clientNow + (this.offset ?? 0);
  }

  /** Server tick to render right now, before subtracting the interpolation delay. */
  tickNow() {
    if (!this.tickBase) return 0;
    return this.tickBase.tick + (this.serverTime() - this.tickBase.ts) / this.tickMs;
  }

  /** Interpolation delay in ticks: one-way latency plus a jitter margin, clamped. */
  interpDelayTicks(marginMs = 25) {
    const oneWay = this.rttMs / 2;
    const raw = Math.ceil((oneWay + marginMs) / this.tickMs);
    return raw < 2 ? 2 : raw > 12 ? 12 : raw;
  }
}
