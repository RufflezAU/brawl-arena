// Battle Plains — sunlit turf, layered hills, warm ground and cool distant ridgelines.
// Landmark: a windmill on the right-hand hill (blades turn slowly; decorative only).
// Everything walkable comes from stageData.platforms via buildPlatforms().

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, addBlob, quadGeo, lerp,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#5db8ff', skyBottom: '#dff4ff', soil: ['#8a5a3a', '#4a2f20'], top: '#4fbf5a', hi: '#9be89f', ledge: ['#b98a58', '#7a5230'],
};

export function buildPlains(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const main = (stageData.platforms || []).find((p) => p.main) || (stageData.platforms || [])[0];
  const groundY = main ? main.y + main.h : v.y0 + 140;

  // ---- sky: gradient, sun, glow ------------------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.62);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.5 });
  {
    const sx = v.x1 - 190, sy = v.y1 - 100;
    const b = kit.builder('sky');
    b.disc(sx, sy, 0, 40, 20, '#fffbe6', { inner: 0.84, edge: '#fff3b0' });
    kit.emit(b, 'sky', 'deco', { name: 'sky:sun', sub: 1 });
    const g = kit.builder('sky');
    g.glow(sx, sy, -0.5, 120, 24, '#fff2b0', 0.32, 0);
    g.glow(sx, sy, -0.4, 62, 20, '#fffbe0', 0.3, 0);
    kit.emit(g, 'sky', 'decoAdd', { name: 'sky:sunglow', sub: 2 });
  }

  // ---- clouds (far layer, slow drift) ------------------------------------------
  {
    const cb = kit.builder('far', { amb: 1, key: 0.05, fill: 0.02 });
    const white = mixColor(kit, '#ffffff', th.skyBottom, 0.12);
    const shade = mixColor(kit, '#dbe8f6', th.skyBottom, 0.25);
    const clouds = [[-420, -70, 1.3], [60, -150, 0.9], [430, -60, 1.1], [700, -170, 0.8], [1180, -90, 1.2], [1500, -200, 1.0], [-160, -240, 0.7]];
    for (const [cx, cy, s] of clouds) {
      const puffs = [[-52, -4, 24, 13], [-22, 6, 32, 18], [14, 10, 36, 20], [48, 2, 30, 16], [78, -5, 22, 12]];
      for (const [px, py, rx, ry] of puffs) addBlob(cb, cx + px * s, cy + py * s, 0, rx * s, ry * s, white, { segs: 8, depthK: 0.3 });
      addBlob(cb, cx + 12 * s, cy - 12 * s, 2, 78 * s, 9 * s, shade, { segs: 8, depthK: 0.3, flat: true });
    }
    const m = kit.emit(cb, 'far', 'deco', { name: 'far:clouds', sub: 0 });
    kit.animate((dt, t) => { m.position.x = Math.sin(t * 0.05) * 26 + ((t * 2.2) % 60) - 30; });
  }

  // ---- far ridgelines: cool, hazy, quiet behind the fight band -------------------
  {
    const b = kit.builder('far', { amb: 0.92, key: 0.1, fill: 0.04, hazeColor: th.skyBottom, haze: 0.4 });
    const col = mixColor(kit, '#4f79b0', th.skyBottom, 0.12);
    const pts = [];
    for (let x = x0; x <= x1; x += 90) {
      const y = groundY + 60 + Math.sin(x * 0.0042 + 1.3) * 46 + Math.sin(x * 0.011) * 20 + Math.abs(Math.sin(x * 0.0021)) * 40;
      pts.push([x, y]);
    }
    b.profile(pts, y0, -20, 0, col, { noSides: true });
    const pts2 = [];
    for (let x = x0; x <= x1; x += 70) {
      const y = groundY + 10 + Math.sin(x * 0.006 + 4.1) * 34 + Math.sin(x * 0.017) * 14;
      pts2.push([x, y]);
    }
    b.profile(pts2, y0, -14, 0, mixColor(kit, '#3f6ea6', th.skyBottom, 0.06), { noSides: true });
    kit.emit(b, 'far', 'deco', { name: 'far:ridges', sub: 1 });
  }

  // ---- mid hills: green, still hazy --------------------------------------------
  {
    const b = kit.builder('mid', { amb: 0.9, key: 0.14, fill: 0.05, hazeColor: th.skyBottom, haze: 0.14 });
    const pts = [];
    for (let x = x0; x <= x1; x += 60) {
      const y = groundY - 30 + Math.sin(x * 0.008 + 2) * 44 + Math.sin(x * 0.021) * 12;
      pts.push([x, y]);
    }
    b.profile(pts, y0, -16, 0, mixColor(kit, '#6dbb5c', th.skyBottom, 0.04), { noSides: true });
    kit.emit(b, 'mid', 'deco', { name: 'mid:hills', sub: 0 });
    buildHaze(kit, 'mid', groundY - 120, 220, th.skyBottom, 0.16, 5);
  }

  // ---- landmark: windmill (mid layer, right of the fight band) ------------------
  {
    const b = kit.builder('mid', { amb: 0.86, key: 0.3, fill: 0.1, hazeColor: th.skyBottom, haze: 0.06 });
    const wx = v.x1 - 86, wy = groundY - 44;
    b.taper(wx - 34, wx + 34, wy, wy + 150, 0, -30, -14, '#f1e4cc', { top: '#fbf3e2' });
    b.cyl(wx, wy + 150, wy + 172, -14, 34, 8, '#9a5a44', { rTop: 4 });
    b.rect(wx - 9, wy + 18, wx + 9, wy + 52, 1, '#6b4630', { flat: true });
    b.rect(wx - 6, wy + 96, wx + 6, wy + 116, 1, '#6b4630', { flat: true });
    kit.emit(b, 'mid', 'deco', { name: 'mid:windmill', sub: 2 });

    const blades = kit.builder('mid', { amb: 0.9, key: 0.22, fill: 0.08, hazeColor: th.skyBottom, haze: 0.05 });
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const c = Math.cos(a), s = Math.sin(a);
      const P = (lx, ly) => [lx * c - ly * s, lx * s + ly * c, 0];
      blades.quad(P(-4, 6), P(4, 6), P(4, 96), P(-4, 96), '#8a5a3a', { flat: true });
      blades.quad(P(4, 26), P(22, 30), P(20, 92), P(4, 96), '#f4ecd8', { flat: true });
    }
    blades.disc(0, 0, 2, 7, 8, '#6b4630', { flat: true });
    const m = kit.emit(blades, 'mid', 'deco', { name: 'mid:windmill-blades', sub: 3 });
    m.position.x = wx;
    m.position.y = wy + 158;
    kit.animate((dt) => { m.rotation.z -= dt * 0.5; });
  }

  // ---- trees on the mid hills (instanced, one draw call) ------------------------
  {
    const tb = kit.builder('mid', { amb: 0.86, key: 0.28, fill: 0.08, hazeColor: th.skyBottom, haze: 0.08 });
    tb.cyl(0, 0, 26, 0, 4, 5, '#7a5230');
    tb.cone(0, 20, 74, 0, 26, 7, '#3f8f4a');
    tb.cone(0, 44, 96, 0, 20, 7, '#4fa458');
    const geo = tb.build();
    const list = [];
    for (let i = 0; i < 16; i++) {
      const x = lerp(x0 + 60, x1 - 60, (i + kit.rand() * 0.8) / 16);
      if (main && x > main.x - 50 && x < main.x + main.w + 50) continue;
      const y = groundY - 46 + Math.sin(x * 0.008 + 2) * 44 + Math.sin(x * 0.021) * 12;
      const s = 0.8 + kit.rand() * 0.7;
      list.push({ x, y, z: -6 - kit.rand() * 8, sx: s, sy: s * (0.9 + kit.rand() * 0.3), sz: s, ry: kit.rand() * 6 });
    }
    kit.instanced(geo, kit.mat('deco'), list, 'mid', { name: 'mid:trees', sub: 1 });
  }

  // ---- near ground: valley floor well below the platform, plus the mesa skirt ---
  {
    const b = kit.builder('near', { amb: 0.86, key: 0.2, fill: 0.06, hazeColor: th.skyBottom, haze: 0.03 });
    const pts = [];
    for (let x = x0; x <= x1; x += 50) {
      const y = groundY - 96 + Math.sin(x * 0.012 + 0.7) * 22 + Math.sin(x * 0.031) * 8;
      pts.push([x, y]);
    }
    b.profile(pts, y0, -10, 0, '#5aa84f', { noSides: true, top: '#6fbd62' });
    b.band(x0, x1, y0, groundY - 200, -1, '#4b8f45', '#2f5d33');
    kit.emit(b, 'near', 'deco', { name: 'near:valley', sub: 0 });

    // Mesa skirt: strictly inside the main platform's x extent and below its rect, so it can
    // never be mistaken for a walkable edge. Only for a solid ground body: under a one-way
    // body it would read as a foundation you cannot pass.
    if (main && !main.oneWay) {
      const s = kit.builder('back', { amb: 0.7, key: 0.24, fill: 0.06 });
      s.taper(main.x + 6, main.x + main.w - 6, main.y - 190, main.y, -2, -40, 70, th.soil[1], {
        frontOpts: { grad: { top: th.soil[0], bottom: th.soil[1], y0: main.y, y1: main.y - 190 } },
      });
      kit.emit(s, 'back', 'deco', { name: 'back:mesa', sub: 0 });
    }
  }

  // ---- foreground: grass tufts at the bottom corners only ----------------------
  {
    const gb = kit.builder('fore', { amb: 0.55, key: 0.12, fill: 0.02 });
    for (let i = 0; i < 5; i++) {
      const bx = (i - 2) * 7, h = 26 + (i % 2) * 10;
      gb.tri([bx - 4, 0, 0], [bx + 4, 0, 0], [bx + (i - 2) * 2.2, h, 0], i % 2 ? '#2f6b34' : '#3d8242', { flat: true });
    }
    const geo = gb.build();
    const list = [];
    for (let i = 0; i < 26; i++) {
      const left = i % 2 === 0;
      const x = left ? lerp(v.x0 - 60, v.x0 + 150, kit.rand()) : lerp(v.x1 - 150, v.x1 + 60, kit.rand());
      const y = v.y0 - 8 + kit.rand() * 16;
      const s = 0.8 + kit.rand() * 0.8;
      list.push({ x, y, z: 0, sx: s, sy: s, sz: 1, rz: (kit.rand() - 0.5) * 0.3 });
    }
    const m = kit.instanced(geo, kit.mat('fore'), list, 'fore', { name: 'fore:grass', sub: 0 });
    kit.animate((dt, t) => { m.rotation.z = Math.sin(t * 0.9) * 0.012; });
  }

  // ---- walkable geometry, straight from the stage data -------------------------
  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 8, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#5b3a22',
    detail: '#3a2416', detailEvery: 44, depth: 26, strata: '#5a3822', strataCount: 3,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
