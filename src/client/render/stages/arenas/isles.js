// Floating Isles — sea-green rock gardens and slow aurora ribbons behind floating ledges.
// Landmark: a great floating garden island with a crystal cluster (upper right, bobbing).

import {
  createKit, buildPlatforms, buildSky, buildHaze, themeColors, mixColor, quadGeo, lerp, hot,
} from '../kit.js';

const FALLBACK = {
  skyTop: '#071a22', skyBottom: '#2c8a86', soil: ['#2f7d7a', '#12383a'], top: '#37d6a0', hi: '#9ffff0', ledge: ['#3b9a94', '#1c5555'],
};

/** Aurora curtain: a strip whose vertices are re-waved on the CPU each frame (cheap, no shader). */
function aurora(kit, layerName, yBase, height, col, phase, amp, o = {}) {
  const T = kit.T;
  const N = o.segs ?? 56;
  const { x0, x1 } = kit.bounds;
  const pos = new Float32Array((N + 1) * 2 * 3);
  const col4 = new Float32Array((N + 1) * 2 * 4);
  const idx = [];
  const c = new kit.T.Color(col);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const edge = Math.min(1, Math.min(t, 1 - t) * 6);
    col4.set([c.r, c.g, c.b, (o.alpha ?? 0.3) * edge], i * 8);
    col4.set([c.r, c.g, c.b, 0], i * 8 + 4);
    if (i < N) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
  }
  const g = new T.BufferGeometry();
  const pa = new T.BufferAttribute(pos, 3);
  pa.setUsage(T.DynamicDrawUsage);
  g.setAttribute('position', pa);
  g.setAttribute('color', new T.BufferAttribute(col4, 4));
  g.setIndex(idx);
  const mesh = kit.mesh(g, kit.mat('decoAdd'), layerName, { name: layerName + ':aurora', sub: o.sub ?? 4 });
  const k = o.k ?? 0.0038, sp = o.speed ?? 0.22;
  kit.animate((dt, t) => {
    for (let i = 0; i <= N; i++) {
      const x = lerp(x0, x1, i / N);
      const y = yBase + Math.sin(x * k + t * sp + phase) * amp + Math.sin(x * k * 2.7 - t * sp * 0.8 + phase * 1.7) * amp * 0.35;
      const h = height * (0.75 + 0.25 * Math.sin(x * k * 1.3 + phase));
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = 0;
      pos[i * 6 + 3] = x; pos[i * 6 + 4] = y + h; pos[i * 6 + 5] = 0;
    }
    pa.needsUpdate = true;
  });
  return mesh;
}

/** A floating rock islet: moss cap, tapering rock body, optional crystal. */
function islet(b, cx, cy, w, h, o = {}) {
  const rock = o.rock || '#1f5a58', moss = o.moss || '#37d6a0';
  b.taper(cx - w / 2, cx + w / 2, cy - h, cy, 0, -w * 0.3, w * 0.28, rock, { top: moss });
  b.rect(cx - w / 2, cy - 6, cx + w / 2, cy, 0.5, moss, { flat: true });
  if (o.crystal) {
    b.gem(cx + w * 0.12, cy + h * 0.34, -2, w * 0.09, h * 0.42, o.crystal, { segs: 5, phase: 0.9 });
    b.gem(cx - w * 0.16, cy + h * 0.2, -3, w * 0.06, h * 0.26, o.crystal, { segs: 5, phase: 0.3 });
  }
}

export function buildIsles(stageData, ctx) {
  const kit = createKit(stageData, ctx);
  const th = themeColors(kit.theme, FALLBACK);
  const { x0, x1, y0, y1 } = kit.bounds;
  const v = kit.viewRect;
  const plats = stageData.platforms || [];
  const main = plats.find((p) => p.main) || plats[0];
  const baseY = main ? main.y + main.h : v.y0 + 130;

  // ---- sky + aurora ----------------------------------------------------------
  const skyMid = mixColor(kit, th.skyTop, th.skyBottom, 0.55);
  buildSky(kit, th.skyTop, skyMid, th.skyBottom, { split: 0.5 });
  aurora(kit, 'sky', v.y1 - 170, 190, '#3dffb0', 0.0, 46, { alpha: 0.17, sub: 3 });
  aurora(kit, 'sky', v.y1 - 250, 210, '#5fe0ff', 2.1, 58, { alpha: 0.12, sub: 4, k: 0.0031, speed: 0.17 });
  aurora(kit, 'sky', v.y1 - 110, 150, '#9ffff0', 4.2, 34, { alpha: 0.09, sub: 5, k: 0.0052, speed: 0.3 });
  {
    const starGeo = quadGeo(kit, 1.8, 1.8, '#ffffff');
    const list = [];
    for (let i = 0; i < 44; i++) {
      const s = 0.5 + kit.rand();
      list.push({ x: lerp(x0, x1, kit.rand()), y: lerp(v.y1 - 10, v.y0 + 160, kit.rand()), z: -2, sx: s, sy: s, sz: 1, color: '#d8fff4' });
    }
    kit.instanced(starGeo, kit.mat('decoAdd'), list, 'sky', { name: 'sky:stars', sub: 2 });
  }

  // ---- far islets, hazy, drifting slowly -------------------------------------
  {
    const b = kit.builder('far', { amb: 0.85, key: 0.2, fill: 0.06, hazeColor: th.skyBottom, haze: 0.4 });
    const spots = [[-360, -120, 150, 70], [-80, -300, 110, 54], [250, -60, 130, 60], [560, -260, 100, 48], [900, -150, 150, 70], [1260, -240, 120, 56], [1540, -110, 140, 66]];
    for (const [cx, cy, w, h] of spots) islet(b, cx, cy, w, h, { rock: '#245f60', moss: '#3fb894' });
    const m = kit.emit(b, 'far', 'deco', { name: 'far:islets', sub: 0 });
    kit.animate((dt, t) => { m.position.y = Math.sin(t * 0.35) * 7; m.position.x = Math.sin(t * 0.12) * 10; });
  }
  buildHaze(kit, 'mid', v.y0 + 20, 240, th.skyBottom, 0.22, 3);

  // ---- sea far below, with a soft horizon shimmer ----------------------------
  {
    const b = kit.builder('mid', { amb: 0.9, key: 0.1, fill: 0.04, hazeColor: th.skyBottom, haze: 0.25 });
    const seaTop = v.y0 + 34;
    b.band(x0, x1, y0, seaTop, -4, '#0f3b40', '#061a20');
    const m = kit.emit(b, 'mid', 'deco', { name: 'mid:sea', sub: 1 });
    const sh = kit.builder('mid');
    for (let i = 0; i < 26; i++) {
      const sx = lerp(x0, x1, kit.rand()), sw = 40 + kit.rand() * 90;
      const sy = seaTop - 6 - kit.rand() * 26;
      sh.rect(sx, sy, sx + sw, sy + 2, -3, '#7fe6d0', { flat: true, alpha: 0.32 });
    }
    const sm = kit.emit(sh, 'mid', 'decoBlend', { name: 'mid:sea-shimmer', sub: 3 });
    kit.animate((dt, t) => { m.position.x = Math.sin(t * 0.4) * 8; sm.position.x = Math.sin(t * 0.4 + 1) * 14; });
  }

  // ---- landmark: great garden island with crystals (upper right) --------------
  {
    const b = kit.builder('near', { amb: 0.82, key: 0.3, fill: 0.1, hazeColor: th.skyBottom, haze: 0.1 });
    const cx = v.x1 - 110, cy = v.y1 - 150;
    islet(b, cx, cy, 230, 110, { rock: '#1c4f4f', moss: '#37d6a0', crystal: hot('#9ffff0', 1.6) });
    for (let i = 0; i < 5; i++) {
      const tx = cx - 90 + i * 44;
      b.cone(tx, cy, cy + 30 + (i % 2) * 14, -2, 12, 5, i % 2 ? '#2aa57f' : '#37d6a0');
    }
    const m = kit.emit(b, 'near', 'deco', { name: 'near:landmark', sub: 0 });
    kit.animate((dt, t) => { m.position.y = Math.sin(t * 0.5 + 1) * 9; });
    const g = kit.builder('near');
    g.glow(cx + 28, cy + 40, 1, 80, 18, '#9ffff0', 0.35, 0);
    const gm = kit.emit(g, 'near', 'decoAdd', { name: 'near:landmark-glow', sub: 1 });
    kit.animate((dt, t) => { gm.position.y = Math.sin(t * 0.5 + 1) * 9; gm.material.opacity = 0.7 + 0.3 * Math.sin(t * 1.3); });
  }

  // ---- mid islets, quiet behind the fight band --------------------------------
  {
    const b = kit.builder('mid', { amb: 0.85, key: 0.26, fill: 0.08, hazeColor: th.skyBottom, haze: 0.14 });
    const spots = [[-300, -330, 190, 90], [150, -470, 150, 70], [1010, -420, 200, 92], [1330, -300, 160, 74]];
    for (const [cx, cy, w, h] of spots) islet(b, cx, cy, w, h, { rock: '#226463', moss: '#34c496' });
    const m = kit.emit(b, 'mid', 'deco', { name: 'mid:islets', sub: 2 });
    kit.animate((dt, t) => { m.position.y = Math.sin(t * 0.42 + 2) * 6; });
  }

  // ---- foreground: hanging rock silhouettes in the bottom corners -------------
  {
    const b = kit.builder('fore', { amb: 0.45, key: 0.12, fill: 0.02 });
    b.taper(v.x0 - 70, v.x0 + 90, v.y0 - 40, v.y0 + 60, 0, 30, -30, '#06181c', { top: '#0b2a2c' });
    b.taper(v.x1 - 80, v.x1 + 80, v.y0 - 40, v.y0 + 44, 0, 30, -30, '#06181c', { top: '#0b2a2c' });
    kit.emit(b, 'fore', 'fore', { name: 'fore:rocks', sub: 0 });
  }

  buildPlatforms(kit, {
    cap: th.top, capHi: th.hi, capH: 8, lipH: 2.5,
    body: th.soil, slab: th.ledge, under: th.soil[1], bracket: '#12383a',
    detail: '#0c2a2c', detailEvery: 48, depth: 26, strata: '#1c5555', strataCount: 2,
  });

  return { group: kit.group, update: kit.update, dispose: kit.dispose };
}
