// Item and projectile visuals. No module in the contract owns these, so shell draws them until
// `fx` claims them: if a fx instance sets `ownsProps = true`, presentation skips this layer.

const ITEM_COLORS = { heal: 0x51d88a, bat: 0xd9b382, hammer: 0x8d99ae, blaster: 0x4e8bff, bomb: 0x2b2d42 };

export function createProps(ctx) {
  const { THREE, materials, assets } = ctx;
  const parent = (ctx.layers && ctx.layers.fx) || ctx.scene;
  const group = new THREE.Group();
  group.name = 'props';
  parent.add(group);
  const disc = assets.geometries.disc;
  const itemMeshes = [];
  const projMeshes = [];

  const add = (geo, mat, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = z;
    m.visible = false;
    group.add(m);
    return m;
  };

  function update(view) {
    if (!view) return;
    let ii = 0;
    for (const it of view.items) {
      const color = ITEM_COLORS[it.kind] ?? 0xffffff;
      const m = itemMeshes[ii] || (itemMeshes[ii] = add(disc, materials.toon(color, { name: 'item' }), 4));
      ii++;
      m.visible = true;
      m.material = materials.toon(color, { name: 'item' });
      m.position.x = it.x;
      m.position.y = it.y + Math.sin(view.tick * 0.1 + (it.id || 0)) * 2;
      m.scale.setScalar(26);
    }
    for (let i = ii; i < itemMeshes.length; i++) itemMeshes[i].visible = false;

    let pi = 0;
    for (const pr of view.projectiles) {
      const owner = view.slots[pr.owner];
      const color = pr.kind === 'bomb' ? 0xffb02e : pr.kind === 'blaster' ? 0x7df9ff : (owner ? owner.playerColor : 0xffffff);
      const m = projMeshes[pi] || (projMeshes[pi] = add(disc, materials.emissive(color, 2.4), 5));
      pi++;
      m.visible = true;
      m.material = materials.emissive(color, 2.4);
      m.position.x = pr.x;
      m.position.y = pr.y;
      m.scale.setScalar(Math.max(8, (pr.r || 6) * 2));
    }
    for (let i = pi; i < projMeshes.length; i++) projMeshes[i].visible = false;
  }

  function clear() {
    for (const m of itemMeshes) m.visible = false;
    for (const m of projMeshes) m.visible = false;
  }

  return {
    group,
    update,
    clear,
    dispose() {
      clear();
      group.removeFromParent();
    },
  };
}
