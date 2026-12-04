// Neon City XL — wet midnight rooftops, cyan walkable edges, magenta transit lights behind
// the arena. Landmark: the elevated transit line with its rhythm lights and a passing train.
// The rail rhythm is driven by presentation `time` only, so it keeps time through hitstop,
// camera impulses and the signature Bruno/Zip sequence.

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#0a0420', skyBottom: '#d6246e', soil: ['#3a2f6b', '#150f33'], top: '#00e5ff', hi: '#b8fbff', ledge: ['#6a4bd1', '#2c1b73'],
};

export function buildNeon(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const T = kit.T;
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const baseY = main ? main.y + main.h : v.y0 + 220;
  const railY = baseY + 260;
  const hazeCol = mixColor(kit, th.skyTop, th.skyBottom, 0.45);

  // ---- sky ---------------------------------------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.35);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.86 });

  // ---- skyline: far (hazy) and mid (neon signs) -------------------------------
  const skyline = (layerName, o) => {
    const b = kit.builder(layerName, { amb: 0.9, key: 0.1, fill: 0.04, hazeColor: hazeCol, haze: o.haze });
    const lights = [];
    let x = x0 - 60;
    while (x < x1 + 60) {
      const w = o.wMin + kit.rand() * (o.wMax - o.wMin);
      const h = o.hMin + kit.rand() * (o.hMax - o.hMin);
      const top = v.y0 + h;
      b.box(x, y0, -24, x + w, top, 0, o.col, { top: o.colTop ?? o.col, noBack: true });
      if (kit.rand() < o.sign) {
        const sx = x + w * (0.2 + kit.rand() * 0.6), sy = top - 30 - kit.rand() * 80;
        const sh = 50 + kit.rand() * 90;
        lights.push({ x: sx, y: sy, z: 1, sx: 1, sy: sh / 60, sz: 1, color: kit.rand() < 0.5 ? o.signA : o.signB });
      }
      const rows = Math.max(1, Math.floor((h - 40) / 34));
      for (let r = 0; r < rows; r++) {
        if (kit.rand() > o.lit) continue;
        lights.push({ x: x + 10 + kit.rand() * (w - 20), y: top - 24 - r * 34, z: 1, sx: 1, sy: 1, sz: 1, color: kit.rand() < 0.6 ? o.win : o.signA });
      }
      x += w + o.gap * (0.3 + kit.rand());
    }
    kit.emit(b, layerName, 'deco', { name: layerName + ':skyline', sub: 0 });
    if (lights.length) {
      const geo = quadGeo(kit, 6, 60, '#ffffff');
      kit.instanced(geo, kit.mat('deco'), lights, layerName, { name: layerName + ':lights', sub: 1 });
    }
  };
  skyline('far', {
    haze: 0.42, col: '#1a0d3a', wMin: 90, wMax: 200, hMin: 260, hMax: 620,
    gap: 40, lit: 0.1, sign: 0.25, signA: '#ff4fa0', signB: '#49e6ff', win: '#ffd27a',
  });
  skyline('mid', {
    haze: 0.14, col: '#0d0722', wMin: 110, wMax: 230, hMin: 180, hMax: 460,
    gap: 80, lit: 0.16, sign: 0.45, signA: '#ff3d9a', signB: '#3df0ff', win: '#ffe08a',
  });
  buildHaze(kit, 'mid', v.y0 - 60, 380, th.skyBottom, 0.1, 5);

  // ---- landmark: transit line, rhythm lights, train ---------------------------
  {
    const b = kit.builder('back', { amb: 0.8, key: 0.24, fill: 0.08, hazeColor: th.skyBottom, haze: 0.08 });
    b.box(x0, railY - 12, -20, x1, railY, -6, '#1b1038', { top: '#2a1a55', noBack: true });
    b.rect(x0, railY - 16, x1, railY - 12, -5, '#2a1a55', { flat: true });
    for (let px = x0 + 120; px < x1; px += 320) {
      b.box(px - 9, y0, -22, px + 9, railY - 12, -10, '#160c30', { noBack: true });
      b.rect(px - 16, railY - 30, px + 16, railY - 12, -9, '#241445', { flat: true });
    }
    kit.emit(b, 'back', 'deco', { name: 'back:rail', sub: 0 });

    // Rhythm lights: a travelling pulse along the line, purely time-driven.
    const n = Math.floor((x1 - x0) / 46);
    const geo = quadGeo(kit, 9, 9, '#ffffff');
    const list = [];
    for (let i = 0; i < n; i++) list.push({ x: x0 + i * 46, y: railY + 8, z: 0, sx: 1, sy: 1, sz: 1 });
    const im = kit.instanced(geo, kit.mat('decoAdd'), list, 'back', { name: 'back:raillights', sub: 1 });
    const col = new T.Color();
    const base = new T.Color('#ff2f8e');
    kit.animate((dt, t) => {
      for (let i = 0; i < n; i++) {
        const ph = list[i].x * 0.011 - t * 3.4;
        const pulse = Math.pow(Math.max(0, Math.sin(ph)), 6);
        const beat = 0.5 + 0.5 * Math.sin(t * 6.8 + i * 0.35);
        const k = 0.35 + 2.4 * pulse + 0.25 * beat;
        im.setColorAt(i, col.setRGB(base.r * k, base.g * k, base.b * k));
      }
      im.instanceColor.needsUpdate = true;
    });

    // Train: four lit cars that pass on a fixed loop.
    const tb = kit.builder('back', { amb: 0.85, key: 0.2, fill: 0.08 });
    for (let c = 0; c < 4; c++) {
      const cx0 = c * 128;
      tb.box(cx0, railY + 2, -14, cx0 + 118, railY + 36, -4, '#22144a', { top: '#33206b', noBack: true });
      tb.rect(cx0 + 8, railY + 14, cx0 + 110, railY + 26, -3, hot('#ffd27a', 1.8), { flat: true });
      tb.rect(cx0, railY + 30, cx0 + 118, railY + 34, -3, hot('#ff2f8e', 2.2), { flat: true });
    }
    const train = kit.emit(tb, 'back', 'deco', { name: 'back:train', sub: 2 });
    const span = x1 - x0 + 700;
    kit.animate((dt, t) => { train.position.x = x0 - 400 + ((t * 240) % span); });
  }

  // ---- rooftop dressing inside the solid bodies -------------------------------
  {
    const b = kit.builder('arena', { amb: 0.9, key: 0.2, fill: 0.08 });
    for (const p of plats) {
      if (p.h <= 24) continue;
      const top = p.y + p.h;
      const rows = Math.max(1, Math.floor((p.h - 30) / 36));
      const cols = Math.max(2, Math.floor(p.w / 44));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (kit.rand() < 0.45) continue;
          const wx = p.x + 14 + c * ((p.w - 28) / Math.max(1, cols - 1)) - 6;
          const wy = top - 30 - r * 36;
          b.rect(wx, wy, wx + 12, wy + 16, -2.4, kit.rand() < 0.7 ? '#ffb86b' : '#49e6ff', { flat: true, alpha: 0.55 });
        }
      }
    }
    kit.emit(b, 'arena', 'arenaBlend', { name: 'arena:rooflights', sub: 3 });
  }

  // ---- rain: subtle, behind the arena plane ------------------------------------
  {
    const geo = quadGeo(kit, 2, 34, '#9fd8ff');
    const span = y1 - y0;
    for (let k = 0; k < 2; k++) {
      const list = [];
      for (let i = 0; i < 70; i++) {
        list.push({ x: lerp(x0, x1, kit.rand()), y: lerp(y0, y1, kit.rand()), z: 0, sx: 1, sy: 0.7 + kit.rand() * 0.8, sz: 1, rz: 0.12 });
      }
      const im = kit.instanced(geo, kit.mat('decoBlend', { opacity: 0.16 }), list, 'near', { name: 'near:rain' + k, sub: 4 });
      kit.animate((dt, t) => { im.position.y = -((t * 620 + k * span * 0.5) % span) + span * 0.5; });
    }
  }

  // ---- foreground: parapets with a neon strip in the bottom corners ------------
  {
    const b = kit.builder('fore', { amb: 0.4, key: 0.1, fill: 0.02 });
    b.box(v.x0 - 80, y0, 0, v.x0 + 120, v.y0 + 70, 24, '#07030f', { noBack: true });
    b.rect(v.x0 - 80, v.y0 + 66, v.x0 + 120, v.y0 + 72, 25, hot('#00e5ff', 2.0), { flat: true });
    b.box(v.x1 - 140, y0, 0, v.x1 + 80, v.y0 + 50, 24, '#07030f', { noBack: true });
    b.rect(v.x1 - 140, v.y0 + 46, v.x1 + 80, v.y0 + 52, 25, hot('#ff2f8e', 2.0), { flat: true });
    kit.emit(b, 'fore', 'fore', { name: 'fore:parapets', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: '#00b4d8', capHi: th.hi, capH: 8, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#2c1b73',
    detail: '#120a2a', detailEvery: 60, depth: 26, strata: '#4b3a8f', strataCount: 2,
    edge: hot('#00e5ff', 2.2), edgeH: 3, edgeGlow: 0.3, edgeGlowH: 14,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
