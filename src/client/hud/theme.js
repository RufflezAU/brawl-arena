// HUD theme: palette, per-slot marker shapes, and small canvas drawing helpers.
//
// Every player identity in the HUD is carried by three independent channels:
//   1. colour  (PLAYER_COLORS)
//   2. shape   (PLAYER_SHAPES — the marker glyph outline)
//   3. text    (slot number inside the glyph, and the player tag)
// so nothing in the HUD depends on colour alone.

export const PLAYER_COLORS = [
  '#ff5a4e', '#4e8bff', '#ffd43b', '#51d88a',
  '#b36bff', '#ff9f43', '#2ee6d6', '#ff6bd6',
];

export const PLAYER_SHAPES = [
  'circle', 'square', 'triangle', 'diamond',
  'pentagon', 'hexagon', 'star', 'cross',
];

export const UI = {
  plate: 'rgba(8,10,22,0.80)',
  plateSoft: 'rgba(8,10,22,0.62)',
  plateSolid: '#0b0d1a',
  line: 'rgba(255,255,255,0.28)',
  ink: '#f2f3fa',
  dim: 'rgba(242,243,250,0.66)',
  outline: 'rgba(4,5,12,0.92)',
  accent: '#ffd43b',
  danger: '#ff5a4e',
  ok: '#51d88a',
  warn: '#ff9f43',
  info: '#7df9ff',
};

export const FONT = 'system-ui, "Segoe UI", Arial, sans-serif';

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function num(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** Health colour ramp from the reference: green at 100% through red at 0%. */
export function healthColor(health01) {
  const hp = clamp(health01, 0, 1);
  return `hsl(${Math.round(hp * 120)},85%,60%)`;
}

/** Trace a marker glyph outline centred on (cx, cy) with radius r. */
export function shapePath(ctx, shape, cx, cy, r) {
  ctx.beginPath();
  switch (shape) {
    case 'square': {
      const s = r * 0.86;
      ctx.rect(cx - s, cy - s, s * 2, s * 2);
      break;
    }
    case 'triangle': {
      const s = r * 1.12;
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx + s * 0.95, cy + s * 0.72);
      ctx.lineTo(cx - s * 0.95, cy + s * 0.72);
      ctx.closePath();
      break;
    }
    case 'diamond': {
      const s = r * 1.12;
      ctx.moveTo(cx, cy - s);
      ctx.lineTo(cx + s, cy);
      ctx.lineTo(cx, cy + s);
      ctx.lineTo(cx - s, cy);
      ctx.closePath();
      break;
    }
    case 'pentagon':
      polygon(ctx, cx, cy, r * 1.06, 5, -Math.PI / 2);
      break;
    case 'hexagon':
      polygon(ctx, cx, cy, r * 1.06, 6, -Math.PI / 2);
      break;
    case 'star': {
      const outer = r * 1.18;
      const inner = r * 0.56;
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rad = i % 2 === 0 ? outer : inner;
        const px = cx + Math.cos(a) * rad;
        const py = cy + Math.sin(a) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'cross': {
      const s = r * 1.08;
      const a = s * 0.4;
      ctx.moveTo(cx - a, cy - s);
      ctx.lineTo(cx + a, cy - s);
      ctx.lineTo(cx + a, cy - a);
      ctx.lineTo(cx + s, cy - a);
      ctx.lineTo(cx + s, cy + a);
      ctx.lineTo(cx + a, cy + a);
      ctx.lineTo(cx + a, cy + s);
      ctx.lineTo(cx - a, cy + s);
      ctx.lineTo(cx - a, cy + a);
      ctx.lineTo(cx - s, cy + a);
      ctx.lineTo(cx - s, cy - a);
      ctx.lineTo(cx - a, cy - a);
      ctx.closePath();
      break;
    }
    case 'circle':
    default:
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      break;
  }
}

function polygon(ctx, cx, cy, r, sides, startAngle) {
  for (let i = 0; i < sides; i++) {
    const a = startAngle + (i * Math.PI * 2) / sides;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/**
 * Player marker: a filled glyph in the player colour with a dark outline and the
 * slot number set inside it. Shape + number + colour, so it survives greyscale.
 */
export function drawMarker(ctx, x, y, r, color, shape, label, opts = {}) {
  const { dim = false, plate = true } = opts;
  ctx.save();
  ctx.globalAlpha = dim ? 0.55 : 1;
  if (plate) {
    ctx.beginPath();
    ctx.arc(x, y, r + 3, 0, Math.PI * 2);
    ctx.fillStyle = UI.plateSolid;
    ctx.fill();
  }
  shapePath(ctx, shape, x, y, r);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = UI.outline;
  ctx.stroke();
  if (label != null && label !== '') {
    const size = Math.max(9, Math.round(r * 1.15));
    ctx.font = `900 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 3;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = UI.outline;
    ctx.strokeText(String(label), x, y + size * 0.06);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(String(label), x, y + size * 0.06);
  }
  ctx.restore();
}

/** Outlined text: dark stroke first so glyphs stay readable over any backdrop. */
export function drawText(ctx, str, x, y, opts = {}) {
  const {
    size = 12,
    weight = 700,
    align = 'left',
    baseline = 'alphabetic',
    color = UI.ink,
    stroke = UI.outline,
    strokeWidth = 3,
    alpha = 1,
  } = opts;
  if (str == null || str === '') return 0;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  if (strokeWidth > 0) {
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.strokeText(str, x, y);
  }
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
  const w = ctx.measureText(str).width;
  ctx.restore();
  return w;
}

export function measureText(ctx, str, size, weight = 700) {
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  const w = ctx.measureText(String(str ?? '')).width;
  ctx.restore();
  return w;
}

/** Truncate to fit a pixel width, appending an ellipsis when clipped. */
export function fitText(ctx, str, maxWidth, size, weight = 700) {
  const s = String(str ?? '');
  if (maxWidth <= 0) return '';
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  if (ctx.measureText(s).width <= maxWidth) {
    ctx.restore();
    return s;
  }
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + '…').width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  ctx.restore();
  return s.slice(0, lo) + '…';
}

export function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

let hatchCache = null;

/** Diagonal hatch used to mark "low" and "out" states without relying on colour. */
export function hatchPattern(ctx, color = 'rgba(255,255,255,0.55)') {
  if (typeof document === 'undefined') return null;
  if (!hatchCache) {
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    hatchCache = c;
  }
  const c = hatchCache;
  const g = c.getContext('2d');
  g.clearRect(0, 0, 8, 8);
  g.strokeStyle = color;
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(-2, 10);
  g.lineTo(10, -2);
  g.moveTo(-2, 2);
  g.lineTo(2, -2);
  g.moveTo(6, 10);
  g.lineTo(10, 6);
  g.stroke();
  return ctx.createPattern(c, 'repeat');
}

/** Dashed line helper (canvas dash state is restored by the caller). */
export function dashedLine(ctx, x1, y1, x2, y2, dash, color, width) {
  ctx.save();
  ctx.setLineDash(dash);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}
