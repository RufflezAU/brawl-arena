// FALLBACK FX — used only while `src/client/render/fx/**` (owned by `fx`) is absent or fails to
// load. Blob contact shadows, hit sparks along the launch direction, KO bursts, off-screen KO
// edge markers, plus item and projectile visuals (no other module owns those two).

const ITEM_COLORS = { heal: 0x51d88a, bat: 0xd9b382, hammer: 0x8d99ae, blaster: 0x4e8bff, bomb: 0x2b2d42 };
const MAX_SPARKS = 128;

export function createFx(ctx) {
  const { THREE, materials, assets, lighting } = ctx;
  const parent = (ctx.layers && ctx.layers.fx) || ctx.scene;
  const group = new THREE.Group();
  group.name = 'fx';
  parent.add(group);
  const plane = assets.geometries.plane;
  const disc = assets.geometries.disc;
  const blob = lighting.blobShadow();
  const density = ctx.quality ? ctx.quality.fxDensity : 1;
  const shakeOn = !ctx.settings || !ctx.settings.accessibility || ctx.settings.accessibility.screenShake !== false;

  let stage = null;
  let view = null;
  let impulse = { any: false, dx: 0, dy: 0, mag: 0 };
  let cursor = 0;
  const sparks = [];
  const shadows = [];
  const markers = [];
  const itemMeshes = [];
  const projMeshes = [];

  const addMesh = (geo, mat, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.visible = false;
    group.add(m);
    return m;
  };

  for (let i = 0; i < MAX_SPARKS; i++) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, transparent: true, depthWrite: false, fog: false });
    sparks.push({ mesh: addMesh(plane, mat, 6), life: 0, max: 1, vx: 0, vy: 0, g: 0, size: 4 });
  }

  function spawnSpark(x, y, vx, vy, color, size, life, gravity = 0.15) {
    const p = sparks[cursor];
    cursor = (cursor + 1) % MAX_SPARKS;
    p.mesh.position.x = x;
    p.mesh.position.y = y;
    p.mesh.material.color.setHex(color);
    p.mesh.material.opacity = 1;
    p.mesh.scale.setScalar(size);
    p.mesh.visible = true;
    p.vx = vx; p.vy = vy; p.g = gravity; p.life = life; p.max = life; p.size = size;
  }

  function burst(x, y, color, count, speed, dirX = 0, dirY = 0, spread = 1) {
    const n = Math.max(2, Math.round(count * density));
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.35 + Math.random() * 0.65);
      const vx = Math.cos(a) * s * spread + dirX * speed * 0.9;
      const vy = Math.sin(a) * s * spread + dirY * speed * 0.9;
      spawnSpark(x, y, i % 3 === 0 ? 0xffffff : color, 3 + Math.random() * 4, 18 + Math.random() * 14);
    }
  }

  function pushImpulse(dx, dy, mag) {
    if (!shakeOn) return;
    if (mag > impulse.mag) impulse = { any: true, dx, dy, mag: Math.min(16, mag) };
  }

  /** `viewRect` is centre + size (contract); explicit bounds win when present. */
  function boundsOf(rect) {
    if (!rect) return null;
    return {
      minX: rect.minX ?? rect.x - rect.w / 2,
      maxX: rect.maxX ?? rect.x + rect.w / 2,
      minY: rect.minY ?? rect.y - rect.h / 2,
      maxY: rect.maxY ?? rect.y + rect.h / 2,
    };
  }

  function groundTop(x, y) {
    if (!stage) return null;
    let best = null;
    for (const p of stage.platforms) {
      const top = p.y + p.h;
      if (x > p.x - 8 && x < p.x + p.w + 8 && top <= y + 2 && (best === null || top > best)) best = top;
    }
    return best;
  }

  function handle(event, v) {
    view = v || view;
    switch (event.type) {
      case 'hit': {
        const attacker = view && view.slots ? view.slots[event.attacker] : null;
        const facing = attacker ? attacker.facing : 1;
        const rad = ((event.angle ?? 30) * Math.PI) / 180;
        const dirX = Math.cos(rad) * facing;
        const dirY = Math.sin(rad);
        const color = view && view.slots && view.slots[event.target] ? view.slots[event.target].playerColor : 0xffffff;
        burst(event.x, event.y, color, 8 + (event.damage | 0), Math.min(14, 4 + (event.kb || 0) * 0.6), dirX, dirY, 0.45);
        pushImpulse(dirX, dirY, Math.min(14, (event.kb || 0) * 0.7));
        break;
      }
      case 'ko': {
        const color = view && view.slots ? view.slots[event.slot].playerColor : 0xffffff;
        const rect = boundsOf(view && view.camera ? view.camera.viewRect : null);
        let x = event.x;
        let y = event.y;
        if (rect) {
          const m = 14;
          x = Math.max(rect.minX + m, Math.min(rect.maxX - m, x));
          y = Math.max(rect.minY + m, Math.min(rect.maxY - m, y));
        }
        burst(x, y, color, 36, 16, event.dirX || 0, event.dirY || 0, 0.8);
        pushImpulse(event.dirX || 0, event.dirY || 0, 16);
        if (rect && (event.x < rect.minX || event.x > rect.maxX || event.y < rect.minY || event.y > rect.maxY)) {
          const mesh = addMesh(plane, materials.emissive(color, 2.4), 10);
          mesh.visible = true;
          markers.push({ mesh, x: event.x, y: event.y, life: 90, max: 90, color });
        }
        break;
      }
      case 'explosion':
        burst(event.x, event.y, 0xffb02e, 30, 14, 0, 0, 1);
        pushImpulse(0, 1, 10);
        break;
      case 'jump':
      case 'double_jump':
        burst(event.x, event.y, 0xdcdcdc, 4, 2.5, 0, -0.3, 1);
        break;
      case 'land':
        burst(event.x, event.y, 0xdcdcdc, 6, 3, 0, 0.2, 1);
        break;
      case 'pickup':
        burst(event.x, event.y, 0xffffff, 8, 5, 0, 0.4, 1);
        break;
      default:
        break;
    }
  }

  function update(dt) {
    for (const p of sparks) {
      if (p.life <= 0) continue;
      p.life -= dt * 60;
      if (p.life <= 0) { p.mesh.visible = false; continue; }
      p.mesh.position.x += p.vx * dt * 60;
      p.mesh.position.y += p.vy * dt * 60;
      p.vy -= p.g * dt * 60;
      p.vx *= Math.pow(0.98, dt * 60);
      const k = p.life / p.max;
      p.mesh.material.opacity = Math.min(1, k * 1.6);
      p.mesh.scale.setScalar(p.size * (0.5 + k * 0.5));
    }

    for (let i = markers.length - 1; i >= 0; i--) {
      const mk = markers[i];
      mk.life -= dt * 60;
      if (mk.life <= 0) { mk.mesh.removeFromParent(); mk.mesh.material.dispose(); markers.splice(i, 1); continue; }
      const rect = boundsOf(view && view.camera ? view.camera.viewRect : null);
      if (rect) {
        const m = 22;
        mk.mesh.position.x = Math.max(rect.minX + m, Math.min(rect.maxX - m, mk.x));
        mk.mesh.position.y = Math.max(rect.minY + m, Math.min(rect.maxY - m, mk.y));
      }
      const pulse = 1 + 0.25 * Math.sin(mk.life * 0.4);
      mk.mesh.scale.setScalar(26 * pulse);
      mk.mesh.material.opacity = Math.min(1, mk.life / 20);
    }

    if (!view) return;

    // blob contact shadows
    let si = 0;
    for (const s of view.slots) {
      if (s.eliminated || s.respawnTicks > 0) continue;
      const top = groundTop(s.x, s.y);
      if (top === null) continue;
      const height = Math.max(0, s.y - top);
      const m = shadows[si] || (shadows[si] = addMesh(plane, blob.material, 2));
      si++;
      m.visible = true;
      const k = Math.max(0.35, 1 - height / 260);
      m.position.x = s.x;
      m.position.y = top + 0.5;
      m.scale.set(52 * k, 12 * k, 1);
    }
    for (let i = si; i < shadows.length; i++) shadows[i].visible = false;

    // items
    let ii = 0;
    for (const it of view.items) {
      const color = ITEM_COLORS[it.kind] ?? 0xffffff;
      const m = itemMeshes[ii] || (itemMeshes[ii] = addMesh(disc, materials.toon(color), 4));
      ii++;
      m.visible = true;
      m.material = materials.toon(color);
      m.position.x = it.x;
      m.position.y = it.y + Math.sin(view.tick * 0.1 + it.id) * 2;
      m.scale.setScalar(26);
    }
    for (let i = ii; i < itemMeshes.length; i++) itemMeshes[i].visible = false;

    // projectiles
    let pi = 0;
    for (const pr of view.projectiles) {
      const owner = view.slots[pr.owner];
      const color = pr.kind === 'bomb' ? 0xffb02e : pr.kind === 'blaster' ? 0x7df9ff : (owner ? owner.playerColor : 0xffffff);
      const m = projMeshes[pi] || (projMeshes[pi] = addMesh(disc, materials.emissive(color, 2.4), 5));
      pi++;
      m.visible = true;
      m.material = materials.emissive(color, 2.4);
      m.position.x = pr.x;
      m.position.y = pr.y;
      m.scale.setScalar(Math.max(6, (pr.r || 6) * 2));
    }
    for (let i = pi; i < projMeshes.length; i++) projMeshes[i].visible = false;
  }

  return {
    group,
    handle,
    frame(v, dt) { view = v; update(dt); },
    update,
    setStage(stageData) { stage = stageData; },
    takeImpulse() {
      const out = impulse;
      impulse = { any: false, dx: 0, dy: 0, mag: 0 };
      return out;
    },
    clear() {
      for (const p of sparks) { p.life = 0; p.mesh.visible = false; }
      for (const mk of markers) { mk.mesh.removeFromParent(); mk.mesh.material.dispose(); }
      markers.length = 0;
      impulse = { any: false, dx: 0, dy: 0, mag: 0 };
    },
    dispose() {
      this.clear();
      for (const p of sparks) p.mesh.material.dispose();
      group.removeFromParent();
    },
  };
}
