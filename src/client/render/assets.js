// Shared assets: one copy of every common geometry and procedural texture, a warm-up that
// compiles every shader the real pipeline uses before the first bout, an early/deferred split
// for stage construction, and an on-demand glTF loader for authored assets.

import * as THREE from 'three';

export function createAssets({ render, materials, lighting }) {
  const geometries = {
    box: new THREE.BoxGeometry(1, 1, 1),
    plane: new THREE.PlaneGeometry(1, 1),
    sphere: new THREE.SphereGeometry(0.5, 20, 14),
    cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20),
    cone: new THREE.ConeGeometry(0.5, 1, 20),
    capsule: new THREE.CapsuleGeometry(0.5, 1, 6, 16),
    disc: new THREE.CircleGeometry(0.5, 24),
    ring: new THREE.RingGeometry(0.4, 0.5, 32),
  };
  for (const g of Object.values(geometries)) g.name = 'shared:' + g.type;

  const registry = new Map();
  const textures = new Map();
  const deferred = [];
  let gltfLoader = null;
  let warmMs = 0;
  let warmed = false;

  function procedural(name) {
    if (textures.has(name)) return textures.get(name);
    let tex = null;
    if (name === 'blob') {
      tex = lighting.blobShadow().texture;
    } else if (name === 'glow') {
      const size = 64;
      const data = new Uint8Array(size * size * 4);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const dx = (x + 0.5) / size * 2 - 1;
          const dy = (y + 0.5) / size * 2 - 1;
          const a = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
          const i = (y * size + x) * 4;
          data[i] = data[i + 1] = data[i + 2] = 255;
          data[i + 3] = Math.round(255 * a * a);
        }
      }
      tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
      tex.colorSpace = THREE.NoColorSpace;
      tex.magFilter = THREE.LinearFilter;
      tex.minFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
    } else if (name === 'noise') {
      const size = 64;
      const data = new Uint8Array(size * size * 4);
      let s = 0x2f6e2b1;
      for (let i = 0; i < size * size; i++) {
        s = (s * 1664525 + 1013904223) >>> 0;
        const v = (s >>> 24) & 255;
        data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = v;
        data[i * 4 + 3] = 255;
      }
      tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
      tex.colorSpace = THREE.NoColorSpace;
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.magFilter = THREE.NearestFilter;
      tex.minFilter = THREE.NearestFilter;
      tex.needsUpdate = true;
    }
    if (tex) textures.set(name, tex);
    return tex;
  }

  /** Publish a shared resource other workers can fetch with `assets.get(name)`. */
  function register(name, value) {
    registry.set(name, value);
    return value;
  }

  function get(name) {
    if (registry.has(name)) return registry.get(name);
    if (geometries[name]) return geometries[name];
    return procedural(name);
  }

  /**
   * Compile and link every program the real render path uses, and upload shared textures,
   * by pushing one frame through the actual pipeline. Call after the lobby scene is built and
   * again after a match scene is assembled, before the countdown starts.
   */
  function warm(scene, camera) {
    const t0 = performance.now();
    render.beginFrame();
    render.render(scene, camera);
    warmMs = performance.now() - t0;
    warmed = true;
    return warmMs;
  }

  /** Queue work that must not delay the first bout (other stages, heavy props). */
  function defer(key, fn) {
    if (deferred.some((d) => d.key === key)) return;
    deferred.push({ key, fn });
  }

  /** Run at most one deferred task per call; returns true while work remains. */
  function runDeferred(budgetMs = 4) {
    const task = deferred.shift();
    if (!task) return false;
    const t0 = performance.now();
    try { task.fn(); } catch (err) { console.warn('[assets] deferred task failed:', task.key, err); }
    const spent = performance.now() - t0;
    if (spent > budgetMs) console.debug(`[assets] deferred ${task.key} took ${spent.toFixed(1)}ms`);
    return deferred.length > 0;
  }

  /** Load an authored glTF asset. Only imported when something actually asks for one. */
  async function loadGltf(url) {
    if (!gltfLoader) {
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      gltfLoader = new GLTFLoader();
    }
    return gltfLoader.loadAsync(url);
  }

  function stats() {
    return {
      geometries: Object.keys(geometries).length,
      textures: textures.size,
      registry: registry.size,
      materials: materials.size,
      deferred: deferred.length,
      warmed,
      warmMs,
      programs: render.stats.programs,
      drawCalls: render.stats.calls,
    };
  }

  function dispose() {
    for (const g of Object.values(geometries)) g.dispose();
    for (const t of textures.values()) t.dispose();
    textures.clear();
    registry.clear();
    deferred.length = 0;
  }

  return {
    THREE,
    geometries,
    register,
    get,
    texture: procedural,
    warm,
    defer,
    runDeferred,
    loadGltf,
    stats,
    dispose,
  };
}
