// Scene graph, the orthographic camera object and the layer/parallax registry.
//
// World space == simulation space: x right, y up, units are the reference's pixels. The camera
// looks straight down -Z, so world x/y project 1:1 onto the screen. Depth is expressed with z:
// backdrop (z < 0) -> stage (z = 0) -> actors -> fx -> foreground.

import * as THREE from 'three';
import { CAMERA_Z } from './renderer.js';

export const LAYER_Z = {
  backdrop: -400,
  stage: 0,
  actors: 40,
  fx: 80,
  foreground: 140,
};

export function createScene() {
  const scene = new THREE.Scene();
  scene.matrixAutoUpdate = true;

  const camera = new THREE.OrthographicCamera(-480, 480, 270, -270, 1, CAMERA_Z * 3);
  camera.position.set(480, 270, CAMERA_Z);
  camera.lookAt(480, 270, 0);

  const layers = {};
  for (const [name, z] of Object.entries(LAYER_Z)) {
    const g = new THREE.Group();
    g.name = 'layer:' + name;
    g.position.z = z;
    scene.add(g);
    layers[name] = g;
  }

  /** Live, plain-data view of the camera for workers that must not touch the THREE camera. */
  const cameraInfo = {
    x: 480, y: 270, zoom: 1,
    viewRect: { x: 480, y: 270, w: 960, h: 540, minX: 0, maxX: 960, minY: 0, maxY: 540 },
    hudRect: { left: 0, right: 960, top: 540, bottom: 0 },
    halfW: 480, halfH: 270, aspect: 16 / 9,
    shake: { x: 0, y: 0 },
  };

  let base = { cx: 480, cy: 270, w: 960, h: 540 };
  const parallaxLayers = [];

  /** Stage framing hints (`stageData.view`) define the zoom-1 rectangle. */
  function setBaseView(view) {
    if (!view) return;
    const minX = view.minX ?? 0;
    const maxX = view.maxX ?? 960;
    const minY = view.minY ?? 0;
    const maxY = view.maxY ?? 540;
    base = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: Math.max(1, maxX - minX), h: Math.max(1, maxY - minY) };
  }

  /**
   * Apply a framing rectangle from the camera controller (`{x,y,w,h}`, centre + size in sim
   * units). The rect is expanded to the canvas aspect so nothing is ever cropped.
   */
  function applyRect(rect, aspect) {
    if (!rect) return;
    const a = aspect > 0 ? aspect : base.w / base.h;
    let w = Math.max(1, rect.w);
    let h = Math.max(1, rect.h);
    if (w / h < a) h = w / a; else w = h * a;
    const cx = rect.x;
    const cy = rect.y;
    camera.left = -w / 2;
    camera.right = w / 2;
    camera.top = h / 2;
    camera.bottom = -h / 2;
    camera.position.x = cx;
    camera.position.y = cy;
    camera.updateProjectionMatrix();

    cameraInfo.x = cx;
    cameraInfo.y = cy;
    cameraInfo.zoom = base.w / w;
    cameraInfo.halfW = w / 2;
    cameraInfo.halfH = h / 2;
    cameraInfo.aspect = a;
    // Contract convention (docs/CONTRACT.md): `viewRect` is CENTRE plus size, with explicit
    // bounds; `hudRect` is the unambiguous left/right/top/bottom form `hud` prefers.
    const minX = cx - w / 2;
    const maxX = cx + w / 2;
    const minY = cy - h / 2;
    const maxY = cy + h / 2;
    cameraInfo.viewRect = { x: cx, y: cy, w, h, minX, maxX, minY, maxY };
    cameraInfo.hudRect = { left: minX, right: maxX, top: maxY, bottom: minY };

    for (let i = parallaxLayers.length - 1; i >= 0; i--) {
      const p = parallaxLayers[i];
      if (!p.obj.parent) { parallaxLayers.splice(i, 1); continue; } // owner disposed it
      p.obj.position.x = p.x0 - (cx - base.cx) * p.follow;
      p.obj.position.y = p.y0 - (cy - base.cy) * p.follow;
    }
  }

  /**
   * Shake is applied after `applyRect` and never changes `cameraInfo.viewRect`, so the HUD and
   * minimap stay anchored while the image jolts.
   */
  function applyShake(shake) {
    const sx = shake ? shake.x || 0 : 0;
    const sy = shake ? shake.y || 0 : 0;
    camera.position.x = cameraInfo.x + sx;
    camera.position.y = cameraInfo.y + sy;
    cameraInfo.shake.x = sx;
    cameraInfo.shake.y = sy;
  }

  /** Fallback framing when no camera controller exists: the stage's own view rect. */
  function baseRect() {
    return { x: base.cx, y: base.cy, w: base.w, h: base.h };
  }

  /**
   * Register a decorative layer that should trail the camera. `follow` in [0,1]: 0 keeps the
   * layer pinned to the world, 1 locks it to the screen, ~0.2 reads as distant. An object that
   * is not in the scene yet is added to it, so a worker can hand over a bare layer group.
   */
  const parallax = {
    add(obj, follow = 0.2) {
      if (!obj) return obj;
      const existing = parallaxLayers.find((p) => p.obj === obj);
      if (existing) { existing.follow = follow; return obj; }
      if (!obj.parent) scene.add(obj);
      parallaxLayers.push({ obj, follow, x0: obj.position.x, y0: obj.position.y });
      return obj;
    },
    remove(obj) {
      const i = parallaxLayers.findIndex((p) => p.obj === obj);
      if (i >= 0) parallaxLayers.splice(i, 1);
    },
    clear() { parallaxLayers.length = 0; },
    get count() { return parallaxLayers.length; },
  };

  /** Depth haze expressed in world z: fully clear at `zNear`, fully hazed at `zFar` (both <= 0). */
  function setHaze(color, zNear = -80, zFar = -520) {
    if (!color) { scene.fog = null; return; }
    const fog = new THREE.Fog(color, CAMERA_Z - zNear, CAMERA_Z - zFar);
    scene.fog = fog;
    return fog;
  }

  function dispose() {
    parallax.clear();
    scene.clear();
  }

  return {
    THREE,
    scene,
    camera,
    cameraInfo,
    layers,
    parallax,
    setBaseView,
    applyRect,
    applyShake,
    baseRect,
    setHaze,
    dispose,
  };
}
