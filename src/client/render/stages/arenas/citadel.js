// Citadel XL — pale stone ruins and warm sunset, with a broken arch marking the centre.
// Landmark: the broken arch (back layer, just behind the arena plane; never moves).

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, addBlob, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#ff9966', skyBottom: '#ffe8c2', soil: ['#7b6a5a', '#3d342c'], top: '#8fbf5a', hi: '#d0f09a', ledge: ['#a89078', '#6b5844'],
};

export function buildCitadel(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const baseY = main ? main.y + main.h : v.y0 + 200;
  const cx = (v.x0 + v.x1) / 2;

  // ---- sunset sky, low sun, warm clouds ---------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.5);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.62 });
  {
    const sx = v.x0 + 430, sy = baseY + 70;
    const b = kit.builder('sky');
    b.disc(sx, sy, 0, 62, 24, '#fff6d8', { inner: 0.86, edge: '#ffe2a0' });
    kit.emit(b, 'sky', 'deco', { name: 'sky:sun', sub: 1 });
    const g = kit.builder('sky');
    g.glow(sx, sy, -0.5, 200, 28, '#ffd9a0', 0.26, 0);
    g.glow(sx, sy, -0.4, 100, 22, '#fff2c8', 0.24, 0);
    kit.emit(g, 'sky', 'decoAdd', { name: 'sky:sunglow', sub: 2 });

    const cb = kit.builder('far', { amb: 1, key: 0.04, fill: 0.02 });
    const lit = mixColor(kit, '#fff0d0', th.skyBottom, 0.2), dark = mixColor(kit, '#e98a6a', th.skyTop, 0.25);
    const clouds = [[-700, -260, 1.5], [-120, -420, 1.2], [420, -180, 1.4], [980, -340, 1.1], [1480, -220, 1.5], [2050, -380, 1.2], [2500, -240, 1.3], [700, -640, 0.9], [1700, -600, 1.0]];
    for (const [px, py, s] of clouds) {
      const puffs = [[-60, -4, 30, 12], [-24, 6, 40, 16], [16, 9, 44, 18], [56, 2, 36, 14], [90, -5, 26, 11]];
      for (const [ox, oy, rx, ry] of puffs) addBlob(cb, px + ox * s, py + oy * s, 0, rx * s, ry * s, lit, { segs: 8, depthK: 0.3 });
      addBlob(cb, px + 14 * s, py - 12 * s, 2, 96 * s, 9 * s, dark, { segs: 8, depthK: 0.3, flat: true });
    }
    const m = kit.emit(cb, 'far', 'deco', { name: 'far:clouds', sub: 0 });
    kit.animate((dt, t) => { m.position.x = Math.sin(t * 0.04) * 40 + ((t * 3) % 90) - 45; });
  }

  // ---- distant ranges, warm haze ----------------------------------------------
  {
    const b = kit.builder('far', { amb: 0.92, key: 0.1, fill: 0.04, hazeColor: th.skyBottom, haze: 0.3 });
    const pts = [];
    for (let x = x0; x <= x1; x += 120) pts.push([x, baseY + 150 + Math.sin(x * 0.0026 + 0.6) * 90 + Math.sin(x * 0.0071) * 36 + Math.abs(Math.sin(x * 0.0013)) * 80]);
    b.profile(pts, y0, -24, 0, mixColor(kit, '#b06f62', th.skyBottom, 0.16), { noSides: true });
    const pts2 = [];
    for (let x = x0; x <= x1; x += 90) pts2.push([x, baseY + 20 + Math.sin(x * 0.0041 + 2.2) * 60 + Math.sin(x * 0.012) * 22]);
    b.profile(pts2, y0, -16, 0, mixColor(kit, '#8f5a4e', th.skyBottom, 0.06), { noSides: true });
    kit.emit(b, 'far', 'deco', { name: 'far:ranges', sub: 1 });
  }
  buildHaze(kit, 'mid', baseY - 80, 320, th.skyBottom, 0.14, 6);

  // ---- mid ruins: colonnade and broken walls ---------------------------------
  {
    const b = kit.builder('mid', { amb: 0.88, key: 0.2, fill: 0.06, hazeColor: th.skyBottom, haze: 0.18 });
    const stone = mixColor(kit, '#b89e84', th.skyBottom, 0.06);
    for (let i = 0; i < 16; i++) {
      const x = lerp(x0 + 80, x1 - 80, (i + kit.rand() * 0.5) / 16);
      if (Math.abs(x - cx) < 380) continue;
      const h = 120 + kit.rand() * 220, w = 26 + kit.rand() * 16;
      const by = baseY - 150 + Math.sin(x * 0.0041 + 2.2) * 40;
      b.cyl(x, by, by + h, -10, w / 2, 8, stone, { rTop: w / 2 - 3 });
      b.box(x - w / 2 - 5, by + h, -16, x + w / 2 + 5, by + h + 12, -4, stone, { noBack: true });
      if (kit.rand() < 0.4) b.box(x - w, by - 20, -18, x + w * 1.6, by + 40 + kit.rand() * 60, -6, stone, { noBack: true });
    }
    kit.emit(b, 'mid', 'deco', { name: 'mid:ruins', sub: 0 });
  }

  // ---- landmark: the broken arch at the centre --------------------------------
  {
    const b = kit.builder('back', { amb: 0.84, key: 0.34, fill: 0.1, hazeColor: th.skyBottom, haze: 0.06 });
    const stone = '#d6c2a4', dark = '#9c8468';
    const ay = baseY - 150, top = baseY + 420, half = 190, pw = 74;
    b.box(cx - half - pw, ay, -40, cx - half, top, -4, stone, { noBack: true, side: dark });
    b.box(cx + half, ay, -40, cx + half + pw, top - 60, -4, stone, { noBack: true, side: dark });
    b.box(cx - half - pw - 12, ay, -44, cx - half + 12, ay + 34, -2, dark, { noBack: true });
    b.box(cx + half - 12, ay, -44, cx + half + pw + 12, ay + 34, -2, dark, { noBack: true });
    // Voussoirs along the arc; the right-hand side is broken away.
    const segs = 14;
    for (let i = 0; i < segs - 3; i++) {
      const a0 = Math.PI - (i / segs) * Math.PI, a1 = Math.PI - ((i + 1) / segs) * Math.PI;
      const r0 = half, r1 = half + pw * 0.8;
      const P = (a, r) => [cx + Math.cos(a) * r, top + Math.sin(a) * r * 0.92, -6];
      b.quad(P(a0, r0), P(a1, r0), P(a1, r1), P(a0, r1), i % 2 ? stone : '#cdb99e', { flat: false });
      b.quad(P(a0, r1), P(a1, r1), P(a1, r1 + 10), P(a0, r1 + 10), dark, { flat: true });
    }
    // Fallen blocks at the foot of the break.
    b.yawBox(cx + half + 70, ay + 30, -8, 70, 46, 40, 0.5, stone, { side: dark });
    b.yawBox(cx + half + 150, ay + 18, -6, 52, 34, 34, -0.4, '#cdb99e', { side: dark });
    kit.emit(b, 'back', 'deco', { name: 'back:arch', sub: 0 });
  }

  // ---- drifting dust motes ----------------------------------------------------
  {
    const geo = quadGeo(kit, 3, 3, '#fff0c8');
    const list = [];
    for (let i = 0; i < 46; i++) {
      const s = 0.6 + kit.rand() * 1.4;
      list.push({ x: lerp(x0, x1, kit.rand()), y: lerp(v.y0 - 60, v.y1 + 40, kit.rand()), z: 0, sx: s, sy: s, sz: 1 });
    }
    const im = kit.instanced(geo, kit.mat('decoAdd', { opacity: 0.5 }), list, 'near', { name: 'near:dust', sub: 2 });
    kit.animate((dt, t) => { im.position.x = Math.sin(t * 0.13) * 60; im.position.y = Math.sin(t * 0.21) * 26; });
  }

  // ---- foreground: broken column stubs in the bottom corners ------------------
  {
    const b = kit.builder('fore', { amb: 0.42, key: 0.14, fill: 0.02 });
    b.cyl(v.x0 + 40, y0, v.y0 + 120, 10, 40, 8, '#2a211b', { rTop: 34 });
    b.cyl(v.x1 - 60, y0, v.y0 + 80, 10, 36, 8, '#2a211b', { rTop: 30 });
    b.yawBox(v.x1 - 150, v.y0 + 20, 10, 80, 44, 40, 0.4, '#2a211b');
    b.box(v.x1 - 60, y0, 6, v.x1 - 30, v.y0 + 40, 18, '#2a211b', { noBack: true });
    kit.emit(b, 'fore', 'fore', { name: 'fore:stubs', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 9, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#5d4c3c',
    detail: '#4a3d31', detailEvery: 56, depth: 26, strata: '#93806c', strataCount: 3, strataAlpha: 1,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
