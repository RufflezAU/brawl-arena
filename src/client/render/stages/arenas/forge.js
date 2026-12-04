// Lava Forge XL — blackened iron, amber furnace slots and drifting embers well behind the
// orange platform lips. Landmark: the great furnace at the centre back, mouth glowing.

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#1a0505', skyBottom: '#8a1f0a', soil: ['#4a3a3a', '#1a1212'], top: '#ff7a2e', hi: '#ffd07a', ledge: ['#6b4a3a', '#2e1c16'],
};

export function buildForge(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const baseY = main ? main.y + main.h : v.y0 + 420;
  const cx = (v.x0 + v.x1) / 2;

  // ---- sky: dark iron hall with a forge glow from below ------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.4);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.7 });

  // ---- far wall with amber furnace slots --------------------------------------
  {
    const b = kit.builder('far', { amb: 0.8, key: 0.16, fill: 0.05, hazeColor: th.skyBottom, haze: 0.2 });
    const pts = [];
    for (let x = x0; x <= x1; x += 130) pts.push([x, baseY + 380 + Math.sin(x * 0.0024 + 0.4) * 90 + Math.sin(x * 0.0072) * 30]);
    b.profile(pts, y0, -26, 0, '#1c1010', { noSides: true });
    kit.emit(b, 'far', 'deco', { name: 'far:wall', sub: 0 });

    // Furnace slots: instanced amber bars that breathe slowly, well behind the arena.
    const geo = quadGeo(kit, 10, 46, '#ffffff');
    const list = [];
    for (let i = 0; i < 40; i++) {
      const x = lerp(x0 + 80, x1 - 80, (i + kit.rand() * 0.6) / 40);
      const y = baseY + 60 + kit.rand() * 320;
      list.push({ x, y, z: -8, sx: 1 + kit.rand() * 0.8, sy: 0.7 + kit.rand() * 0.9, sz: 1 });
    }
    const im = kit.instanced(geo, kit.mat('deco'), list, 'far', { name: 'far:slots', sub: 1 });
    const col = new kit.T.Color();
    const amber = new kit.T.Color('#ff9a2e');
    kit.animate((dt, t) => {
      for (let i = 0; i < list.length; i++) {
        const k = 1.3 + 0.5 * Math.sin(t * 1.1 + i * 1.7) + 0.25 * Math.sin(t * 2.7 + i);
        im.setColorAt(i, col.setRGB(amber.r * k, amber.g * k, amber.b * k));
      }
      im.instanceColor.needsUpdate = true;
    });
  }

  // ---- mid: hanging chains and iron beams -------------------------------------
  {
    const b = kit.builder('mid', { amb: 0.78, key: 0.22, fill: 0.06, hazeColor: th.skyBottom, haze: 0.1 });
    for (let i = 0; i < 9; i++) {
      const x = lerp(x0 + 120, x1 - 120, (i + kit.rand() * 0.5) / 9);
      if (Math.abs(x - cx) < 420) continue;
      const bottom = baseY + 120 + kit.rand() * 260;
      for (let y = v.y1 + 60; y > bottom; y -= 26) {
        b.yawBox(x, y, -6, 16, 22, 6, 0.6, '#2a1c1a', { side: '#1a1210' });
      }
      b.yawBox(x, bottom - 12, -6, 44, 30, 20, 0.3, '#241816', { side: '#160e0c' });
    }
    for (let i = 0; i < 4; i++) {
      const y = baseY - 60 - i * 130;
      b.box(x0, y, -16, x1, y + 16, -8, '#1f1514', { noBack: true, top: '#2e201e' });
    }
    kit.emit(b, 'mid', 'deco', { name: 'mid:ironworks', sub: 0 });
  }
  buildHaze(kit, 'mid', v.y0 - 80, 520, th.skyBottom, 0.16, 4);

  // ---- landmark: the great furnace --------------------------------------------
  {
    const b = kit.builder('back', { amb: 0.76, key: 0.3, fill: 0.08, hazeColor: th.skyBottom, haze: 0.05 });
    const iron = '#2a1e1c', dark = '#170f0e';
    b.taper(cx - 240, cx + 240, baseY - 240, baseY + 320, -4, -40, 40, iron, { top: '#3a2a26', side: dark });
    b.taper(cx - 170, cx + 170, baseY + 320, baseY + 470, -6, -34, 34, '#241a18', { top: '#3a2a26', side: dark });
    b.cyl(cx - 110, baseY + 470, baseY + 700, -16, 34, 8, '#1e1514', { rTop: 26 });
    b.cyl(cx + 110, baseY + 470, baseY + 660, -16, 30, 8, '#1e1514', { rTop: 22 });
    b.rect(cx - 130, baseY + 60, cx + 130, baseY + 240, -3, '#120a09', { flat: true });
    for (let i = 0; i < 6; i++) b.rect(cx - 112, baseY + 78 + i * 27, cx + 112, baseY + 90 + i * 27, -2.5, hot('#ff7a1a', 1.35), { flat: true });
    kit.emit(b, 'back', 'deco', { name: 'back:furnace', sub: 0 });
    const g = kit.builder('back');
    g.glow(cx, baseY + 150, -1, 340, 24, '#ff6a1a', 0.18, 0);
    g.glow(cx, baseY + 150, 0, 150, 20, '#ffb347', 0.16, 0);
    const gm = kit.emit(g, 'back', 'decoAdd', { name: 'back:furnace-glow', sub: 1 });
    kit.animate((dt, t) => { gm.material.opacity = 0.78 + 0.22 * Math.sin(t * 1.6); });
  }

  // ---- embers: drifting up, far behind the platform lips -----------------------
  {
    const geo = quadGeo(kit, 4, 4, '#ffffff');
    const span = y1 - y0;
    for (let k = 0; k < 2; k++) {
      const list = [];
      for (let i = 0; i < 80; i++) {
        const s = 0.6 + kit.rand() * 1.4;
        list.push({ x: lerp(x0, x1, kit.rand()), y: lerp(y0, y1, kit.rand()), z: 0, sx: s, sy: s, sz: 1 });
      }
      const im = kit.instanced(geo, kit.mat('decoAdd', { opacity: 0.7 }), list, k ? 'mid' : 'far', { name: 'embers' + k, sub: 6 });
      const col = new kit.T.Color(), ember = new kit.T.Color('#ff9a3c');
      list.forEach((it, i) => im.setColorAt(i, col.setRGB(ember.r * 1.8, ember.g * 1.8, ember.b * 1.8)));
      im.instanceColor.needsUpdate = true;
      const speed = k ? 46 : 28;
      kit.animate((dt, t) => {
        im.position.y = ((t * speed + k * span * 0.5) % span) - span * 0.5;
        im.position.x = Math.sin(t * 0.4 + k) * 26;
      });
    }
  }

  // ---- foreground: iron beams in the bottom corners ---------------------------
  {
    const b = kit.builder('fore', { amb: 0.36, key: 0.12, fill: 0.02 });
    b.box(v.x0 - 90, y0, 0, v.x0 + 110, v.y0 + 90, 26, '#0c0706', { noBack: true });
    b.yawBox(v.x0 + 190, v.y0 + 40, 12, 150, 26, 24, 0.3, '#0c0706');
    b.box(v.x1 - 130, y0, 0, v.x1 + 90, v.y0 + 70, 26, '#0c0706', { noBack: true });
    b.yawBox(v.x1 - 210, v.y0 + 30, 12, 140, 24, 24, -0.3, '#0c0706');
    kit.emit(b, 'fore', 'fore', { name: 'fore:beams', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 9, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#2e1c16',
    detail: '#120c0b', detailEvery: 52, depth: 26, strata: '#6b4a3a', strataCount: 3,
    edge: hot('#ff8a3a', 2.0), edgeH: 2.5, edgeGlow: 0.2, edgeGlowH: 12,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
