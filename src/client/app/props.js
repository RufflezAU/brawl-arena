// Item and projectile visuals. No module in the contract owns these, so shell draws them until
// `fx` claims them: if a fx instance sets `ownsProps = true`, presentation skips this layer.
//
// Every pickup is a distinct silhouette built from the shared geometry set (plus sign, bat,
// hammer, blaster, bomb with a blinking fuse), so an item reads without relying on colour.
// Projectiles are oriented along their velocity and scale with the simulation's radius, so a
// charged special is visibly bigger than a tapped one.

const ITEM_BUILDERS = {
  heal(g, m) {
    const plate = m.disc(0xf4f6ff, 15);
    const bar = m.box(0x51d88a, 20, 6, 6);
    const stem = m.box(0x51d88a, 6, 20, 6);
    bar.position.z = 3; stem.position.z = 3;
    g.add(plate, bar, stem);
  },
  bat(g, m) {
    const body = m.cyl(0xd9b382, 7, 40);
    const grip = m.cyl(0x6b4a3a, 5, 12);
    body.rotation.z = 0.6; grip.rotation.z = 0.6;
    grip.position.set(-12, -9, 0);
    g.add(body, grip);
  },
  hammer(g, m) {
    const shaft = m.box(0x6b4a3a, 5, 34, 5);
    const head = m.box(0x8d99ae, 26, 14, 14);
    shaft.rotation.z = 0.5; head.rotation.z = 0.5;
    head.position.set(8, 12, 0);
    g.add(shaft, head);
  },
  blaster(g, m) {
    const body = m.box(0x4a5568, 24, 12, 10);
    const barrel = m.box(0x7df9ff, 16, 5, 5);
    const grip = m.box(0x2d3748, 7, 12, 8);
    barrel.position.set(18, 2, 0);
    grip.position.set(-6, -10, 0);
    g.add(body, barrel, grip);
  },
  bomb(g, m) {
    const shell = m.sphere(0x2b2d42, 26);
    const cap = m.box(0x8d99ae, 8, 6, 8);
    cap.position.set(0, 14, 0);
    const fuse = m.box(0xffb02e, 3, 10, 3);
    fuse.position.set(0, 21, 0);
    fuse.material = m.emissive(0xffb02e, 2.4);
    g.add(shell, cap, fuse);
    g.userData.fuse = fuse;
  },
};

export function createProps(ctx) {
  const { THREE, materials, assets } = ctx;
  const parent = (ctx.layers && ctx.layers.fx) || ctx.scene;
  const root = new THREE.Group();
  root.name = 'props';
  parent.add(root);

  const geo = assets.geometries;
  const m = {
    disc: (color, size) => {
      const mesh = new THREE.Mesh(geo.disc, materials.toon(color, { name: 'prop' }));
      mesh.scale.setScalar(size);
      return mesh;
    },
    box: (color, sx, sy, sz) => {
      const mesh = new THREE.Mesh(geo.box, materials.toon(color, { name: 'prop' }));
      mesh.scale.set(sx, sy, sz);
      return mesh;
    },
    cyl: (color, radius, length) => {
      const mesh = new THREE.Mesh(geo.cylinder, materials.toon(color, { name: 'prop' }));
      mesh.scale.set(radius * 2, length, radius * 2);
      return mesh;
    },
    sphere: (color, size) => {
      const mesh = new THREE.Mesh(geo.sphere, materials.toon(color, { name: 'prop' }));
      mesh.scale.setScalar(size);
      return mesh;
    },
    emissive: (color, intensity) => {
      const mesh = new THREE.Mesh(geo.box, materials.emissive(color, intensity));
      mesh.scale.set(1, 1, 1);
      return mesh;
    },
  };

  const itemPool = {};
  const itemLive = [];
  const projPool = {};
  const projLive = [];

  function takeItem(kind) {
    const pool = itemPool[kind] || (itemPool[kind] = []);
    const g = pool.pop() || new THREE.Group();
    if (!g.children.length) {
      (ITEM_BUILDERS[kind] || ITEM_BUILDERS.heal)(g, m);
      g.userData.kind = kind;
    }
    g.visible = true;
    root.add(g);
    return g;
  }

  function takeProjectile(kind) {
    const pool = projPool[kind] || (projPool[kind] = []);
    const g = pool.pop() || new THREE.Group();
    if (!g.children.length) {
      if (kind === 'bomb') {
        const shell = m.sphere(0x2b2d42, 1);
        const fuse = m.emissive(0xffb02e, 2.4);
        fuse.scale.set(0.25, 0.6, 0.25);
        fuse.position.set(0, 0.7, 0);
        g.add(shell, fuse);
        g.userData.fuse = fuse;
      } else if (kind === 'blaster') {
        const bolt = m.emissive(0x7df9ff, 2.4);
        bolt.scale.set(1, 0.35, 0.35);
        g.add(bolt);
      } else {
        const core = m.emissive(0xffffff, 2.6);
        core.scale.set(0.45, 0.45, 0.45);
        const halo = new THREE.Mesh(geo.disc, materials.emissive(0xffffff, 2.4));
        halo.scale.setScalar(1);
        g.add(halo, core);
        g.userData.halo = halo;
      }
      g.userData.kind = kind;
    }
    g.visible = true;
    root.add(g);
    return g;
  }

  function update(view) {
    if (!view) return;

    // --- items: one live group per visible item -----------------------------------------
    let n = 0;
    for (const it of view.items) {
      const live = itemLive[n] || (itemLive[n] = { kind: null, group: null });
      if (live.kind !== it.kind) {
        if (live.group) { live.group.visible = false; root.remove(live.group); if (live.pool) live.pool.push(live.group); }
        live.kind = it.kind;
        live.pool = itemPool[it.kind] || (itemPool[it.kind] = []);
        live.group = takeItem(it.kind);
      }
      n++;
      const g = live.group;
      g.position.x = it.x;
      g.position.y = it.y + Math.sin(view.tick * 0.1 + (it.id || 0)) * 2;
      if (g.userData.fuse) {
        // The fuse blinks faster as it runs down.
        const fuse = it.fuseTicks > 0 ? it.fuseTicks : 60;
        g.userData.fuse.visible = Math.floor(view.tick / Math.max(2, fuse / 12)) % 2 === 0;
      }
    }
    for (let i = n; i < itemLive.length; i++) {
      const live = itemLive[i];
      if (live.group) {
        live.group.visible = false;
        root.remove(live.group);
        if (live.pool) live.pool.push(live.group);
        live.group = null;
        live.kind = null;
        live.pool = null;
      }
    }

    // --- projectiles: oriented along their velocity, sized by the sim's radius -----------
    let p = 0;
    for (const pr of view.projectiles) {
      const kind = pr.kind || 'special';
      const live = projLive[p] || (projLive[p] = { kind: null, group: null });
      if (live.kind !== kind) {
        if (live.group) { live.group.visible = false; root.remove(live.group); if (live.pool) live.pool.push(live.group); }
        live.kind = kind;
        live.pool = projPool[kind] || (projPool[kind] = []);
        live.group = takeProjectile(kind);
      }
      p++;
      const g = live.group;
      const owner = view.slots[pr.owner];
      const color = kind === 'bomb' ? 0xffb02e : kind === 'blaster' ? 0x7df9ff : (owner ? owner.playerColor : 0xffffff);
      g.position.x = pr.x;
      g.position.y = pr.y;
      g.rotation.z = Math.atan2(pr.vy || 0, pr.vx || 1);
      const r = Math.max(4, pr.r || 6);
      if (kind === 'bomb') {
        g.scale.setScalar(r);
        if (g.userData.fuse) g.userData.fuse.visible = Math.floor(view.tick / Math.max(2, (pr.life || 60) / 12)) % 2 === 0;
      } else if (kind === 'blaster') {
        g.scale.set(r * 2.4, r * 2.4, r * 2.4);
      } else {
        g.scale.setScalar(r * 2);
        if (g.userData.halo) g.userData.halo.material = materials.emissive(color, 2.4);
      }
    }
    for (let i = p; i < projLive.length; i++) {
      const live = projLive[i];
      if (live.group) {
        live.group.visible = false;
        root.remove(live.group);
        if (live.pool) live.pool.push(live.group);
        live.group = null;
        live.kind = null;
        live.pool = null;
      }
    }
  }

  function clear() {
    for (const list of [itemLive, projLive]) {
      for (const live of list) {
        if (!live.group) continue;
        live.group.visible = false;
        root.remove(live.group);
        if (live.pool) live.pool.push(live.group);
        live.group = null;
        live.kind = null;
        live.pool = null;
      }
    }
  }

  return {
    group: root,
    update,
    clear,
    dispose() {
      clear();
      root.removeFromParent();
    },
  };
}
