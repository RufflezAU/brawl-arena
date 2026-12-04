// FALLBACK STAGE — used only while `src/client/render/stages/**` (owned by `stages`) is absent
// or fails to load. Builds walkable geometry straight from `stageData.platforms` (top surface is
// exactly `y + h`, x extent exactly `x .. x + w`, nothing drawn above a lip) plus a sky and two
// hill layers that trail the camera through `ctx.parallax`.

export function buildStage(stageData, ctx) {
  const { THREE, materials, lighting, parallax } = ctx;
  const group = new THREE.Group();
  group.name = 'stage:' + stageData.id;
  const own = []; // geometries created here
  const theme = stageData.theme || {};
  const view = stageData.view || { minX: 0, maxX: 960, minY: -540, maxY: 0 };
  const cx = (view.minX + view.maxX) / 2;
  const cy = (view.minY + view.maxY) / 2;
  const vw = Math.max(1, view.maxX - view.minX);
  const vh = Math.max(1, view.maxY - view.minY);

  const skyTop = theme.sky ? theme.sky[0] : '#1b2550';
  const skyBottom = theme.sky ? theme.sky[1] : '#c9d8f2';
  const soil = theme.soil || ['#8a5a3a', '#4a2f20'];
  const capColor = theme.top || '#4fbf5a';
  const hiColor = theme.hi || '#9be89f';

  // --- sky: screen-locked gradient -------------------------------------------------------
  const skyGeo = new THREE.PlaneGeometry(vw + 1600, vh + 1200);
  lighting.bakeShading(skyGeo, { top: skyTop, bottom: skyBottom, bands: 0, underside: 0 });
  own.push(skyGeo);
  const sky = new THREE.Mesh(skyGeo, materials.flat(0xffffff, { vertexColors: true, fog: false, depthWrite: false }));
  sky.position.set(cx, cy, -220);
  sky.renderOrder = -10;
  group.add(sky);
  if (parallax) parallax.add(sky, 1);

  // --- two hill silhouettes, trailing the camera ----------------------------------------
  const hills = [];
  const hillSpecs = [
    { z: -180, follow: 0.35, height: vh * 0.34, color: skyBottom, darken: 0.55, seed: 1.7 },
    { z: -120, follow: 0.2, height: vh * 0.22, color: skyBottom, darken: 0.78, seed: 4.1 },
  ];
  for (const spec of hillSpecs) {
    const segs = 48;
    const w = vw + 1400;
    const pos = [];
    const col = [];
    const base = new THREE.Color(spec.color).multiplyScalar(spec.darken);
    const top = new THREE.Color(spec.color).lerp(new THREE.Color(skyTop), 0.25);
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const x0 = -w / 2 + w * t0;
      const x1 = -w / 2 + w * t1;
      const h0 = spec.height * (0.55 + 0.45 * Math.sin(t0 * 9 + spec.seed) * Math.cos(t0 * 3.1 + spec.seed * 2));
      const h1 = spec.height * (0.55 + 0.45 * Math.sin(t1 * 9 + spec.seed) * Math.cos(t1 * 3.1 + spec.seed * 2));
      const y0 = -vh / 2 - 200;
      pos.push(x0, y0, 0, x1, y0, 0, x1, y0 + h1, 0);
      pos.push(x0, y0, 0, x1, y0 + h1, 0, x0, y0 + h0, 0);
      for (const c of [base, base, top, base, top, top]) col.push(c.r, c.g, c.b);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    own.push(geo);
    const mesh = new THREE.Mesh(geo, materials.flat(0xffffff, { vertexColors: true, fog: false }));
    mesh.position.set(cx, cy, spec.z);
    group.add(mesh);
    hills.push(mesh);
    if (parallax) parallax.add(mesh, spec.follow);
  }

  // --- walkable geometry: exact collision rects -----------------------------------------
  const bodyGeo = new THREE.BoxGeometry(1, 1, 1);
  lighting.bakeShading(bodyGeo, { top: soil[0], bottom: soil[1], bands: 4, underside: 0.5 });
  const capGeo = new THREE.BoxGeometry(1, 1, 1);
  lighting.bakeShading(capGeo, { top: capColor, bottom: capColor, bands: 0, underside: 0 });
  const hiGeo = new THREE.BoxGeometry(1, 1, 1);
  own.push(bodyGeo, capGeo, hiGeo);
  const bodyMat = materials.flat(0xffffff, { vertexColors: true, fog: false });
  const hiMat = materials.flat(hiColor, { fog: false });

  const CAP_H = 8;
  const HI_H = 3;
  const DEPTH = 44;
  for (const p of stageData.platforms) {
    const top = p.y + p.h;
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.scale.set(p.w, p.h, DEPTH);
    body.position.set(p.x + p.w / 2, p.y + p.h / 2, 0);
    group.add(body);

    const cap = new THREE.Mesh(capGeo, bodyMat);
    cap.scale.set(p.w, CAP_H, DEPTH + 8);
    cap.position.set(p.x + p.w / 2, top - CAP_H / 2, 0);
    group.add(cap);

    const hi = new THREE.Mesh(hiGeo, hiMat);
    hi.scale.set(p.w, HI_H, DEPTH + 12);
    hi.position.set(p.x + p.w / 2, top - HI_H / 2, 0);
    group.add(hi);
  }

  if (ctx.scene && ctx.scene.setHaze && theme.haze) ctx.scene.setHaze(theme.haze, -80, -520);
  if (lighting && theme.lighting) lighting.setTheme(theme.lighting);

  let time = 0;
  return {
    group,
    update(dt) {
      time += dt;
      for (let i = 0; i < hills.length; i++) {
        hills[i].rotation.z = Math.sin(time * 0.05 + i) * 0.002; // barely-there drift, decorative only
      }
    },
    dispose() {
      if (parallax) for (const m of [sky, ...hills]) parallax.remove(m);
      group.removeFromParent();
      for (const g of own) g.dispose();
    },
  };
}
