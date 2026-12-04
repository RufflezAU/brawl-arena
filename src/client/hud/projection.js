// World <-> screen projection for HUD elements.
//
// The HUD never rides camera shake or impulses. It projects with a *steady*
// rectangle only: `cameraInfo.hudRect` when the camera module offers one, else
// `cameraInfo.viewRect`, else x/y/zoom over the base view size. Any shake,
// impulse or offset field on cameraInfo is deliberately ignored, so text and
// markers stay put while the world jolts underneath them.

import { num } from './theme.js';

const BASE_VIEW = { w: 960, h: 540 };

function rectFromViewRect(r) {
  if (!r || typeof r !== 'object') return null;
  const fin = (v) => typeof v === 'number' && Number.isFinite(v);
  if (fin(r.left) && fin(r.right) && fin(r.top) && fin(r.bottom)) {
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
  }
  if (fin(r.minX) && fin(r.maxX) && fin(r.minY) && fin(r.maxY)) {
    return { left: r.minX, right: r.maxX, top: r.maxY, bottom: r.minY };
  }
  if (fin(r.x1) && fin(r.x2) && fin(r.y1) && fin(r.y2)) {
    return { left: Math.min(r.x1, r.x2), right: Math.max(r.x1, r.x2), top: Math.max(r.y1, r.y2), bottom: Math.min(r.y1, r.y2) };
  }
  if (fin(r.w) && fin(r.h) && fin(r.x) && fin(r.y)) {
    // {x, y, w, h} as the camera module reports it: centre + size in world units.
    return { left: r.x - r.w / 2, right: r.x + r.w / 2, top: r.y + r.h / 2, bottom: r.y - r.h / 2 };
  }
  if (fin(r.width) && fin(r.height) && fin(r.x) && fin(r.y)) {
    return {
      left: r.x - r.width / 2,
      right: r.x + r.width / 2,
      top: r.y + r.height / 2,
      bottom: r.y - r.height / 2,
    };
  }
  return null;
}

function safeCall(fn) {
  try {
    return fn();
  } catch {
    return null;
  }
}

/**
 * Steady world rectangle currently framed by the camera.
 * @param {object} cameraInfo { x, y, zoom, viewRect?, hudRect?, baseW?, baseH? }
 * @param {object} base optional { w, h } base view size in world units at zoom 1
 */
export function steadyRect(cameraInfo, base = BASE_VIEW) {
  const ci = cameraInfo || {};
  const resolve = (v) => (typeof v === 'function' ? safeCall(v) : v);
  const fromHud = rectFromViewRect(resolve(ci.hudRect));
  if (fromHud) return fromHud;
  const fromView = rectFromViewRect(resolve(ci.viewRect));
  if (fromView) return fromView;
  const zoom = num(ci.zoom, 1) || 1;
  const bw = num(ci.baseW, base.w);
  const bh = num(ci.baseH, base.h);
  const cx = num(ci.x, bw / 2);
  const cy = num(ci.y, bh / 2);
  return {
    left: cx - bw / 2 / zoom,
    right: cx + bw / 2 / zoom,
    top: cy + bh / 2 / zoom,
    bottom: cy - bh / 2 / zoom,
  };
}

/** Pixels per world unit along x (and y, when the camera keeps aspect). */
export function pixelsPerUnit(rect, vw, vh) {
  const w = rect.right - rect.left;
  const h = rect.top - rect.bottom;
  return {
    x: w > 0 ? vw / w : 1,
    y: h > 0 ? vh / h : 1,
  };
}

export function worldToScreen(rect, x, y, vw, vh) {
  const w = rect.right - rect.left || 1;
  const h = rect.top - rect.bottom || 1;
  return {
    sx: ((x - rect.left) / w) * vw,
    sy: ((rect.top - y) / h) * vh,
  };
}

export function screenToWorld(rect, sx, sy, vw, vh) {
  const w = rect.right - rect.left || 1;
  const h = rect.top - rect.bottom || 1;
  return {
    x: rect.left + (sx / vw) * w,
    y: rect.top - (sy / vh) * h,
  };
}

export function inRect(rect, x, y, pad = 0) {
  return x >= rect.left - pad && x <= rect.right + pad && y >= rect.bottom - pad && y <= rect.top + pad;
}
