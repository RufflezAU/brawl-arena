// Off-screen KO edge markers.
//
// When a stock is lost outside the view, the marker sits on the screen edge along the line
// from the view centre to the exact world point where the stock was lost, points at it,
// and names the fighter and the cause. It is sized in screen pixels and re-clamped every
// frame, so it stays put while the camera pans and does not ride camera impulses.
//
// Pooled: `max` markers, each with one shared arrow texture and one reused label canvas.
import * as THREE from 'three';

const ARROW_PX = 96;
const LABEL_W = 320;
const LABEL_H = 80;
const LABEL_LOGICAL_W = 168;   // on-screen width in 960-wide design pixels
const ARROW_LOGICAL = 34;
const EDGE_MARGIN = 46;        // design pixels kept between the marker and the screen edge
const LIFETIME = 2.1;
const FADE = 0.35;

function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  if (typeof g.roundRect === 'function') {
    g.roundRect(x, y, w, h, r);
  } else {
    g.moveTo(x + r, y);
    g.lineTo(x + w - r, y);
    g.lineTo(x + w, y + r);
    g.lineTo(x + w, y + h - r);
    g.lineTo(x + w - r, y + h);
    g.lineTo(x + r, y + h);
    g.lineTo(x, y + h - r);
    g.lineTo(x, y + r);
    g.closePath();
  }
}

function drawArrow(g) {
  g.clearRect(0, 0, ARROW_PX, ARROW_PX);
  g.save();
  g.translate(ARROW_PX / 2, ARROW_PX / 2);
  g.beginPath();
  g.moveTo(34, 0);
  g.lineTo(-18, -28);
  g.lineTo(-6, 0);
  g.lineTo(-18, 28);
  g.closePath();
  g.lineJoin = 'round';
  g.lineWidth = 12;
  g.strokeStyle = 'rgba(10,10,24,0.95)';
  g.stroke();
  g.fillStyle = '#ffffff';
  g.fill();
  g.restore();
}

function drawLabel(g, tag, cause, colorCss) {
  g.clearRect(0, 0, LABEL_W, LABEL_H);
  roundRect(g, 4, 4, LABEL_W - 8, LABEL_H - 8, 18);
  g.fillStyle = 'rgba(8,10,22,0.86)';
  g.fill();
  g.lineWidth = 3;
  g.strokeStyle = colorCss;
  g.stroke();
  g.fillStyle = colorCss;
  roundRect(g, 14, 14, 10, LABEL_H - 28, 5);
  g.fill();
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.font = '800 30px system-ui, "Segoe UI", Arial, sans-serif';
  g.fillStyle = '#ffffff';
  g.fillText(String(tag).slice(0, 12), 36, 38);
  g.font = '800 21px system-ui, "Segoe UI", Arial, sans-serif';
  g.fillStyle = colorCss;
  g.fillText(cause === 'ringout' ? 'RING OUT  -1' : 'KO  -1', 36, 64);
}

/**
 * @param {object} o
 * @param {number} [o.max=8] pooled markers
 * @param {number} [o.z=0] local z
 */
export function createMarkers({ max = 8, z = 0 } = {}) {
  const group = new THREE.Group();
  group.name = 'fx-edge-markers';
  group.position.z = z;

  const arrowCanvas = document.createElement('canvas');
  arrowCanvas.width = ARROW_PX;
  arrowCanvas.height = ARROW_PX;
  drawArrow(arrowCanvas.getContext('2d'));
  const arrowTex = new THREE.CanvasTexture(arrowCanvas);
  arrowTex.colorSpace = THREE.SRGBColorSpace;

  const pool = [];
  for (let i = 0; i < max; i++) {
    const arrowMat = new THREE.SpriteMaterial({
      map: arrowTex, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
    });
    const arrow = new THREE.Sprite(arrowMat);
    arrow.renderOrder = 41;
    arrow.visible = false;

    const canvas = document.createElement('canvas');
    canvas.width = LABEL_W;
    canvas.height = LABEL_H;
    const g2d = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const labelMat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthTest: false, depthWrite: false, opacity: 0,
    });
    const label = new THREE.Sprite(labelMat);
    label.renderOrder = 42;
    label.visible = false;

    group.add(arrow);
    group.add(label);
    pool.push({
      arrow, arrowMat, label, labelMat, tex, g2d,
      life: 0, wx: 0, wy: 0, color: 0xffffff, colorCss: '#ffffff',
      tag: '', cause: 'ringout', px: 0, py: 0, dx: 0, dy: 0, visible: false, pulse: 0,
    });
  }

  let activeCount = 0;
  const color = new THREE.Color();

  function spawn(x, y, hex, tag, cause) {
    let m = null;
    for (let i = 0; i < pool.length; i++) {
      if (pool[i].life <= 0) { m = pool[i]; break; }
    }
    if (!m) {
      // All busy: recycle the oldest.
      m = pool[0];
      for (let i = 1; i < pool.length; i++) if (pool[i].life < m.life) m = pool[i];
    }
    m.life = LIFETIME;
    m.wx = x; m.wy = y;
    m.color = hex;
    m.tag = tag || '';
    m.cause = cause === 'health' ? 'health' : 'ringout';
    m.pulse = 0;
    m.visible = true;
    color.setHex(hex);
    m.colorCss = `#${color.getHexString()}`;
    m.arrowMat.color.setHex(hex);
    drawLabel(m.g2d, m.tag, m.cause, m.colorCss);
    m.tex.needsUpdate = true;
    m.arrow.visible = true;
    m.label.visible = true;
    return m;
  }

  /**
   * @param {number} dt
   * @param {{x:number,y:number,w:number,h:number}} rect view rect in world units
   * @param {{x:number,y:number}} [offset] camera impulse offset in world units, added so
   *        the markers stay screen-locked while the camera is being kicked.
   */
  function update(dt, rect, offset) {
    const d = Number.isFinite(dt) && dt > 0 ? dt : 0;
    const px = rect ? rect.w / 960 : 1;      // world units per design pixel
    const hw = rect ? rect.w / 2 : 480;
    const hh = rect ? rect.h / 2 : 270;
    const cx = rect ? rect.x : 0;
    const cy = rect ? rect.y : 0;
    const ox = offset ? offset.x : 0;
    const oy = offset ? offset.y : 0;
    const margin = EDGE_MARGIN * px;
    const labelW = LABEL_LOGICAL_W * px;
    const labelH = labelW * (LABEL_H / LABEL_W);
    const arrowS = ARROW_LOGICAL * px;
    let active = 0;

    for (let i = 0; i < pool.length; i++) {
      const m = pool[i];
      if (m.life <= 0) continue;
      m.life -= d;
      if (m.life <= 0) {
        m.arrow.visible = false;
        m.label.visible = false;
        m.visible = false;
        continue;
      }
      const dx = m.wx - cx;
      const dy = m.wy - cy;
      const inside = Math.abs(dx) < hw - margin * 0.4 && Math.abs(dy) < hh - margin * 0.4;
      if (inside) {
        // The KO point has come into view: the on-screen cue takes over.
        m.life = Math.min(m.life, FADE);
        m.arrow.visible = false;
        m.label.visible = false;
        m.visible = false;
        continue;
      }
      active++;
      m.visible = true;
      const adx = Math.abs(dx) || 1e-6;
      const ady = Math.abs(dy) || 1e-6;
      const t = Math.min((hw - margin) / adx, (hh - margin) / ady);
      const nx = dx * t;
      const ny = dy * t;
      m.px = cx + nx + ox;
      m.py = cy + ny + oy;
      m.dx = dx / (Math.hypot(dx, dy) || 1);
      m.dy = dy / (Math.hypot(dx, dy) || 1);
      const a = m.life < FADE ? m.life / FADE : 1;
      const pop = m.life > LIFETIME - 0.12 ? 1 + (m.life - (LIFETIME - 0.12)) / 0.12 * 0.5 : 1;

      m.arrow.visible = true;
      m.arrow.position.set(m.px, m.py, 0);
      m.arrow.scale.set(arrowS * pop, arrowS * pop, 1);
      m.arrowMat.rotation = Math.atan2(dy, dx);
      m.arrowMat.opacity = a;

      // Label sits inside the frame, hugging the arrow: pull back only as far as the
      // label's own half-extent along the pointing direction, so a bottom-edge marker
      // does not leave its label floating a hundred pixels above it.
      const halfAlong = Math.abs(m.dx) * labelW * 0.5 + Math.abs(m.dy) * labelH * 0.5;
      const back = (ARROW_LOGICAL * 0.5 + 6) * px + halfAlong;
      let lx = nx - m.dx * back;
      let ly = ny - m.dy * back;
      lx = Math.max(-hw + labelW / 2 + 8 * px, Math.min(hw - labelW / 2 - 8 * px, lx));
      ly = Math.max(-hh + labelH / 2 + 8 * px, Math.min(hh - labelH / 2 - 8 * px, ly));
      m.label.visible = true;
      m.label.position.set(cx + lx + ox, cy + ly + oy, 0);
      m.label.scale.set(labelW, labelH, 1);
      m.labelMat.opacity = a;
      m.pulse -= d;
    }
    activeCount = active;
  }

  /** World position of an active marker (for pulse rings). */
  function forEachActive(fn) {
    for (let i = 0; i < pool.length; i++) {
      const m = pool[i];
      if (m.life > 0 && m.visible) fn(m);
    }
  }

  function clear() {
    for (let i = 0; i < pool.length; i++) {
      const m = pool[i];
      m.life = 0;
      m.visible = false;
      m.arrow.visible = false;
      m.label.visible = false;
    }
    activeCount = 0;
  }

  function dispose() {
    arrowTex.dispose();
    for (let i = 0; i < pool.length; i++) {
      pool[i].tex.dispose();
      pool[i].arrowMat.dispose();
      pool[i].labelMat.dispose();
    }
  }

  return {
    group,
    spawn,
    update,
    forEachActive,
    clear,
    dispose,
    get activeCount() { return activeCount; },
    get capacity() { return pool.length; },
    get lifetime() { return LIFETIME; },
  };
}
