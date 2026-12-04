// Fixed-capacity sample ring with percentile summaries. Used by the client metrics and
// by tools/netlab so both report the same statistics from the same code.

export class Ring {
  constructor(capacity = 1024) {
    this.capacity = capacity;
    this.values = new Float64Array(capacity);
    this.count = 0;
    this.next = 0;
  }

  push(v) {
    if (!Number.isFinite(v)) return;
    this.values[this.next] = v;
    this.next = (this.next + 1) % this.capacity;
    if (this.count < this.capacity) this.count++;
  }

  get length() {
    return this.count;
  }

  clear() {
    this.count = 0;
    this.next = 0;
  }

  /** @returns {{n:number,mean:number,p50:number,p95:number,p99:number,max:number,min:number}} */
  summary() {
    if (!this.count) return { n: 0, mean: 0, p50: 0, p95: 0, p99: 0, max: 0, min: 0 };
    const arr = Array.from(this.values.subarray(0, this.count)).sort((a, b) => a - b);
    const at = (q) => arr[Math.min(arr.length - 1, Math.floor(q * arr.length))];
    let sum = 0;
    for (const v of arr) sum += v;
    const r = (v) => +v.toFixed(3);
    return {
      n: this.count,
      mean: r(sum / arr.length),
      p50: r(at(0.5)),
      p95: r(at(0.95)),
      p99: r(at(0.99)),
      max: r(arr[arr.length - 1]),
      min: r(arr[0]),
    };
  }
}
