// Crystal Caves XL — mineral terraces with pale-violet edges and a few large crystalline
// silhouettes. Landmark: the great crystal cluster rising behind the centre of the arena.

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#1a0a33', skyBottom: '#4b2a8c', soil: ['#5a3fa0', '#24164d'], top: '#b36bff', hi: '#f0d4ff', ledge: ['#7d5ad6', '#3a2480'],
};

export function buildCrystal(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const baseY = main ? main.y + main.h : v.y0 + 320;
  const cx = (v.x0 + v.x1) / 2;

  // ---- cave sky ---------------------------------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.5);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.6 });

  // ---- far cave wall with large crystalline silhouettes -----------------------
  {
    const b = kit.builder('far', { amb: 0.86, key: 0.2, fill: 0.06, hazeColor: th.skyBottom, haze: 0.34 });
    const pts = [];
    for (let x = x0; x <= x1; x += 110) pts.push([x, baseY + 300 + Math.sin(x * 0.0031 + 1.1) * 130 + Math.sin(x * 0.0083) * 44]);
    b.profile(pts, y0, -26, 0, '#2a1658', { noSides: true });
    const gems = [[-620, 240, 90, 300], [-180, 320, 70, 240], [320, 200, 110, 360], [980, 260, 80, 280], [1420, 340, 100, 330], [1960, 220, 90, 300], [2440, 300, 70, 240]];
    for (const [gx, gy, rx, ry] of gems) {
      b.gem(gx, baseY + gy, -12, rx, ry, '#4a2f96', { segs: 6, phase: 0.5 + kit.rand() });
      b.gem(gx + rx * 1.3, baseY + gy - ry * 0.3, -14, rx * 0.5, ry * 0.55, '#5a3fa0', { segs: 5, phase: 1.1 });
    }
    kit.emit(b, 'far', 'deco', { name: 'far:cavern', sub: 0 });
  }
  buildHaze(kit, 'mid', baseY - 120, 420, th.skyBottom, 0.16, 5);

  // ---- ceiling: stalactites (instanced) ----------------------------------------
  {
    const b = kit.builder('mid', { amb: 0.8, key: 0.26, fill: 0.06, hazeColor: th.skyBottom, haze: 0.14 });
    b.cone(0, 0, -120, 0, 26, 6, '#24154d', { tipX: 0 });
    const geo = b.build();
    const list = [];
    for (let i = 0; i < 34; i++) {
      const x = lerp(x0 + 40, x1 - 40, (i + kit.rand() * 0.8) / 34);
      const s = 0.7 + kit.rand() * 1.6;
      list.push({ x, y: v.y1 + 40, z: -4, sx: s, sy: s * (0.8 + kit.rand() * 1.2), sz: s, ry: kit.rand() * 6 });
    }
    kit.instanced(geo, kit.mat('deco'), list, 'mid', { name: 'mid:stalactites', sub: 1 });
  }

  // ---- mid terraces: stepped mineral shelves and small crystals ---------------
  {
    const b = kit.builder('mid', { amb: 0.86, key: 0.24, fill: 0.08, hazeColor: th.skyBottom, haze: 0.18 });
    const rock = '#33206b';
    for (let i = 0; i < 12; i++) {
      const x = lerp(x0 + 100, x1 - 100, (i + kit.rand() * 0.6) / 12);
      if (Math.abs(x - cx) < 320) continue;
      const w = 180 + kit.rand() * 200, top = baseY - 40 + kit.rand() * 260;
      b.box(x - w / 2, y0, -18, x + w / 2, top, -4, rock, { top: '#4a2f8c', noBack: true });
      b.rect(x - w / 2, top - 8, x + w / 2, top, -3, '#5a3fa0', { flat: true });
      b.gem(x + (kit.rand() - 0.5) * w * 0.6, top + 40, -2, 22, 60, hot('#d9b8ff', 1.5), { segs: 5, phase: kit.rand() * 3 });
    }
    kit.emit(b, 'mid', 'deco', { name: 'mid:terraces', sub: 2 });
  }

  // ---- landmark: the great crystal cluster ------------------------------------
  {
    const b = kit.builder('back', { amb: 0.82, key: 0.36, fill: 0.12, rim: 0.2, hazeColor: th.skyBottom, haze: 0.06 });
    const pale = '#8f6be0', deep = '#5a3fa0';
    b.gem(cx, baseY + 180, -10, 100, 260, pale, { segs: 6, phase: 0.4 });
    b.gem(cx - 150, baseY + 100, -8, 66, 180, deep, { segs: 6, phase: 1.0 });
    b.gem(cx + 160, baseY + 110, -8, 70, 190, deep, { segs: 6, phase: 1.9 });
    b.gem(cx - 260, baseY + 40, -6, 46, 130, pale, { segs: 5, phase: 2.6 });
    b.gem(cx + 270, baseY + 30, -6, 44, 120, pale, { segs: 5, phase: 0.2 });
    kit.emit(b, 'back', 'deco', { name: 'back:crystals', sub: 0 });
    const g = kit.builder('back');
    g.glow(cx, baseY + 200, -2, 300, 24, '#b36bff', 0.14, 0);
    g.glow(cx, baseY + 330, -1, 100, 18, '#f0d4ff', 0.16, 0);
    const gm = kit.emit(g, 'back', 'decoAdd', { name: 'back:crystal-glow', sub: 1 });
    kit.animate((dt, t) => { gm.material.opacity = 0.75 + 0.25 * Math.sin(t * 0.9); });
  }

  // ---- drifting glints -------------------------------------------------------
  {
    const geo = quadGeo(kit, 3, 3, '#f0d4ff');
    const list = [];
    for (let i = 0; i < 54; i++) {
      const s = 0.6 + kit.rand() * 1.3;
      list.push({ x: lerp(x0, x1, kit.rand()), y: lerp(v.y0 - 80, v.y1 + 60, kit.rand()), z: 0, sx: s, sy: s, sz: 1, rz: kit.rand() * 3 });
    }
    const im = kit.instanced(geo, kit.mat('decoAdd', { opacity: 0.55 }), list, 'near', { name: 'near:glints', sub: 2 });
    kit.animate((dt, t) => { im.position.y = Math.sin(t * 0.25) * 40; im.position.x = Math.sin(t * 0.17) * 30; });
  }

  // ---- foreground: stalagmites in the bottom corners --------------------------
  {
    const b = kit.builder('fore', { amb: 0.4, key: 0.14, fill: 0.02 });
    b.cone(v.x0 + 40, v.y0 - 60, v.y0 + 150, 10, 60, 6, '#120824');
    b.cone(v.x0 + 130, v.y0 - 60, v.y0 + 80, 12, 40, 6, '#120824');
    b.cone(v.x1 - 60, v.y0 - 60, v.y0 + 130, 10, 56, 6, '#120824');
    b.cone(v.x1 - 160, v.y0 - 60, v.y0 + 70, 12, 38, 6, '#120824');
    // Rock below the spikes, so they stay grounded when the camera zooms out.
    b.box(v.x0 - 40, y0, 4, v.x0 + 180, v.y0 - 58, 20, '#120824', { noBack: true });
    b.box(v.x1 - 210, y0, 4, v.x1 + 20, v.y0 - 58, 20, '#120824', { noBack: true });
    kit.emit(b, 'fore', 'fore', { name: 'fore:stalagmites', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 9, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#2a1a5c',
    detail: '#1c1040', detailEvery: 54, depth: 26, strata: '#7a58c8', strataCount: 3,
    edge: hot('#e8ccff', 1.9), edgeH: 2.5, edgeGlow: 0.22, edgeGlowH: 12,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
