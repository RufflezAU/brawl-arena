// FALLBACK CAMERA CONTROLLER — used only while `src/client/render/camera/**` (owned by `fx`) is
// absent. Re-states the reference's framing: compact stages stay on their view rect, XL stages
// fit the living fighters inside padded bounds with damped pan and zoom and a minimum scale.
// It owns framing only; shell applies `viewRect()` to the ortho camera and adds `shake`.

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export function createCamera(stageData, settings) {
  const view = stageData.view || { minX: 0, maxX: 960, minY: -540, maxY: 0 };
  const blast = stageData.blast || { left: -150, right: 1110, top: 260, bottom: -720 };
  const baseW = Math.max(1, view.maxX - view.minX);
  const baseH = Math.max(1, view.maxY - view.minY);
  const cx0 = (view.minX + view.maxX) / 2;
  const cy0 = (view.minY + view.maxY) / 2;
  const xl = stageData.size === 'xl';
  const zmin = stageData.zmin ?? 0.55;

  let cam = { x: cx0, y: cy0, z: 1 };
  let vw = 960;
  let vh = 540;
  let shk = 0;
  let time = 0;
  const shake = { x: 0, y: 0 };
  const acc = settings && settings.accessibility ? settings.accessibility : {};

  function update(focusPoints, dt) {
    time += dt;
    const k = 1 - Math.pow(1 - 0.1, dt * 60); // reference lerp at 60 fps
    if (!xl) {
      cam.x = cx0; cam.y = cy0; cam.z = 1;
    } else {
      let x1 = 1e9; let y1 = 1e9; let x2 = -1e9; let y2 = -1e9; let n = 0;
      for (const f of focusPoints || []) {
        if (!f || f.alive === false) continue;
        if (f.x > blast.left && f.x < blast.right && f.y > blast.bottom && f.y < blast.top) {
          n++;
          x1 = Math.min(x1, f.x);
          x2 = Math.max(x2, f.x);
          y1 = Math.min(y1, f.y - 30); // feet
          y2 = Math.max(y2, f.y + 70); // head
        }
      }
      if (!n) { x1 = view.minX + 600; x2 = view.maxX - 600; y1 = view.minY + 300; y2 = view.maxY - 200; }
      x1 -= 200; x2 += 200; y1 -= 150; y2 += 150;
      const z = Math.max(zmin, Math.min(1, baseW / (x2 - x1), baseH / (y2 - y1)));
      const hw = baseW / 2 / z;
      const hh = baseH / 2 / z;
      let tx = (x1 + x2) / 2;
      let ty = (y1 + y2) / 2;
      tx = baseW <= hw * 2 ? cx0 : clamp(tx, view.minX + hw, view.maxX - hw);
      ty = baseH <= hh * 2 ? cy0 : clamp(ty, view.minY + hh, view.maxY - hh);
      cam.x += (tx - cam.x) * k;
      cam.y += (ty - cam.y) * k;
      cam.z += (z - cam.z) * (1 - Math.pow(1 - 0.08, dt * 60));
    }
    shk *= Math.pow(0.88, dt * 60);
    if (shk < 0.05) shk = 0;
    const allowed = acc.screenShake === false ? 0 : acc.reducedMotion ? 0.25 : 1;
    shake.x = Math.sin(time * 47) * shk * allowed;
    shake.y = Math.cos(time * 61) * shk * allowed;
  }

  return {
    update,
    impulse(dx = 0, dy = 0, mag = 0) {
      const m = Math.min(16, Math.max(0, mag));
      if (m > 0) shk = Math.max(shk, m);
      void dx; void dy;
    },
    viewRect() {
      return { x: cam.x, y: cam.y, w: baseW / cam.z, h: baseH / cam.z };
    },
    get zoom() { return vw / (baseW / cam.z); },
    get shake() { return shake; },
    setViewport(w, h) { vw = Math.max(1, w); vh = Math.max(1, h); },
    setAspect(aspect) { vw = 960; vh = 960 / Math.max(0.1, aspect); },
    setReducedMotion(on) { acc.reducedMotion = !!on; },
    reset() { cam = { x: cx0, y: cy0, z: 1 }; shk = 0; },
  };
}
