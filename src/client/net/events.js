// Event deduplication.
//
// Every server event carries a stable id (`tick * 64 + index`). A resync replays an
// event tail, and a reconnect replays more, so the client must apply each id at most
// once — otherwise a KO burst or a stock loss would be shown twice.

export class EventDeduper {
  constructor(capacity = 8192) {
    this.capacity = capacity;
    this.seen = new Set();
    this.order = [];
  }

  get size() {
    return this.seen.size;
  }

  /** @returns {boolean} true when this id has not been applied before */
  accept(id) {
    if (id === undefined || id === null) return true;
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    this.order.push(id);
    if (this.order.length > this.capacity) {
      const drop = this.order.splice(0, this.order.length - this.capacity);
      for (const d of drop) this.seen.delete(d);
    }
    return true;
  }

  /** Split a batch into fresh events, in arrival order. */
  filter(events) {
    const fresh = [];
    for (const ev of events) {
      if (this.accept(ev.id)) fresh.push(ev);
    }
    return fresh;
  }

  clear() {
    this.seen.clear();
    this.order.length = 0;
  }
}
