// Stage select. Offline: pick the arena and start. Online: the host picks, everyone
// else sees the choice being made.

import { el, button, setChildren } from '../dom.js';
import { STAGE_LIST, defaultStageId, stageById } from '../data.js';
import { buildMatchCfg, defaultBotFighters } from '../match.js';
import { netCall } from '../net.js';

export function createStageSelect(app) {
  return {
    build(data) {
      const mode = data.mode === 'online' ? 'online' : 'offline';
      const isHost = mode === 'offline' ? true : data.isHost !== false;
      const s = app.settings();
      let selected = data.stageId || s.last.stageId || defaultStageId();
      if (!stageById(selected)) selected = defaultStageId();

      const cards = new Map();
      const grid = el('div', { class: 'bui-cards bui-cards--stages' });
      for (const st of STAGE_LIST) {
        const card = button('', () => select(st.id), { disabled: !isHost, aria: st.name });
        card.className = `bui-card ${st.id === selected ? 'is-sel' : ''}`;
        card.dataset.stage = st.id;
        setChildren(card,
          el('span', { class: 'bui-row bui-row--between' },
            el('span', { class: 'bui-card__name', text: st.name }),
            el('span', { class: 'bui-badge bui-badge--ok bui-card__sel', text: 'selected' }),
          ),
          el('span', { class: 'bui-row' },
            el('span', { class: `bui-badge ${st.size === 'xl' ? 'bui-badge--xl' : ''}`, text: st.size === 'xl' ? 'XL' : 'compact' }),
            el('span', { class: 'bui-card__tag', text: `${st.platforms?.length || 0} platforms` }),
          ),
          stageMap(st),
        );
        cards.set(st.id, card);
        grid.appendChild(card);
      }

      function select(id) {
        if (!isHost) return;
        selected = id;
        for (const [sid, card] of cards) {
          card.classList.toggle('is-sel', sid === id);
          card.setAttribute('aria-pressed', String(sid === id));
        }
        app.set({ last: { stageId: id } });
        renderDetail();
        if (mode === 'online') app.emit('stage-picked', { stageId: id });
      }

      const detail = el('div', { class: 'bui-note' });
      const primaryBtn = button('', () => (mode === 'online' ? confirmOnline() : startOffline()), {
        variant: 'primary', size: mode === 'online' ? 'l' : 'xl', autofocus: true, disabled: mode === 'online' && !isHost,
      });
      const renderDetail = () => {
        const st = stageById(selected);
        detail.textContent = st
          ? `${st.name} · ${st.size === 'xl' ? 'XL arena: the camera follows the fight' : 'compact arena: fixed framing'} · ${st.platforms?.length || 0} platforms`
          : '';
        primaryBtn.textContent = mode === 'online'
          ? `Set stage: ${st?.name || ''}`
          : `START FIGHT · ${st?.name || ''}`;
      };
      renderDetail();

      const startOffline = () => {
        const cfg = buildMatchCfg({
          fighterId: data.fighterId || s.last.fighterId,
          stageId: selected,
          botFighterIds: data.bots || defaultBotFighters(data.fighterId || s.last.fighterId),
          stocks: data.stocks ?? s.last.stocks,
          botLevel: data.botLevel ?? s.last.botLevel,
        });
        app.set({ last: { stageId: selected, fighterId: cfg.fighterId } });
        app.emit('start-match', cfg);
      };

      const confirmOnline = () => {
        app.emit('stage-picked', { stageId: selected });
        netCall(app, 'setStage', [selected], 'stage');
        if (!app.back()) app.go('lobby', {});
      };

      const footer = [
        button('Back', () => app.back()),
        isHost
          ? primaryBtn
          : el('span', { class: 'bui-note', text: 'The host is choosing the stage.' }),
      ];

      const panel = el('div', { class: 'bui-panel bui-panel--wide' },
        el('div', { class: 'bui-row bui-row--between' },
          el('div', { class: 'bui-h2', text: mode === 'online' ? 'Stage (host picks)' : 'Choose a stage' }),
          el('div', { class: 'bui-hint', text: 'Esc / B to go back' }),
        ),
        !isHost ? el('div', { class: 'bui-note', text: 'Only the room host can change the stage. You can look around while you wait.' }) : null,
        grid,
        detail,
        el('div', { class: 'bui-foot' }, footer),
      );

      return {
        el: panel,
        primary: () => panel.querySelector('[data-autofocus="1"]')?.click(),
        back: () => false,
        onShow() {
          cards.get(selected)?.focus();
        },
      };
    },
  };
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, String(v));
  return n;
}

/** Schematic of the real collision data: platforms, spawns and blast bounds. */
export function stageMap(stage) {
  const blast = stage.blast || { left: 0, right: 1000, top: 600, bottom: 0 };
  const view = stage.view || {};
  const minX = Math.min(blast.left, view.minX ?? blast.left);
  const maxX = Math.max(blast.right, view.maxX ?? blast.right);
  const minY = Math.min(blast.bottom, view.minY ?? blast.bottom);
  const maxY = Math.max(blast.top, view.maxY ?? blast.top);
  const w = Math.max(1, maxX - minX);
  const h = Math.max(1, maxY - minY);
  const root = svg('svg', {
    class: 'bui-map', viewBox: `${minX} ${-maxY} ${w} ${h}`, preserveAspectRatio: 'xMidYMid meet',
    role: 'img', 'aria-label': `${stage.name} layout`,
  });
  root.appendChild(svg('rect', {
    x: blast.left, y: -blast.top, width: Math.max(1, blast.right - blast.left), height: Math.max(1, blast.top - blast.bottom),
    fill: 'none', stroke: '#ff5a6e', 'stroke-width': Math.max(4, w * 0.004), 'stroke-dasharray': `${w * 0.02} ${w * 0.015}`,
  }));
  for (const p of stage.platforms || []) {
    root.appendChild(svg('rect', {
      x: p.x, y: -(p.y + (p.h || 0)), width: Math.max(1, p.w), height: Math.max(p.h || 0, Math.max(6, h * 0.012)),
      fill: p.oneWay ? '#4e8bff' : '#8fbf5a', opacity: p.oneWay ? 0.85 : 1,
    }));
  }
  for (const sp of stage.spawns || []) {
    root.appendChild(svg('circle', { cx: sp.x, cy: -sp.y, r: Math.max(6, w * 0.008), fill: '#ffd43b' }));
  }
  return root;
}
