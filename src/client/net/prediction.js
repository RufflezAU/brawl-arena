// Client-side prediction and reconciliation for the local fighter.
//
// The simulation is shared, so prediction is "run the same step() locally with my own
// input, and hold the frames until the server acknowledges them". Every snapshot
// restores the acknowledged state and replays the still-pending frames, which is why
// the server applies exactly one queued frame per slot per tick and reports the last
// sequence number it applied.
//
// Locally generated events are discarded on purpose: hits, knockback, stock losses and
// item claims are decided by the server and are only ever shown from server events.

import { NO_HELD } from './protocol.js';
import { Ring } from './metrics.js';

const ATTACK_ACTIONS = /^(attack_|special_|item_)/;

export class Predictor {
  /**
   * @param {object} sim src/sim/index.js
   * @param {object} [opts]
   * @param {() => number} [opts.now]
   * @param {number} [opts.maxOffsetPx] corrections larger than this are not smoothed
   * @param {number} [opts.halfLifeMs]   visual correction half life
   * @param {number} [opts.snapBelowPx]  corrections smaller than this are applied instantly
   */
  constructor(sim, opts = {}) {
    this.sim = sim;
    this.now = opts.now || (() => performance.now());
    this.maxOffsetPx = opts.maxOffsetPx ?? 96;
    this.halfLifeMs = opts.halfLifeMs ?? 60;
    this.snapBelowPx = opts.snapBelowPx ?? 1.5;
    this.maxPending = opts.maxPending ?? 240;

    this.localSlot = -1;
    this.state = null;
    /** @type {Array<{seq:number, held:any}>} */
    this.pending = [];
    this.seq = 0;
    this.remoteHeld = [];
    /** tick -> per-slot held frames recorded from snapshots */
    this.remoteLog = new Map();
    this.remoteLogCap = opts.remoteLogTicks ?? 96;
    /** Visual correction still to be blended out, in sim units. */
    this.offset = { x: 0, y: 0 };
    this.lastAction = null;
    this.attackStartSeq = 0;
    this.attackStartAt = 0;
    this.attackStartTick = -1;
    this.replayCostMs = new Ring(512);
    this.restoreCostMs = new Ring(512);
  }

  get ready() {
    return !!this.state;
  }

  get lastSeq() {
    return this.seq;
  }

  /** Throw away everything and start from an authoritative snapshot (match start, resync). */
  hardReset(snapState, localSlot) {
    this.localSlot = localSlot;
    this.state = this.sim.restore(snapState);
    this.state.events.length = 0;
    this.pending.length = 0;
    this.offset.x = 0;
    this.offset.y = 0;
    this.remoteHeld = this.state.slots.map(() => ({ ...NO_HELD }));
    this.remoteLog.clear();
    this.lastAction = null;
  }

  /** Same as `hardReset`, but keeps the input sequence counter (mid-match resync). */
  hardResetKeepSeq(snapState, localSlot) {
    const seq = this.seq;
    this.hardReset(snapState, localSlot);
    this.seq = seq;
  }

  #stepWith(held) {
    const slots = this.state.slots;
    const inputs = new Array(slots.length);
    // The step that runs now produces tick+1, so look up the recorded remote inputs for it.
    const recorded = this.remoteLog.get(this.state.tick + 1);
    for (let i = 0; i < slots.length; i++) {
      if (i === this.localSlot) inputs[i] = held;
      else inputs[i] = (recorded && recorded[i]) || this.remoteHeld[i] || NO_HELD;
    }
    this.sim.step(this.state, inputs);
    // Authoritative outcomes only: drop whatever this speculative step produced.
    this.state.events.length = 0;
  }

  /**
   * Record the per-tick input log a snapshot carries. Reconciling against a snapshot a
   * little behind the newest one lets the replay use the real remote inputs for the ticks
   * in between instead of extrapolating one stale frame.
   */
  #updateRemoteHeld(snap) {
    const log = snap.in;
    if (!Array.isArray(log) || !log.length) return;
    const base = snap.tick - (log.length - 1);
    for (let i = 0; i < log.length; i++) {
      const frames = log[i];
      if (!Array.isArray(frames)) continue;
      const held = new Array(frames.length);
      for (let s = 0; s < frames.length; s++) {
        const f = frames[s];
        held[s] = Array.isArray(f)
          ? { mx: +f[0] || 0, my: +f[1] || 0, jump: f[2] ? 1 : 0, attack: f[3] ? 1 : 0, special: f[4] ? 1 : 0 }
          : { ...NO_HELD };
      }
      this.remoteLog.set(base + i, held);
      this.remoteHeld = held;
    }
    if (this.remoteLog.size > this.remoteLogCap) {
      const floor = snap.tick - this.remoteLogCap / 2;
      for (const key of this.remoteLog.keys()) if (key < floor) this.remoteLog.delete(key);
    }
  }

  /**
   * Apply one local input frame immediately and remember it for replay.
   * @returns {number} the sequence number that will go on the wire
   */
  pushInput(held, at) {
    const seq = ++this.seq;
    this.pending.push({ seq, held });
    if (this.pending.length > this.maxPending) this.pending.shift();
    if (this.state && this.localSlot >= 0) {
      this.#stepWith(held);
      const slot = this.state.slots[this.localSlot];
      const action = slot.action;
      if (action !== this.lastAction) {
        if (typeof action === 'string' && ATTACK_ACTIONS.test(action) && !ATTACK_ACTIONS.test(String(this.lastAction))) {
          this.attackStartSeq = seq;
          this.attackStartAt = at ?? this.now();
          this.attackStartTick = this.state.tick;
        }
        this.lastAction = action;
      }
    }
    return seq;
  }

  #localPos() {
    const s = this.state.slots[this.localSlot];
    return { x: s.x, y: s.y };
  }

  /**
   * Restore the acknowledged state and replay everything the server has not applied yet.
   * @returns {null|{correctionPx:number,dx:number,dy:number,replayed:number,tickBefore:number,tickAfter:number,costMs:number,hashOk:boolean|null}}
   */
  reconcile(snap) {
    if (!this.state || this.localSlot < 0) return null;
    const ack = snap.ack[this.localSlot] ?? -1;
    const skip = snap.skip;
    const before = this.#localPos();
    const tickBefore = this.state.tick;
    const t0 = this.now();

    let w = 0;
    for (let i = 0; i < this.pending.length; i++) {
      const p = this.pending[i];
      if (p.seq <= ack) continue;
      if (skip && skip.some((r) => p.seq >= r[0] && p.seq <= r[1])) continue;
      this.pending[w++] = p;
    }
    this.pending.length = w;

    this.state = this.sim.restore(snap.s);
    this.state.events.length = 0;
    this.#updateRemoteHeld(snap);
    const tRestore = this.now();
    // Transport integrity: the snapshot the server hashed must restore to the same state.
    const snapshotHashOk = typeof snap.hash === 'string' ? this.sim.stateHash(this.state) === snap.hash : null;
    this.restoreCostMs.push(tRestore - t0);

    for (const p of this.pending) this.#stepWith(p.held);
    const t1 = this.now();
    this.replayCostMs.push(t1 - tRestore);

    const after = this.#localPos();
    const dx = before.x - after.x;
    const dy = before.y - after.y;
    const correctionPx = Math.hypot(dx, dy);

    if (correctionPx > this.maxOffsetPx) {
      // A teleport (respawn, ring-out, stage change): smoothing would look worse.
      this.offset.x = 0;
      this.offset.y = 0;
    } else if (correctionPx >= this.snapBelowPx) {
      this.offset.x += dx;
      this.offset.y += dy;
      const mag = Math.hypot(this.offset.x, this.offset.y);
      if (mag > this.maxOffsetPx) {
        const k = this.maxOffsetPx / mag;
        this.offset.x *= k;
        this.offset.y *= k;
      }
    }

    let hashOk = null;
    if (!this.pending.length && typeof snap.hash === 'string') {
      hashOk = this.sim.stateHash(this.state) === snap.hash;
    }

    return {
      correctionPx,
      dx,
      dy,
      replayed: this.pending.length,
      tickBefore,
      tickAfter: this.state.tick,
      costMs: t1 - t0,
      hashOk,
      snapshotHashOk,
    };
  }

  /** Blend out the visual correction. Call once per rendered frame. */
  decay(dtMs) {
    if (this.offset.x === 0 && this.offset.y === 0) return;
    const k = Math.pow(0.5, Math.max(0, dtMs) / this.halfLifeMs);
    this.offset.x *= k;
    this.offset.y *= k;
    if (Math.abs(this.offset.x) < 0.05 && Math.abs(this.offset.y) < 0.05) {
      this.offset.x = 0;
      this.offset.y = 0;
    }
  }

  /** Drop every pending frame (reconnect: the server may or may not have applied them). */
  dropPending() {
    this.pending.length = 0;
  }
}
