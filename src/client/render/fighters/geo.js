// Geometry authoring helpers for the fighter rigs.
//
// Every part is authored from primitives, baked into the joint's local space and
// merged into one BufferGeometry per rigid body part. Each vertex carries:
//   aColor  linear RGB, authored in sRGB hex
//   aTint   1 = this surface takes the player colour, 0 = fixed identity colour
//   aBand   shading-boundary offset: where the terminator sits on this surface
//   aFlat   1 = hard-surface face, no silhouette outline / rim
//   aEmit   1 = unlit emissive accent
// The material (shading.js) reads all five, so one material covers every part.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

const DEFAULTS = { color: 0xffffff, tint: 0, band: 0.08, emit: 0 };

function finish(g, o = {}) {
  const opt = { ...DEFAULTS, ...o };
  if (g.attributes.uv) g.deleteAttribute('uv');
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const n = pos.count;
  const col = new Float32Array(n * 3);
  const tint = new Float32Array(n);
  const band = new Float32Array(n);
  const flat = new Float32Array(n);
  const emit = new Float32Array(n);
  _c.set(opt.color);
  const capY = opt.capFlat ? 0.99 : 2;
  for (let i = 0; i < n; i++) {
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
    tint[i] = opt.tint;
    band[i] = opt.band;
    flat[i] = opt.flat != null ? opt.flat : (Math.abs(nor.getY(i)) > capY ? 1 : 0);
    emit[i] = opt.emit;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.BufferAttribute(tint, 1));
  g.setAttribute('aBand', new THREE.BufferAttribute(band, 1));
  g.setAttribute('aFlat', new THREE.BufferAttribute(flat, 1));
  g.setAttribute('aEmit', new THREE.BufferAttribute(emit, 1));
  _e.set(...(opt.rot || [0, 0, 0]));
  _q.setFromEuler(_e);
  _p.set(...(opt.pos || [0, 0, 0]));
  const sc = opt.scale || [1, 1, 1];
  _s.set(sc[0], sc[1], sc[2]);
  _m.compose(_p, _q, _s);
  g.applyMatrix4(_m);
  return g;
}

/** Ellipsoid. Smooth: takes the silhouette outline and rim. */
export function ball(rx, ry, rz, o) {
  return finish(new THREE.SphereGeometry(1, 16, 12).scale(rx, ry, rz), o);
}
/** Capsule along local Y, centred. */
export function capsule(r, len, o) {
  return finish(new THREE.CapsuleGeometry(r, len, 4, 12), o);
}
/** Cone along +Y, centred. */
export function cone(r, h, o) {
  return finish(new THREE.ConeGeometry(r, h, 14), { capFlat: true, ...o });
}
/** Cylinder / frustum along Y, centred. */
export function cyl(rTop, rBottom, h, o) {
  return finish(new THREE.CylinderGeometry(rTop, rBottom, h, 14), { capFlat: true, ...o });
}
/** Hard-edged box: no outline or rim by default (constant normals). */
export function box(w, h, d, o) {
  return finish(new THREE.BoxGeometry(w, h, d), { flat: 1, ...o });
}
/** Torus in the XY plane. */
export function torus(R, r, o) {
  return finish(new THREE.TorusGeometry(R, r, 8, 18), o);
}
/** Merge authored parts into one rigid geometry. Inputs are disposed. */
export function merge(parts) {
  const g = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  g.computeBoundingSphere();
  return g;
}

const _cache = new Map();
/** Build once per key, share across every instance of the fighter. */
export function shared(key, build) {
  let g = _cache.get(key);
  if (!g) {
    g = build();
    _cache.set(key, g);
  }
  return g;
}
export function disposeShared() {
  for (const g of _cache.values()) g.dispose();
  _cache.clear();
}
