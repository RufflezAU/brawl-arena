// Lighting: one strong key, a soft hemisphere fill and a side rim that only chamfered
// silhouettes can catch (a straight-on ortho camera never sees a back face, so the rim comes
// from the side). Stage shading is baked into vertex colours; contact shadows are blob quads.
// Dynamic shadow maps stay off until `measureShadows()` says they are affordable.

import * as THREE from 'three';
import { BLOOM_THRESHOLD } from './materials.js';

/** Lit surfaces must stay under the bloom threshold; only emissive accents may exceed it. */
const KEY_INTENSITY = 2.5;
const FILL_INTENSITY = 1.5;
const RIM_INTENSITY = 1.25;

export const DEFAULT_THEME = {
  keyColor: 0xfff1dc,
  keyIntensity: KEY_INTENSITY,
  fillSky: 0xc4dcff,
  fillGround: 0x40364c,
  fillIntensity: FILL_INTENSITY,
  rimColor: 0xa9dcff,
  rimIntensity: RIM_INTENSITY,
};

export function createLighting(scene, tier) {
  const key = new THREE.DirectionalLight(DEFAULT_THEME.keyColor, KEY_INTENSITY);
  key.position.set(0.5, 0.82, 0.78).multiplyScalar(1000);
  key.name = 'light:key';

  const fill = new THREE.HemisphereLight(DEFAULT_THEME.fillSky, DEFAULT_THEME.fillGround, FILL_INTENSITY);
  fill.name = 'light:fill';

  const rim = new THREE.DirectionalLight(DEFAULT_THEME.rimColor, RIM_INTENSITY);
  rim.position.set(0.96, 0.3, 0.28).multiplyScalar(1000);
  rim.name = 'light:rim';

  scene.add(key, key.target, fill, rim, rim.target);

  let theme = { ...DEFAULT_THEME };
  let blob = null;
  let shadowsEnabled = false;

  function setTheme(next) {
    theme = { ...DEFAULT_THEME, ...(next || {}) };
    key.color.setHex(theme.keyColor);
    key.intensity = theme.keyIntensity;
    fill.color.setHex(theme.fillSky);
    fill.groundColor.setHex(theme.fillGround);
    fill.intensity = theme.fillIntensity;
    rim.color.setHex(theme.rimColor);
    rim.intensity = theme.rimIntensity;
  }

  /**
   * Bake a vertical shading gradient (plus a lit top band and a darkened underside) into a
   * geometry's vertex colours. Use with an unlit `materials.flat(color, { vertexColors:true })`
   * so the stage needs no dynamic light at all.
   * opts: { top, bottom, highlight, underside, bands, y0, y1 }
   */
  function bakeShading(geometry, opts = {}) {
    const {
      top = 0xffffff, bottom = 0x808080, highlight = null, underside = 0.45, bands = 4, y0 = null, y1 = null,
    } = opts;
    const pos = geometry.attributes.position;
    geometry.computeBoundingBox();
    const minY = y0 ?? geometry.boundingBox.min.y;
    const maxY = y1 ?? geometry.boundingBox.max.y;
    const span = Math.max(1e-6, maxY - minY);
    const cTop = new THREE.Color(top);
    const cBottom = new THREE.Color(bottom);
    const cHi = highlight != null ? new THREE.Color(highlight) : null;
    const colors = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      let t = (pos.getY(i) - minY) / span;
      if (bands > 0) t = Math.round(t * bands) / bands; // banded, so the boundary is a decision
      c.copy(cBottom).lerp(cTop, t);
      if (cHi && t > 0.75) c.lerp(cHi, (t - 0.75) / 0.25);
      if (t < 0.12) c.multiplyScalar(1 - underside * (1 - t / 0.12));
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geometry;
  }

  /** Shared radial blob for cheap contact shadows. Returns { texture, material }. */
  function blobShadow() {
    if (blob) return blob;
    const size = 64;
    const data = new Uint8Array(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size * 2 - 1;
        const dy = (y + 0.5) / size * 2 - 1;
        const d = Math.sqrt(dx * dx + dy * dy);
        const a = Math.max(0, 1 - d);
        const i = (y * size + x) * 4;
        data[i] = 0; data[i + 1] = 0; data[i + 2] = 0;
        data[i + 3] = Math.round(255 * Math.pow(a, 1.6));
      }
    }
    const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    texture.colorSpace = THREE.NoColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearFilter;
    texture.needsUpdate = true;
    const material = new THREE.MeshBasicMaterial({
      map: texture, transparent: true, depthWrite: false, opacity: 0.55, toneMapped: false, fog: false,
    });
    material.name = 'blob-shadow';
    blob = { texture, material };
    return blob;
  }

  /**
   * Runtime dynamic shadows. `on` makes the key light a real caster: the shadow camera is fitted
   * to `bounds` and `casters` / `receivers` are flagged, so the setting draws something instead
   * of only paying for a shadow map. Off by default; `measureShadows` reports the price.
   * opts: { bounds:{minX,maxX,minY,maxY}, casters:[Object3D], receivers:[Object3D], mapSize }
   */
  function setShadows(on, opts = {}) {
    const { bounds = null, casters = [], receivers = [], mapSize = 1024 } = opts;
    shadowsEnabled = !!on;
    key.castShadow = !!on;
    if (!on) {
      for (const root of [...casters, ...receivers]) {
        root.traverse((o) => {
          if (!o.isMesh) return;
          o.castShadow = false;
          o.receiveShadow = false;
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) m.needsUpdate = true;
        });
      }
      if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
      return;
    }
    const b = bounds || { minX: 0, maxX: 960, minY: -540, maxY: 0 };
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const half = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 80;
    key.shadow.mapSize.set(mapSize, mapSize);
    const sc = key.shadow.camera;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
    sc.near = 100; sc.far = 3000;
    sc.updateProjectionMatrix();
    key.position.set(cx + 500, cy + 820, 780);
    key.target.position.set(cx, cy, 0);
    key.target.updateMatrixWorld();
    key.shadow.bias = -0.002;
    key.shadow.normalBias = 0.5;
    for (const root of casters) root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    for (const root of receivers) root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
    // Toggling shadowMap.enabled changes the program defines, so existing materials recompile.
    for (const root of [...casters, ...receivers]) {
      root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m) m.needsUpdate = true;
      });
    }
  }

  /**
   * Measure the frame cost of dynamic shadow maps on this machine before enabling them.
   * Renders `frames` frames with shadows off, then on, and reports the difference.
   * opts: { renderer, camera, frames, mapSize, bounds:{minX,maxX,minY,maxY} }
   */
  function measureShadows(opts) {
    const { renderer, camera, frames = 40, mapSize = 1024, bounds = null } = opts;
    const gl = renderer.getContext();
    const b = bounds || { minX: 0, maxX: 960, minY: 0, maxY: 540 };
    const timerExt = gl.getExtension('EXT_disjoint_timer_query_webgl2');

    const timeFrames = (n) => {
      const samples = [];
      for (let i = 0; i < n; i++) {
        const t0 = performance.now();
        renderer.render(scene, camera);
        // gl.finish() so the sample includes GPU work, not just command submission.
        gl.finish();
        samples.push(performance.now() - t0);
      }
      samples.sort((x, y) => x - y);
      const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
      return { avgMs: avg, p95Ms: samples[Math.min(samples.length - 1, Math.floor(samples.length * 0.95))] };
    };

    const prevEnabled = renderer.shadowMap.enabled;
    renderer.shadowMap.enabled = false;
    timeFrames(4); // settle
    const off = timeFrames(frames);

    renderer.shadowMap.enabled = true;
    key.castShadow = true;
    key.shadow.mapSize.set(mapSize, mapSize);
    const sc = key.shadow.camera;
    const cx = (b.minX + b.maxX) / 2;
    const cy = (b.minY + b.maxY) / 2;
    const half = Math.max(b.maxX - b.minX, b.maxY - b.minY) / 2 + 60;
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
    sc.near = 100; sc.far = 3000;
    sc.updateProjectionMatrix();
    key.position.set(cx + 500, cy + 820, 780);
    key.target.position.set(cx, cy, 0);
    key.target.updateMatrixWorld();
    const touched = [];
    scene.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) { if (m) { touched.push(m); m.needsUpdate = true; } }
      }
    });
    timeFrames(4);
    const on = timeFrames(frames);

    // restore
    key.castShadow = false;
    renderer.shadowMap.enabled = prevEnabled;
    for (const m of touched) m.needsUpdate = true;
    key.position.set(0.5, 0.82, 0.78).multiplyScalar(1000);
    key.target.position.set(0, 0, 0);
    key.target.updateMatrixWorld();
    timeFrames(2);

    return {
      off, on,
      deltaMs: on.avgMs - off.avgMs,
      frames, mapSize,
      gpuTimerAvailable: !!timerExt,
      note: 'wall clock around renderer.render() + gl.finish(), so GPU work is included',
    };
  }

  function dispose() {
    scene.remove(key, key.target, fill, rim, rim.target);
    if (blob) { blob.texture.dispose(); blob.material.dispose(); blob = null; }
  }

  return {
    key, fill, rim,
    get theme() { return theme; },
    get shadowsEnabled() { return shadowsEnabled; },
    setTheme,
    bakeShading,
    blobShadow,
    setShadows,
    measureShadows,
    maxLitLuminance: BLOOM_THRESHOLD,
    dispose,
  };
}
