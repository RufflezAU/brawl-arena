// Item and projectile visuals.
//
// No module in the contract owned these, so `shell` drew placeholder discs until fx claimed
// them (`ownsProps = true` makes presentation skip its own layer). They are drawn here
// through the same pooled instanced layers as every other effect, which means zero extra
// draw calls, zero scene objects and no per-item allocation: an item is a handful of
// immediate quads, so the icon stays legible at the farthest playable zoom and the pool is
// bounded by the layer capacities.
//
// Shapes follow the reference's item glyphs: a heal cross, a tapered bat, a hammer with a
// block head, a blaster with a cyan barrel, and a bomb that blinks on its fuse. A falling
// item keeps the reference's light column above it.
import { ITEMS } from '../../../sim/data/items.js';
import { SHAPE } from './particles.js';
import { colorOf } from './util.js';

const col = new Float32Array(3);
const col2 = new Float32Array(3);

const ITEM_TINT = {
  heal: 0x51d88a,
  bat: 0xd9b382,
  hammer: 0x8d99ae,
  blaster: 0x4e8bff,
  bomb: 0x2b2d42,
};

function sizeOf(kind) {
  const def = ITEMS[kind];
  return def && Number.isFinite(def.size) ? def.size : 14;
}

/** A rotated rectangle centred on (x, y). */
function rect(layer, x, y, w, h, rot, r, g, b, a, shape) {
  layer.immediate(x, y, w, h, rot, r, g, b, a, shape === undefined ? SHAPE.RECT : shape);
}

/** A rectangle given by its offset in the icon's own rotated frame. */
function rectAt(layer, cx, cy, ox, oy, w, h, rot, r, g, b, a) {
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  rect(layer, cx + ox * c - oy * s, cy + ox * s + oy * c, w, h, rot, r, g, b, a);
}

function drawItem(it, clock, addLayer, alphaLayer) {
  const kind = it.kind;
  const s = sizeOf(kind);
  const k = s / 14;                       // icons are authored at radius 14
  // simcore keeps `state: 'fall'` on a pickup even after it lands, so "falling" is read
  // from its velocity; only the thrown bomb carries a distinct state ('fuse').
  const armed = it.state === 'fuse';
  const falling = !armed && Math.abs(it.vy || 0) > 0.6;
  const bob = falling || armed ? 0 : Math.sin(clock * 3 + (it.id || 0)) * 3;
  const x = it.x;
  const y = it.y + bob;

  if (falling) {
    // The reference's drop column, so a spawning item can be found before it lands.
    rect(alphaLayer, x, y + 150, 8, 300, 0, 1, 1, 1, 0.18);
  }

  colorOf(ITEM_TINT[kind] || 0xffffff, col);
  // Soft halo so the pickup reads against any backdrop.
  addLayer.immediate(x, y, s * 3.2, s * 3.2, 0, col[0], col[1], col[2], 0.32, SHAPE.SOFT);

  if (kind === 'heal') {
    rect(alphaLayer, x, y, 26 * k, 26 * k, 0, 1, 1, 1, 1, SHAPE.HARD);
    rect(alphaLayer, x, y, 18 * k, 6 * k, 0, col[0], col[1], col[2], 1);
    rect(alphaLayer, x, y, 6 * k, 18 * k, 0, col[0], col[1], col[2], 1);
  } else if (kind === 'bat') {
    const rot = 0.62;
    rectAt(alphaLayer, x, y, 4 * k, 0, 30 * k, 8 * k, rot, 0.78, 0.54, 0.29, 1);
    rectAt(alphaLayer, x, y, -12 * k, 0, 14 * k, 4.5 * k, rot, 0.42, 0.26, 0.12, 1);
    rectAt(addLayer, x, y, 8 * k, 0, 18 * k, 3 * k, rot, 1, 0.86, 0.66, 0.5);
  } else if (kind === 'hammer') {
    const rot = 0.62;
    rectAt(alphaLayer, x, y, -4 * k, 0, 30 * k, 5 * k, rot, 0.42, 0.25, 0.12, 1);
    rectAt(alphaLayer, x, y, 12 * k, 0, 16 * k, 24 * k, rot, col[0], col[1], col[2], 1);
    rectAt(addLayer, x, y, 12 * k, 5 * k, 14 * k, 4 * k, rot, 1, 1, 1, 0.35);
  } else if (kind === 'blaster') {
    rect(alphaLayer, x, y, 24 * k, 11 * k, 0, 0.17, 0.18, 0.24, 1);
    rect(alphaLayer, x + 11 * k, y + 2 * k, 14 * k, 5 * k, 0, 0.49, 0.98, 1, 1);
    rect(alphaLayer, x - 5 * k, y - 7 * k, 7 * k, 9 * k, 0, 0.1, 0.11, 0.15, 1);
    addLayer.immediate(x + 15 * k, y + 2 * k, 10 * k, 10 * k, 0, 0.49, 0.98, 1, 0.7, SHAPE.SOFT);
  } else {
    // bomb: dark body, pale highlight, fuse, and a tip that blinks while armed
    const blink = armed ? (Math.floor((it.fuseTicks || 0) / 4) % 2 === 0) : (Math.floor(clock * 4) % 2 === 0);
    if (armed && blink) rect(alphaLayer, x, y, 24 * k, 24 * k, 0, 0.89, 0.2, 0.2, 1, SHAPE.HARD);
    else rect(alphaLayer, x, y, 24 * k, 24 * k, 0, col[0], col[1], col[2], 1, SHAPE.HARD);
    rect(alphaLayer, x - 4 * k, y + 5 * k, 8 * k, 8 * k, 0, 1, 1, 1, 0.4, SHAPE.HARD);
    rectAt(alphaLayer, x, y, 9 * k, 11 * k, 10 * k, 3 * k, 0.9, 0.8, 0.6, 0.6, 1);
    addLayer.immediate(x + 13 * k, y + 16 * k, 7 * k, 7 * k, 0, 1, blink ? 0.85 : 0.3, 0.2, 0.95, SHAPE.HARD);
  }
}

function drawProjectile(pr, slots, addLayer) {
  const owner = slots && pr.owner !== undefined ? slots[pr.owner] : null;
  const hex = pr.kind === 'blaster' ? 0x7df9ff : (owner ? owner.playerColor : 0xffffff);
  colorOf(hex, col);
  colorOf(0xffffff, col2);
  const r = Number.isFinite(pr.r) ? Math.max(3, pr.r) : 6;
  const vx = Number.isFinite(pr.vx) ? pr.vx : 0;
  const vy = Number.isFinite(pr.vy) ? pr.vy : 0;
  // The reference's three fading afterimages behind the shot.
  for (let k = 3; k > 0; k--) {
    const a = 0.18 * (4 - k);
    addLayer.immediate(
      pr.x - vx * k * 1.6, pr.y - vy * k * 1.6,
      r * 2 * (1 - k * 0.15), r * 2 * (1 - k * 0.15), 0,
      col[0], col[1], col[2], a, SHAPE.SOFT,
    );
  }
  addLayer.immediate(pr.x, pr.y, r * 4, r * 4, 0, col[0], col[1], col[2], 0.55, SHAPE.SOFT);
  addLayer.immediate(pr.x, pr.y, r * 2, r * 2, 0, col[0], col[1], col[2], 1, SHAPE.HARD);
  addLayer.immediate(pr.x, pr.y, r * 1.1, r * 1.1, 0, col2[0], col2[1], col2[2], 1, SHAPE.HARD);
  if (pr.kind !== 'blaster') {
    // A charged special carries a ring so its size reads at minimum zoom.
    addLayer.immediate(pr.x, pr.y, r * 3.4, r * 3.4, 0, col[0], col[1], col[2], 0.6, SHAPE.RING);
  }
}

/**
 * Draw every item and projectile in the view. Call after the layers' update() and before
 * commit(); everything is an immediate instance, so nothing is simulated or retained.
 */
export function drawProps(view, clock, addLayer, alphaLayer) {
  if (!view) return 0;
  let drawn = 0;
  const items = view.items;
  if (items) {
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it || !Number.isFinite(it.x) || !Number.isFinite(it.y)) continue;
      drawItem(it, clock, addLayer, alphaLayer);
      drawn++;
    }
  }
  const projectiles = view.projectiles;
  if (projectiles) {
    for (let i = 0; i < projectiles.length; i++) {
      const pr = projectiles[i];
      if (!pr || !Number.isFinite(pr.x) || !Number.isFinite(pr.y)) continue;
      drawProjectile(pr, view.slots, addLayer);
      drawn++;
    }
  }
  return drawn;
}
