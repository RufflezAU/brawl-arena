// FALLBACK UI — used only while `src/client/ui/**` (owned by `ui`) is absent. It provides the
// lobby the first minute needs (name, fighter, stage, practice against three bots), pause and
// results, and owns the menu / mute / rematch keys exactly as the real module does.

const CSS = `
.bu-ui{position:absolute;inset:0;display:none;align-items:center;justify-content:center;padding:16px;
  background:radial-gradient(ellipse at center,rgba(8,10,24,.45),rgba(8,10,24,.86));pointer-events:auto;
  font:14px/1.4 system-ui,"Segoe UI",Arial,sans-serif;color:#f2f3fa}
.bu-panel{background:rgba(16,18,38,.92);border:1px solid #343a68;border-radius:18px;padding:16px 26px 18px;
  display:flex;flex-direction:column;align-items:center;gap:10px;text-align:center;max-width:min(680px,94vw);max-height:92vh;overflow:auto}
.bu-panel h1{margin:0;font-size:clamp(24px,4.6vw,44px);letter-spacing:4px;
  background:linear-gradient(90deg,#ff5a4e,#ffd43b);-webkit-background-clip:text;background-clip:text;color:transparent}
.bu-panel h2{margin:0;font-size:20px;letter-spacing:2px}
.bu-sub{opacity:.7;letter-spacing:2px;font-size:12px;margin-top:-6px}
.bu-row{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;align-items:center}
.bu-ui button,.bu-ui input,.bu-ui select{background:#181b33;color:#f2f3fa;border:2px solid #3a4068;border-radius:10px;padding:6px 12px;font:inherit}
.bu-ui button{cursor:pointer}
.bu-ui button:hover{border-color:#6a74c0}
.bu-ui button.on{border-color:#ff5a4e;background:#3a2030}
.bu-ui button.go{background:linear-gradient(180deg,#ff6f5e,#e63e30);border-color:#ff9a8c;font-weight:800;letter-spacing:2px;padding:10px 30px}
.bu-ui input{width:190px;text-align:center;font-weight:600}
.bu-label{opacity:.7;font-size:12px;letter-spacing:2px;text-transform:uppercase}
.bu-mut{opacity:.7;font-size:12px;max-width:46ch}
.bu-table{display:grid;grid-template-columns:auto auto auto;gap:4px 12px;text-align:left;font-size:13px}
`;

export function createUi(root, ctx, api) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = document.createElement('div');
  el.className = 'bu-ui';
  root.appendChild(el);

  const listeners = new Map();
  const emit = (name, data) => {
    for (const fn of listeners.get(name) || []) fn(data);
    for (const fn of listeners.get('*') || []) fn(name, data);
  };
  const data = api.data || {};
  const FIGHTERS = data.FIGHTERS || {};
  const STAGES = data.STAGES || {};
  const settings = api.settings;
  const last = (settings && settings.last) || {};
  const pick = {
    name: (settings && settings.profile && settings.profile.name) || '',
    fighterId: FIGHTERS[last.fighterId] ? last.fighterId : Object.keys(FIGHTERS)[0] || 'blaze',
    stageId: STAGES[last.stageId] ? last.stageId : Object.keys(STAGES)[0] || 'plains',
    stocks: last.stocks || 3,
    botLevel: last.botLevel ?? 2,
  };
  let current = null;

  const h = (tag, props = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v);
    }
    for (const kid of kids) if (kid != null) node.append(kid);
    return node;
  };
  const button = (label, onClick, cls = '') => h('button', { class: cls, text: label, onclick: onClick });

  function saveLast() {
    if (settings && settings.set) settings.set({ last: { fighterId: pick.fighterId, stageId: pick.stageId, stocks: pick.stocks, botLevel: pick.botLevel } });
  }

  function startMatch() {
    saveLast();
    const others = Object.keys(FIGHTERS).filter((id) => id !== pick.fighterId);
    const slots = [{ fighterId: pick.fighterId, kind: 'human' }];
    for (let i = 0; i < 3; i++) slots.push({ fighterId: others[i % Math.max(1, others.length)] || pick.fighterId, kind: 'bot', level: pick.botLevel });
    emit('start-match', { mode: 'offline', fighterId: pick.fighterId, stageId: pick.stageId, slots, rules: { stocks: pick.stocks } });
  }

  function lobby() {
    const name = h('input', { maxlength: '12', placeholder: 'Your name', autocomplete: 'off', value: pick.name });
    name.addEventListener('input', () => {
      pick.name = name.value.slice(0, 12);
      if (settings && settings.set) settings.set({ profile: { name: pick.name } });
    });
    const fighterRow = h('div', { class: 'bu-row' });
    for (const [id, f] of Object.entries(FIGHTERS)) {
      fighterRow.append(button(f.name || id, () => { pick.fighterId = id; emit('fighter-picked', { fighterId: id }); show('lobby'); }, id === pick.fighterId ? 'on' : ''));
    }
    const stageRow = h('div', { class: 'bu-row' });
    for (const [id, s] of Object.entries(STAGES)) {
      stageRow.append(button(s.name || id, () => { pick.stageId = id; emit('stage-picked', { stageId: id }); show('lobby'); }, id === pick.stageId ? 'on' : ''));
    }
    const levelRow = h('div', { class: 'bu-row' },
      h('span', { class: 'bu-label', text: 'Bots' }),
      button('Easy', () => { pick.botLevel = 1; show('lobby'); }, pick.botLevel === 1 ? 'on' : ''),
      button('Normal', () => { pick.botLevel = 3; show('lobby'); }, pick.botLevel === 3 ? 'on' : ''),
      button('Hard', () => { pick.botLevel = 5; show('lobby'); }, pick.botLevel === 5 ? 'on' : ''),
      h('span', { class: 'bu-label', text: 'Stocks' }),
      button('1', () => { pick.stocks = 1; show('lobby'); }, pick.stocks === 1 ? 'on' : ''),
      button('3', () => { pick.stocks = 3; show('lobby'); }, pick.stocks === 3 ? 'on' : ''),
      button('5', () => { pick.stocks = 5; show('lobby'); }, pick.stocks === 5 ? 'on' : ''));
    const online = api.net
      ? h('div', { class: 'bu-row' },
        button('Create room', () => emit('room-request', { action: 'create' })),
        button('Join room', () => emit('room-request', { action: 'join', code: '' })))
      : h('div', { class: 'bu-mut', text: 'Online rooms are unavailable in this build.' });
    return h('div', { class: 'bu-panel' },
      h('h1', { text: 'BRAWL ARENA' }),
      h('div', { class: 'bu-sub', text: 'ONLINE PLATFORM FIGHTER' }),
      name,
      h('div', { class: 'bu-label', text: 'Fighter' }), fighterRow,
      h('div', { class: 'bu-label', text: 'Stage' }), stageRow,
      levelRow,
      button('PRACTICE vs 3 BOTS', startMatch, 'go'),
      online,
      h('div', { class: 'bu-mut', text: 'A/D or arrows move · W/Up/Space jump · S/Down drop · F attack · G special (hold to charge) · Esc menu · M mute' }));
  }

  function pause() {
    return h('div', { class: 'bu-panel' },
      h('h2', { text: 'PAUSED' }),
      button('Resume', () => emit('resume'), 'go'),
      button('Restart match', () => emit('restart')),
      button('Quit to lobby', () => emit('quit', { to: 'lobby' })));
  }

  function results(d = {}) {
    const rows = h('div', { class: 'bu-table' });
    for (const s of d.slots || []) {
      rows.append(
        h('span', { text: (s.place ? s.place + '. ' : '') + (s.tag || 'P' + (s.slot + 1)) }),
        h('span', { text: s.eliminated ? 'OUT' : Math.max(0, Math.round(s.health)) + '% · ' + '●'.repeat(Math.max(0, s.stocks)) }),
        h('span', { text: s.kind === 'bot' ? 'CPU' : 'YOU' }));
    }
    return h('div', { class: 'bu-panel' },
      h('h2', { text: d.draw ? 'DRAW' : d.winner != null ? 'WINNER: ' + ((d.slots || []).find((s) => s.slot === d.winner)?.tag ?? 'P' + (d.winner + 1)) : 'MATCH OVER' }),
      rows,
      h('div', { class: 'bu-row' },
        d.canRematch !== false ? button('Rematch (Enter)', () => emit('rematch'), 'go') : null,
        button('Lobby', () => emit('quit', { to: 'lobby' }))));
  }

  function generic(screen, d) {
    return h('div', { class: 'bu-panel' },
      h('h2', { text: String(screen).toUpperCase() }),
      h('div', { class: 'bu-mut', text: d && d.message ? d.message : 'This screen is provided by src/client/ui when it is present.' }),
      button('Back', () => emit('quit', { to: 'lobby' })));
  }

  function show(screen, d) {
    current = screen;
    el.innerHTML = '';
    el.style.display = 'flex';
    el.append(screen === 'lobby' ? lobby() : screen === 'pause' ? pause() : screen === 'results' ? results(d) : generic(screen, d));
  }

  function hide() {
    current = null;
    el.innerHTML = '';
    el.style.display = 'none';
  }

  function keysFor(action) {
    const b = api.bindings ? api.bindings() : null;
    return (b && b.keys && b.keys[action]) || (action === 'menu' ? ['Escape'] : action === 'mute' ? ['KeyM'] : ['Enter']);
  }

  function onKey(e) {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (keysFor('menu').includes(e.code)) {
      if (current === 'pause') emit('resume');
      else if (!current) emit('menu');
    } else if (keysFor('mute').includes(e.code)) {
      const muted = !(settings && settings.audio ? settings.audio.muted : false);
      if (api.audio && api.audio.setMuted) api.audio.setMuted(muted);
      if (settings && settings.set) settings.set({ audio: { muted } });
      emit('mute', { muted });
    } else if (keysFor('rematch').includes(e.code)) {
      if (current === 'results') emit('rematch');
    }
  }
  window.addEventListener('keydown', onKey);

  return {
    show,
    hide,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event).delete(fn);
    },
    get screen() { return current; },
    dispose() {
      window.removeEventListener('keydown', onKey);
      el.remove();
      style.remove();
    },
  };
}
