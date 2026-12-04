// FALLBACK HUD — used only while `src/client/hud/**` (owned by `hud`) is absent. DOM based, so
// it stays anchored while the camera moves: per-player cards (health, stocks, held item), a
// numbered marker above every fighter, a banner for `announce()`, and a minimap on XL stages.

const CSS = `
.bh-hud{position:absolute;inset:0;pointer-events:none;font:600 13px/1.2 system-ui,"Segoe UI",Arial,sans-serif;color:#f2f3fa}
.bh-cards{position:absolute;left:0;right:0;bottom:10px;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;padding:0 10px}
.bh-card{background:rgba(12,14,32,.82);border:1px solid #343a68;border-radius:10px;padding:5px 9px;min-width:104px;display:flex;gap:7px;align-items:center}
.bh-chip{width:12px;height:26px;border-radius:4px;flex:none}
.bh-tag{font-size:11px;letter-spacing:1px;opacity:.85}
.bh-hp{font-size:17px;font-weight:800}
.bh-stocks{font-size:11px;letter-spacing:2px}
.bh-item{font-size:11px;opacity:.8}
.bh-marker{position:absolute;transform:translate(-50%,-100%);font-size:11px;font-weight:800;padding:1px 5px;border-radius:6px;background:rgba(12,14,32,.8);border:1px solid currentColor;white-space:nowrap}
.bh-banner{position:absolute;left:0;right:0;top:32%;text-align:center;font-size:clamp(26px,6vw,64px);font-weight:900;letter-spacing:6px;text-shadow:0 4px 0 rgba(0,0,0,.55);opacity:0;transition:opacity .25s ease}
.bh-banner.on{opacity:1}
.bh-mini{position:absolute;right:12px;top:12px;border-radius:8px;background:rgba(8,10,22,.62);border:1px solid #343a68}
`;

export function createHud(root, ctx) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const el = document.createElement('div');
  el.className = 'bh-hud';
  const cardsEl = document.createElement('div');
  cardsEl.className = 'bh-cards';
  const banner = document.createElement('div');
  banner.className = 'bh-banner';
  const mini = document.createElement('canvas');
  mini.className = 'bh-mini';
  mini.width = 150;
  mini.height = 90;
  mini.style.display = 'none';
  el.append(cardsEl, banner, mini);
  root.appendChild(el);

  const cards = [];
  const markers = [];
  let bannerTimer = 0;
  let stage = null;
  const hex = (c) => '#' + (typeof c === 'number' ? c : 0xffffff).toString(16).padStart(6, '0');

  function ensure(slot) {
    if (cards[slot]) return cards[slot];
    const card = document.createElement('div');
    card.className = 'bh-card';
    const chip = document.createElement('div');
    chip.className = 'bh-chip';
    const text = document.createElement('div');
    const tag = document.createElement('div');
    tag.className = 'bh-tag';
    const hp = document.createElement('div');
    hp.className = 'bh-hp';
    const stocks = document.createElement('div');
    stocks.className = 'bh-stocks';
    const item = document.createElement('div');
    item.className = 'bh-item';
    text.append(tag, hp, stocks, item);
    card.append(chip, text);
    cardsEl.appendChild(card);
    const marker = document.createElement('div');
    marker.className = 'bh-marker';
    el.appendChild(marker);
    const entry = { card, chip, tag, hp, stocks, item, marker, last: {} };
    cards[slot] = entry;
    markers[slot] = marker;
    return entry;
  }

  function setText(node, key, value, entry) {
    if (entry.last[key] === value) return;
    entry.last[key] = value;
    node.textContent = value;
  }

  function update(view, cameraInfo) {
    const w = root.clientWidth || 1;
    const h = root.clientHeight || 1;
    const rect = (cameraInfo && cameraInfo.viewRect) || view.camera.viewRect;
    // `viewRect` is centre + size (contract); prefer its explicit bounds when present.
    const minX = rect.minX ?? rect.x - rect.w / 2;
    const maxX = rect.maxX ?? rect.x + rect.w / 2;
    const minY = rect.minY ?? rect.y - rect.h / 2;
    const maxY = rect.maxY ?? rect.y + rect.h / 2;
    for (const s of view.slots) {
      const e = ensure(s.slot);
      const color = hex(s.playerColor);
      if (e.last.color !== color) { e.last.color = color; e.chip.style.background = color; e.marker.style.color = color; }
      setText(e.tag, 'tag', s.tag + (s.isLocal ? ' ▶' : ''), e);
      setText(e.hp, 'hp', Math.max(0, Math.round(s.health)) + '%', e);
      setText(e.stocks, 'stocks', s.eliminated ? 'OUT' : '●'.repeat(Math.max(0, s.stocks)), e);
      setText(e.item, 'item', s.heldItem ? s.heldItem + (s.itemAmmo ? ' ×' + s.itemAmmo : '') : '', e);
      const visible = !s.eliminated && s.respawnTicks === 0;
      e.card.style.opacity = s.eliminated ? '0.45' : '1';
      e.marker.style.display = visible ? 'block' : 'none';
      if (visible) {
        const sx = ((s.x - minX) / rect.w) * w;
        const sy = (1 - (s.y + 70 - minY) / rect.h) * h;
        e.marker.style.left = sx + 'px';
        e.marker.style.top = sy + 'px';
        setText(e.marker, 'marker', String(s.slot + 1), e);
      }
    }
    for (let i = view.slots.length; i < cards.length; i++) {
      if (cards[i]) { cards[i].card.style.display = 'none'; markers[i].style.display = 'none'; }
    }

    // minimap (XL stages only)
    const xl = stage && stage.size === 'xl';
    mini.style.display = xl ? 'block' : 'none';
    if (xl) {
      const v = stage.view;
      const vw = Math.max(1, v.maxX - v.minX);
      const vh = Math.max(1, v.maxY - v.minY);
      const mh = Math.round(150 * (vh / vw));
      if (mini.height !== mh) mini.height = mh;
      const g = mini.getContext('2d');
      const k = 150 / vw;
      g.clearRect(0, 0, 150, mh);
      g.fillStyle = 'rgba(255,255,255,.5)';
      for (const p of stage.platforms) g.fillRect((p.x - v.minX) * k, (v.maxY - (p.y + p.h)) * k, Math.max(2, p.w * k), 2);
      for (const s of view.slots) {
        if (s.eliminated) continue;
        g.fillStyle = hex(s.playerColor);
        g.beginPath();
        g.arc(Math.max(0, Math.min(150, (s.x - v.minX) * k)), Math.max(0, Math.min(mh, (v.maxY - s.y) * k)), s.isLocal ? 3.6 : 2.6, 0, 7);
        g.fill();
      }
      g.strokeStyle = 'rgba(255,255,255,.6)';
      g.strokeRect((minX - v.minX) * k, (v.maxY - maxY) * k, (maxX - minX) * k, (maxY - minY) * k);
    }
  }

  function announce(text) {
    banner.textContent = text;
    banner.classList.add('on');
    bannerTimer = 90;
  }

  return {
    update,
    announce,
    setStage(stageData) { stage = stageData; },
    tick(dt) {
      if (bannerTimer > 0) {
        bannerTimer -= dt * 60;
        if (bannerTimer <= 0) banner.classList.remove('on');
      }
    },
    dispose() {
      el.remove();
      style.remove();
    },
  };
}
