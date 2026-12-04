// WebGLRenderer on WebGL 2, with the drawing buffer capped by the quality tier and one
// render entry point that always goes through the composer (RenderPass -> [bloom] -> OutputPass).
// Colour: colour maps in sRGB, data maps (gradient ramps, masks) left as data; tone mapping and
// the sRGB conversion happen once, in OutputPass.

import * as THREE from 'three';
import { detectGpu, resolveTier, pixelRatioFor, describeBuffer } from './quality.js';
import { createPost } from './post.js';

export const CAMERA_Z = 1000;

export function createRenderer(canvas, settings) {
  // Probe on a throwaway canvas so a missing WebGL 2 is a clean, reportable failure.
  let probe = null;
  try { probe = document.createElement('canvas').getContext('webgl2'); } catch { probe = null; }
  if (!probe) {
    const err = new Error('WebGL 2 is not available in this browser.');
    err.code = 'NO_WEBGL2';
    throw err;
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // MSAA lives on the composer target, so both paths match
    alpha: false,
    stencil: false,
    depth: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  const gl = renderer.getContext();
  const gpu = detectGpu(gl);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping; // keeps arcade saturation; applied in OutputPass
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.info.autoReset = false; // count draw calls across every pass of a frame
  renderer.setClearColor(0x05060d, 1);

  let tier = resolveTier(settings, gpu);
  let cssW = 1;
  let cssH = 1;
  let post = createPost(renderer, tier);
  let direct = false; // debug: bypass the composer entirely (no passes at all)

  const stats = { calls: 0, triangles: 0, programs: 0, geometries: 0, textures: 0, frames: 0 };

  function applyBuffer() {
    const ratio = pixelRatioFor(tier, cssW, cssH, window.devicePixelRatio || 1);
    renderer.setPixelRatio(ratio);
    renderer.setSize(cssW, cssH, false);
    post.setSize(cssW, cssH, ratio);
    return describeBuffer(tier, cssW, cssH, window.devicePixelRatio || 1);
  }

  function setTier(next) {
    tier = next;
    // `renderer.shadowMap.enabled` is owned by the app: lighting decides whether a real caster
    // can exist (a baked, unlit stage cannot receive), and enabling the map without one would
    // only cost frame time.
    post.setTier(tier);
    return applyBuffer();
  }

  function resize(w, h) {
    cssW = Math.max(1, Math.floor(w));
    cssH = Math.max(1, Math.floor(h));
    return applyBuffer();
  }

  /** Call once at the start of a frame, before any pass renders. */
  function beginFrame() {
    renderer.info.reset();
    stats.frames++;
  }

  function render(scene, camera) {
    if (direct) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    } else {
      post.render(scene, camera);
    }
    stats.calls = renderer.info.render.calls;
    stats.triangles = renderer.info.render.triangles;
    stats.programs = renderer.info.programs ? renderer.info.programs.length : 0;
    stats.geometries = renderer.info.memory.geometries;
    stats.textures = renderer.info.memory.textures;
  }

  function setDirect(on) {
    direct = !!on;
  }

  function dispose() {
    post.dispose();
    renderer.dispose();
  }

  return {
    THREE,
    renderer,
    gl,
    gpu,
    stats,
    get tier() { return tier; },
    get post() { return post; },
    get direct() { return direct; },
    get size() { return { cssW, cssH, ...describeBuffer(tier, cssW, cssH, window.devicePixelRatio || 1) }; },
    setTier,
    resize,
    beginFrame,
    render,
    setDirect,
    dispose,
  };
}
