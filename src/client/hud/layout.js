// Screen-space layout for the HUD. Pure functions so they can be checked in Node.
//
// Everything here is anchored to the viewport, never to the camera: the player
// panels sit along the bottom edge, the minimap in the top-right corner, the
// announcement banner in the upper middle, and the KO ticker top-left. Camera
// motion cannot move any of it.

import { clamp } from './theme.js';

export const PANEL = { maxW: 132, minW: 84, h: 52, gap: 6, margin: 12, bottom: 8 };

/**
 * Bottom player panels for n fighters.
 * One row when the panels stay at least PANEL.minW wide, otherwise two rows with
 * the first half on the bottom row.
 * @returns {{panels: Array<{i:number,x:number,y:number,w:number,h:number}>, blockHeight:number, rows:number}}
 */
export function panelLayout(n, vw, vh) {
  const count = Math.max(0, n | 0);
  if (count === 0) return { panels: [], blockHeight: 0, rows: 0 };
  const avail = Math.max(40, vw - PANEL.margin * 2);
  let rows = 1;
  let perRow = count;
  let w = Math.min(PANEL.maxW, (avail - PANEL.gap * (count - 1)) / count);
  if (w < PANEL.minW && count > 2) {
    rows = 2;
    perRow = Math.ceil(count / 2);
    w = Math.min(PANEL.maxW, (avail - PANEL.gap * (perRow - 1)) / perRow);
  }
  w = Math.max(40, Math.floor(w));
  const blockHeight = rows * PANEL.h + (rows - 1) * PANEL.gap + PANEL.bottom;
  const panels = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const inRow = Math.min(perRow, count - row * perRow);
    const rowW = inRow * w + (inRow - 1) * PANEL.gap;
    const x0 = Math.round((vw - rowW) / 2);
    const y = vh - PANEL.bottom - PANEL.h - row * (PANEL.h + PANEL.gap);
    panels.push({ i, x: x0 + col * (w + PANEL.gap), y, w, h: PANEL.h });
  }
  return { panels, blockHeight, rows };
}

/**
 * Minimap rectangle in the top-right corner, sized from the stage view bounds.
 * @param {{minX:number,maxX:number,minY:number,maxY:number}} view
 */
export function minimapRect(view, vw, vh) {
  const vwUnits = Math.max(1, view.maxX - view.minX);
  const vhUnits = Math.max(1, view.maxY - view.minY);
  const mw = clamp(Math.round(vw * 0.155), 96, 168);
  const mh = clamp(Math.round((mw * vhUnits) / vwUnits), 40, Math.round(vh * 0.24));
  return { x: vw - mw - 12, y: 12, w: mw, h: mh, pad: 5 };
}

/** Inner frame that off-screen indicators are clamped to. */
export function safeFrame(vw, vh, blockHeight) {
  const inset = 20;
  return {
    left: inset,
    right: Math.max(inset + 1, vw - inset),
    top: inset,
    bottom: Math.max(inset + 1, vh - blockHeight - 12),
  };
}

/**
 * Place an off-screen indicator: clamp the projected point to the safe frame and
 * keep it clear of `avoid` rectangles (minimap, ticker, banner).
 * @returns {{x:number,y:number,angle:number,clamped:boolean}}
 */
export function indicatorPos(sx, sy, frame, avoid = []) {
  const x = clamp(sx, frame.left, frame.right);
  const y = clamp(sy, frame.top, frame.bottom);
  let px = x;
  let py = y;
  const pad = 12;
  for (const r of avoid) {
    if (!r) continue;
    if (!(px > r.x - pad && px < r.x + r.w + pad && py > r.y - pad && py < r.y + r.h + pad)) continue;
    // Try the four ways out, cheapest first, and take the first that stays
    // inside the safe frame.
    const options = [
      { d: py - (r.y - pad), x: px, y: r.y - pad, ok: r.y - pad >= frame.top },
      { d: r.y + r.h + pad - py, x: px, y: r.y + r.h + pad, ok: r.y + r.h + pad <= frame.bottom },
      { d: r.x + r.w + pad - px, x: r.x + r.w + pad, y: py, ok: r.x + r.w + pad <= frame.right },
      { d: px - (r.x - pad), x: r.x - pad, y: py, ok: r.x - pad >= frame.left },
    ].sort((a, b) => a.d - b.d);
    const pick = options.find((o) => o.ok);
    if (pick) {
      px = pick.x;
      py = pick.y;
    }
  }
  return { x: px, y: py, angle: Math.atan2(sy - py, sx - px), clamped: px !== sx || py !== sy };
}

/** Announcement banner rect: upper middle, clear of the minimap and ticker. */
export function bannerRect(vw, vh, avoid = []) {
  const w = clamp(Math.round(vw * 0.42), 260, 520);
  const h = 62;
  let x = Math.round((vw - w) / 2);
  const y = clamp(Math.round(vh * 0.16), 24, Math.round(vh * 0.3));
  for (const r of avoid) {
    if (!r) continue;
    if (x < r.x + r.w + 8 && x + w > r.x - 8 && y < r.y + r.h + 8 && y + h > r.y - 8) {
      if (r.x > vw / 2) x = Math.max(8, r.x - w - 12);
      else x = Math.min(vw - w - 8, r.x + r.w + 12);
    }
  }
  return { x, y, w, h };
}

/** KO / stock ticker column, top-left under the connection badge. */
export function tickerRect(vw) {
  const w = clamp(Math.round(vw * 0.2), 170, 260);
  return { x: 12, y: 40, w, h: 20 };
}

export function connectionRect() {
  return { x: 12, y: 12, w: 240, h: 22 };
}

/** Spectator / results plate in the middle of the screen. */
export function centrePlate(vw, vh, w, h) {
  const pw = Math.min(w, vw - 24);
  const ph = Math.min(h, vh - 24);
  return { x: Math.round((vw - pw) / 2), y: Math.round((vh - ph) / 2), w: pw, h: ph };
}
