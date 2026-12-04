// State hashing: two independent 32-bit FNV-1a style mixes over the IEEE-754 bits of every
// authoritative field, rendered as 16 hex digits.
//
// Numbers are hashed as raw float64 bits rather than as text, so the hash proves bit
// equality and cannot be fooled by a formatting difference.

const MUL_A = 0x01000193;
const MUL_B = 0x1000193b;

export function createHasher() {
  let a = 0x811c9dc5 | 0;
  let b = 0x2545f491 | 0;
  const view = new DataView(new ArrayBuffer(8));

  const push = (v) => {
    a = Math.imul(a ^ v, MUL_A);
    b = (Math.imul(b ^ v, MUL_B) + 0x9e3779b9) | 0;
  };

  return {
    u8(v) { push(v & 0xff); },
    bool(v) { push(v ? 1 : 0); },
    num(v) {
      // `v + 0` turns -0 into +0, so a field that holds a negative zero hashes the same
      // before and after a JSON round trip (`JSON.stringify(-0)` is `"0"`).
      view.setFloat64(0, v + 0, false);
      for (let i = 0; i < 8; i++) push(view.getUint8(i));
    },
    str(v) {
      push(v.length & 0xff);
      push((v.length >>> 8) & 0xff);
      for (let i = 0; i < v.length; i++) {
        const c = v.charCodeAt(i);
        push(c & 0xff);
        push((c >>> 8) & 0xff);
      }
    },
    value(v) {
      if (typeof v === 'number') this.num(v);
      else if (typeof v === 'boolean') this.bool(v);
      else if (typeof v === 'string') this.str(v);
      else if (v === null) push(0);
      else if (Array.isArray(v)) {
        push(2);
        this.num(v.length);
        for (let i = 0; i < v.length; i++) this.value(v[i]);
      } else throw new Error('stateHash: unsupported value in authoritative state');
    },
    hex() {
      return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
    },
  };
}
