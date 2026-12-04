// Two impairment models, both seeded and repeatable.
//
// 1. `createDelayedSocket` — message-level delay. Every WebSocket message is delayed
//    independently, so jitter can reorder messages and "loss" can drop a snapshot or an
//    input frame outright. This is the predictable-replay model: it is cheap, exactly
//    reproducible from a seed, and it isolates prediction/reconciliation behaviour.
//    It is NOT what TCP does.
//
// 2. `createPacketProxy` — packet-level impairment on a real TCP relay. Client bytes are
//    cut into segments; a lost segment is retransmitted after an RTO and, because TCP
//    delivers in order, every later segment waits behind it. That head-of-line blocking
//    is what a WebSocket actually experiences, and it is what the harness must observe to
//    claim anything about ordered delivery.
//
// Both apply `latencyMs` as a round trip: latencyMs/2 in each direction.

import net from 'node:net';
import { mulberry32 } from './rng.js';

/** Message kinds that may be dropped in the message-delay model. */
const DROPPABLE = new Set(['snap', 'input']);

function messageKind(data) {
  if (typeof data !== 'string') return null;
  // Cheap prefix probe: every message starts with {"t":"<kind>".
  const i = data.indexOf('"t"');
  if (i < 0 || i > 24) return null;
  const m = /^"t"\s*:\s*"([a-z_]+)"/.exec(data.slice(i));
  return m ? m[1] : null;
}

export function createDelayedSocket({
  WS,
  seed = 1,
  latencyMs = 0,
  jitterMs = 0,
  lossRate = 0,
  extraLatencyMs = 0,
  holdMs = 0,
  now = () => performance.now(),
}) {
  const rand = mulberry32(seed);
  const oneWay = latencyMs / 2 + extraLatencyMs;
  const timers = new Set();
  let closed = false;

  const delayFor = () => {
    if (oneWay <= 0 && jitterMs <= 0) return 0;
    const jitter = jitterMs > 0 ? (rand() - 0.5) * jitterMs : 0;
    return Math.max(0, oneWay + jitter + holdMs);
  };

  return class DelayedSocket {
    constructor(url, protocols) {
      this.inner = protocols === undefined ? new WS(url) : new WS(url, protocols);
      this.readyState = 0;
      this.onopen = null;
      this.onmessage = null;
      this.onclose = null;
      this.onerror = null;
      this.stats = { sent: 0, received: 0, dropped: 0, delayedMs: 0 };

      this.inner.onopen = () => {
        this.#later(delayFor(), () => {
          if (closed) return;
          this.readyState = 1;
          if (this.onopen) this.onopen({ type: 'open' });
        });
      };
      this.inner.onmessage = (ev) => {
        const data = ev && 'data' in ev ? ev.data : ev;
        const kind = messageKind(data);
        if (lossRate > 0 && kind && DROPPABLE.has(kind) && rand() < lossRate) {
          this.stats.dropped++;
          return;
        }
        this.#later(delayFor(), () => {
          if (closed) return;
          this.stats.received++;
          if (this.onmessage) this.onmessage({ data, type: 'message' });
        });
      };
      this.inner.onclose = (ev) => {
        this.#later(delayFor(), () => {
          if (closed) return;
          closed = true;
          this.readyState = 3;
          if (this.onclose) this.onclose(ev || { code: 1006, reason: '' });
        });
      };
      this.inner.onerror = (ev) => {
        this.#later(delayFor(), () => {
          if (closed) return;
          if (this.onerror) this.onerror(ev);
        });
      };
    }

    #later(ms, fn) {
      this.stats.delayedMs += ms;
      const t = setTimeout(() => {
        timers.delete(t);
        fn();
      }, ms);
      timers.add(t);
    }

    send(data) {
      if (closed || this.inner.readyState !== 1) return;
      const kind = messageKind(data);
      if (lossRate > 0 && kind && DROPPABLE.has(kind) && rand() < lossRate) {
        this.stats.dropped++;
        return;
      }
      const d = delayFor();
      this.#later(d, () => {
        if (closed || this.inner.readyState !== 1) return;
        this.stats.sent++;
        this.inner.send(data);
      });
    }

    close(code, reason) {
      closed = true;
      this.readyState = 3;
      for (const t of timers) clearTimeout(t);
      timers.clear();
      try {
        this.inner.close(code, reason);
      } catch {
        /* already gone */
      }
    }
  };
}

/**
 * A real TCP relay with segment-level loss, jitter and retransmission.
 * @returns {Promise<{port:number, close:() => Promise<void>, stats:object}>}
 */
export function createPacketProxy({
  listenPort = 0,
  listenHost = '127.0.0.1',
  targetPort,
  targetHost = '127.0.0.1',
  seed = 1,
  latencyMs = 0,
  jitterMs = 0,
  lossRate = 0,
  segmentBytes = 1400,
  rtoMs = 0,
  now = () => performance.now(),
}) {
  const rand = mulberry32(seed);
  const oneWay = latencyMs / 2;
  const rto = rtoMs > 0 ? rtoMs : Math.max(60, latencyMs * 1.5 + 40);
  const stats = {
    connections: 0,
    segments: 0,
    lostSegments: 0,
    retransmits: 0,
    bytes: 0,
    maxQueue: 0,
    holBlockedMs: 0,
    stalledDeliveries: 0,
  };

  /** One direction of one connection. */
  class Pipe {
    constructor(src, dst, label) {
      this.src = src;
      this.dst = dst;
      this.label = label;
      this.queue = [];
      this.timer = null;
      this.paused = false;
      this.blockedSince = 0;
      this.closed = false;
    }

    push(chunk) {
      for (let off = 0; off < chunk.length; off += segmentBytes) {
        const seg = chunk.subarray(off, Math.min(chunk.length, off + segmentBytes));
        const delay = Math.max(0, oneWay + (jitterMs > 0 ? (rand() - 0.5) * jitterMs : 0));
        const lost = lossRate > 0 && rand() < lossRate;
        stats.segments++;
        if (lost) stats.lostSegments++;
        this.queue.push({
          data: seg,
          deliverAt: now() + delay + (lost ? rto : 0),
          lost,
          delivered: false,
        });
      }
      stats.bytes += chunk.length;
      if (this.queue.length > stats.maxQueue) stats.maxQueue = this.queue.length;
      this.#schedule();
    }

    #schedule() {
      if (this.closed || this.timer) return;
      const head = this.queue[0];
      if (!head) return;
      const wait = Math.max(0, head.deliverAt - now());
      this.timer = setTimeout(() => {
        this.timer = null;
        this.#pump();
      }, wait);
      if (this.timer.unref) this.timer.unref();
    }

    #pump() {
      if (this.closed) return;
      const t = now();
      while (this.queue.length) {
        const head = this.queue[0];
        if (head.deliverAt > t) break;
        // Ordered delivery: nothing behind a segment may overtake it.
        if (head.lost && !head.retransmitted) {
          head.retransmitted = true;
          stats.retransmits++;
        }
        this.queue.shift();
        const ok = this.dst.write(head.data);
        if (!ok) {
          this.paused = true;
          this.src.pause();
          this.dst.once('drain', () => {
            this.paused = false;
            this.src.resume();
          });
          break;
        }
      }
      if (this.queue.length) {
        if (this.queue[0].deliverAt > t + 5 && this.blockedSince === 0) this.blockedSince = t;
        this.#schedule();
      } else if (this.blockedSince) {
        stats.holBlockedMs += t - this.blockedSince;
        this.blockedSince = 0;
      }
    }

    /** Hold every undelivered segment for `ms` (temporary stall). */
    hold(ms) {
      const until = now() + ms;
      for (const seg of this.queue) if (seg.deliverAt < until) seg.deliverAt = until;
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      stats.stalledDeliveries++;
      this.#schedule();
    }

    destroy() {
      this.closed = true;
      clearTimeout(this.timer);
      this.timer = null;
      this.queue.length = 0;
    }
  }

  const pipes = new Set();

  const server = net.createServer((client) => {
    stats.connections++;
    const upstream = net.connect(targetPort, targetHost);
    const up = new Pipe(client, upstream, 'c2s');
    const down = new Pipe(upstream, client, 's2c');
    client.on('data', (chunk) => up.push(chunk));
    upstream.on('data', (chunk) => down.push(chunk));
    const shutdown = () => {
      up.destroy();
      down.destroy();
      client.destroy();
      upstream.destroy();
    };
    client.on('close', shutdown);
    client.on('error', shutdown);
    upstream.on('close', shutdown);
    upstream.on('error', shutdown);
    pipes.add(up);
    pipes.add(down);
    client.on('close', () => {
      pipes.delete(up);
      pipes.delete(down);
    });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, listenHost, () => {
      const addr = server.address();
      resolve({
        port: typeof addr === 'object' && addr ? addr.port : listenPort,
        stats,
        /** Stall every current connection in both directions. */
        holdAll(ms) {
          for (const p of pipes) p.hold(ms);
        },
        close() {
          for (const p of pipes) p.destroy();
          return new Promise((r) => server.close(r));
        },
      });
    });
  });
}
