// Sky Towers — moonlit roofs, violet skyline, lit windows fading into the distance.
// Landmark: a beacon spire right of centre (its light pulses; decorative only).

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#1b0b3d', skyBottom: '#e0728f', soil: ['#6d6d8c', '#34344d'], top: '#8d7bd6', hi: '#c3b8ff', ledge: ['#7d78a8', '#4a4670'],
};

export function buildTowers(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const roofY = main ? main.y + main.h : v.y0 + 120;

  // ---- sky, moon, stars ------------------------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.45);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.42 });
  {
    const mx = v.x0 + 190, my = v.y1 - 95;
    const b = kit.builder('sky');
    b.disc(mx, my, 0, 30, 20, '#fdf3d0', { inner: 0.9, edge: '#f6e7b4' });
    kit.emit(b, 'sky', 'deco', { name: 'sky:moon', sub: 1 });
    const g = kit.builder('sky');
    g.glow(mx, my, -0.5, 110, 24, '#fdf3d0', 0.22, 0);
    g.glow(mx, my, -0.4, 52, 20, '#fff8e0', 0.2, 0);
    kit.emit(g, 'sky', 'decoAdd', { name: 'sky:moonglow', sub: 2 });

    // Stars: two instanced groups that twinkle out of phase.
    const starGeo = quadGeo(kit, 2, 2, '#ffffff');
    for (let g2 = 0; g2 < 2; g2++) {
      const list = [];
      for (let i = 0; i < 46; i++) {
        const sx = lerp(x0, x1, kit.rand()), sy = lerp(v.y1 - 20, v.y0 + 190, kit.rand());
        const s = 0.5 + kit.rand() * 1.1;
        list.push({ x: sx, y: sy, z: -1, sx: s, sy: s, sz: 1, color: kit.rand() < 0.3 ? '#c3b8ff' : '#ffffff' });
      }
      const im = kit.instanced(starGeo, kit.mat('decoAdd', { opacity: 1 }), list, 'sky', { name: 'sky:stars' + g2, sub: 3 + g2 });
      kit.animate((dt, t) => { im.material.opacity = 0.55 + 0.45 * Math.sin(t * (0.7 + g2 * 0.5) + g2 * 2); });
    }
  }

  // ---- three skyline layers, windows fading with distance ---------------------
  const skyline = (layerName, o) => {
    const b = kit.builder(layerName, { amb: 0.9, key: 0.12, fill: 0.04, hazeColor: th.skyBottom, haze: o.haze });
    const wins = [];
    let x = x0 - 40;
    while (x < x1 + 40) {
      const w = o.wMin + kit.rand() * (o.wMax - o.wMin);
      const h = o.hMin + kit.rand() * (o.hMax - o.hMin);
      const top = v.y0 + h;
      b.box(x, y0, -20, x + w, top, 0, o.col, { top: o.colTop ?? o.col, noBack: true });
      if (kit.rand() < o.spire) {
        b.tri([x + w * 0.3, top, 0], [x + w * 0.7, top, 0], [x + w * 0.5, top + 40 + kit.rand() * 50, 0], o.col, { flat: true });
      }
      const cols = Math.max(1, Math.floor((w - 10) / 14)), rows = Math.max(1, Math.floor((h - 30) / 22));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (kit.rand() > o.lit) continue;
          wins.push({
            x: x + 8 + c * 14, y: top - 18 - r * 22, z: 1, sx: 1, sy: 1, sz: 1,
            color: kit.rand() < 0.75 ? o.win : o.winAlt,
          });
        }
      }
      x += w + o.gap * (0.4 + kit.rand());
    }
    kit.emit(b, layerName, 'deco', { name: layerName + ':skyline', sub: 0 });
    if (wins.length) {
      const geo = quadGeo(kit, 4, 7, '#ffffff');
      const m = kit.mat('deco', { opacity: 1 });
      kit.instanced(geo, m, wins, layerName, { name: layerName + ':windows', sub: 1 });
    }
  };
  skyline('far', {
    haze: 0.62, col: mixColor(kit, '#3a1d63', th.skyBottom, 0.35), wMin: 60, wMax: 130, hMin: 190, hMax: 400,
    gap: 30, spire: 0.2, lit: 0.13, win: '#f3c98a', winAlt: '#c9a6ff',
  });
  skyline('mid', {
    haze: 0.48, col: mixColor(kit, '#2a1450', th.skyBottom, 0.12), wMin: 70, wMax: 150, hMin: 110, hMax: 270,
    gap: 46, spire: 0.3, lit: 0.15, win: '#ffd98a', winAlt: '#d7b8ff',
  });
  skyline('near', {
    haze: 0.14, col: '#160a30', wMin: 90, wMax: 180, hMin: 50, hMax: 130,
    gap: 70, spire: 0.25, lit: 0.2, win: '#ffe39a', winAlt: '#b8f0ff',
  });
  buildHaze(kit, 'mid', v.y0 + 40, 200, th.skyBottom, 0.2, 4);

  // ---- landmark: beacon spire ------------------------------------------------
  {
    const sx = v.x1 - 120, sy = v.y0 + 40;
    const b = kit.builder('back', { amb: 0.8, key: 0.34, fill: 0.1, hazeColor: th.skyBottom, haze: 0.1 });
    b.taper(sx - 40, sx + 40, sy, sy + 300, 0, -24, -16, '#23113f', { top: '#34195c' });
    b.taper(sx - 22, sx + 22, sy + 300, sy + 380, 0, -18, -6, '#2c1549', { top: '#3d1f66' });
    b.cyl(sx, sy + 380, sy + 470, -10, 5, 6, '#4a2a70', { rTop: 2 });
    b.disc(sx, sy + 330, 1, 16, 12, '#ffd98a', { flat: true });
    kit.emit(b, 'back', 'deco', { name: 'back:spire', sub: 0 });
    const g = kit.builder('back');
    g.glow(sx, sy + 472, 1, 58, 20, '#ff5a7a', 0.34, 0);
    g.disc(sx, sy + 472, 1.5, 6, 10, hot('#ff8a9a', 2.6), { flat: true });
    const m = kit.emit(g, 'back', 'decoAdd', { name: 'back:beacon', sub: 1 });
    kit.animate((dt, t) => { m.material.opacity = 0.55 + 0.45 * Math.sin(t * 2.1); });
  }

  // ---- rooftop dressing on the solid bodies (inside their rects) --------------
  {
    const b = kit.builder('arena', { amb: 0.9, key: 0.2, fill: 0.08 });
    for (const p of plats) {
      if (p.h <= 24) continue;
      const top = p.y + p.h, cols = Math.max(2, Math.floor(p.w / 56));
      for (let c = 0; c < cols; c++) {
        const wx = p.x + 18 + c * ((p.w - 36) / Math.max(1, cols - 1)) - 7;
        b.rect(wx, top - 46, wx + 14, top - 22, -2.4, '#ffd98a', { flat: true, alpha: 0.5 });
        b.rect(wx - 2, top - 48, wx + 16, top - 46, -2.3, '#23113f', { flat: true, alpha: 0.5 });
      }
    }
    kit.emit(b, 'arena', 'arenaBlend', { name: 'arena:roofwindows', sub: 3 });
  }

  // ---- foreground: chimney and antenna silhouettes in the bottom corners ------
  {
    const b = kit.builder('fore', { amb: 0.5, key: 0.1, fill: 0.02 });
    b.box(v.x0 - 40, v.y0 - 30, 0, v.x0 + 70, v.y0 + 46, 20, '#0d0620', { noBack: true });
    b.box(v.x0 + 10, v.y0 + 46, 0, v.x0 + 46, v.y0 + 72, 20, '#0d0620', { noBack: true });
    b.box(v.x1 - 60, v.y0 - 30, 0, v.x1 + 60, v.y0 + 34, 20, '#0d0620', { noBack: true });
    b.cyl(v.x1 - 20, v.y0 + 34, v.y0 + 110, 10, 3, 5, '#0d0620', { rTop: 1 });
    kit.emit(b, 'fore', 'fore', { name: 'fore:roofs', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 8, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#2a1d4d',
    detail: '#22143d', detailEvery: 52, depth: 26, strata: '#4a4670', strataCount: 2,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
