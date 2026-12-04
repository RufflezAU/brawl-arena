// Settings: graphics, audio, accessibility and input remapping with the active
// keyboard and pad bindings shown for every action.

import { el, button, kbd, keyLabel, padLabel } from '../dom.js';
import { ACTION_LIST, actionLabel } from '../data.js';
import { GRAPHICS_TIERS, PIXEL_RATIO_CAPS } from '../settings-model.js';
import { clearBinding, labelsFor, readBindings, remapBinding, resetBindings } from '../bindings.js';

const TABS = [
  { id: 'graphics', label: 'Graphics' },
  { id: 'audio', label: 'Audio' },
  { id: 'accessibility', label: 'Accessibility' },
  { id: 'controls', label: 'Controls' },
  { id: 'practice', label: 'Practice' },
];

export function createSettingsScreen(app) {
  return {
    build(data) {
      let tab = TABS.some((t) => t.id === data.tab) ? data.tab : (data.tab || 'graphics');
      const syncers = [];
      const cleanups = [];
      const body = el('div', { class: 'bui-col' });
      const tabsEl = el('div', { class: 'bui-tabs', role: 'tablist' });
      const status = el('div', { class: 'bui-hint', role: 'status' });

      const renderTabs = () => {
        tabsEl.replaceChildren(...TABS.map((t) => {
          const b = button(t.label, () => {
            tab = t.id;
            renderTabs();
            renderBody();
          });
          b.classList.add('bui-tab');
          b.classList.toggle('is-sel', t.id === tab);
          b.setAttribute('role', 'tab');
          b.setAttribute('aria-selected', String(t.id === tab));
          return b;
        }));
      };

      const renderBody = () => {
        for (const dispose of cleanups.splice(0)) {
          try {
            dispose();
          } catch { /* ignore */ }
        }
        syncers.length = 0;
        const ctx = { app, syncers, cleanups, rebuild: renderBody, status };
        const build = tab === 'graphics' ? graphicsTab
          : tab === 'audio' ? audioTab
            : tab === 'accessibility' ? accessibilityTab
              : tab === 'practice' ? practiceTab
                : controlsTab;
        body.replaceChildren(...build(ctx));
      };

      renderTabs();
      renderBody();

      const off = app.model.onChange(() => {
        for (const sync of syncers) {
          try {
            sync();
          } catch { /* a control that cannot resync is rebuilt on the next tab switch */ }
        }
      });

      const panel = el('div', { class: 'bui-panel' },
        el('div', { class: 'bui-row bui-row--between' },
          el('div', { class: 'bui-h2', text: 'Settings' }),
          el('div', { class: 'bui-hint', text: 'Esc / B to go back' }),
        ),
        tabsEl,
        body,
        status,
        el('div', { class: 'bui-foot' },
          button('Back', () => app.back(), { variant: 'primary', autofocus: true }),
          el('span', { class: 'bui-hint', text: 'Settings are saved in this browser.' }),
        ),
      );

      return {
        el: panel,
        back: () => false,
        primary: () => app.back(),
        dispose() {
          off();
          for (const dispose of cleanups.splice(0)) {
            try {
              dispose();
            } catch { /* ignore */ }
          }
        },
      };
    },
  };
}

// ------------------------------------------------------------------ tabs

function graphicsTab({ app, syncers }) {
  const s = app.settings();
  return [
    el('div', { class: 'bui-h3', text: 'Graphics' }),
    field('Quality tier', segmented({
      app,
      syncers,
      options: GRAPHICS_TIERS.map((t) => ({ value: t, label: t })),
      get: () => app.settings().graphics.tier,
      set: (v) => app.set({ graphics: { tier: v } }),
    }), 'Auto detects your GPU. Low is tuned for integrated graphics.'),
    field('Resolution cap', segmented({
      app,
      syncers,
      options: PIXEL_RATIO_CAPS.map((v) => ({ value: v, label: `${v}×` })),
      get: () => app.settings().graphics.pixelRatioCap,
      set: (v) => app.set({ graphics: { pixelRatioCap: v } }),
    }), 'Caps the drawing buffer on high-DPI screens.'),
    field('Dynamic shadows', toggle({
      app,
      syncers,
      label: 'Shadows',
      get: () => app.settings().graphics.shadows,
      set: (v) => app.set({ graphics: { shadows: v } }),
    })),
    field('Bloom', toggle({
      app,
      syncers,
      label: 'Post-processing bloom',
      get: () => app.settings().graphics.bloom,
      set: (v) => app.set({ graphics: { bloom: v } }),
    }), 'Reserved for emissive accents; the image is designed to read without it.'),
    el('div', { class: 'bui-note', text: `Current: tier ${s.graphics.tier}, ${s.graphics.pixelRatioCap}× cap.` }),
  ];
}

function audioTab({ app, syncers }) {
  return [
    el('div', { class: 'bui-h3', text: 'Audio' }),
    field('Music volume', slider({
      app,
      syncers,
      get: () => app.settings().audio.music,
      set: (v) => app.set({ audio: { music: v } }),
      label: 'Music volume',
    })),
    field('Effects volume', slider({
      app,
      syncers,
      get: () => app.settings().audio.sfx,
      set: (v) => app.set({ audio: { sfx: v } }),
      label: 'Effects volume',
    })),
    field('Mute everything', toggle({
      app,
      syncers,
      label: 'Muted',
      get: () => app.settings().audio.muted,
      set: (v) => app.set({ audio: { muted: v } }),
    }), 'The mute key (M by default) toggles this from anywhere.'),
    el('div', { class: 'bui-row' },
      button('Test effect', () => app.sfx('hit'), { size: 's' }),
      button('Test music', () => app.api?.audio?.startMusic?.('menu'), { size: 's' }),
    ),
  ];
}

function accessibilityTab({ app, syncers }) {
  const source = app.model.reducedMotionSource?.();
  return [
    el('div', { class: 'bui-h3', text: 'Accessibility' }),
    field('Reduced motion', toggle({
      app,
      syncers,
      label: 'Reduce motion',
      get: () => !!app.settings().accessibility.reducedMotion,
      set: (v) => app.set({ accessibility: { reducedMotion: v } }),
    }), source === 'browser'
      ? 'Started from your system "reduce motion" setting.'
      : 'Calms camera motion, screen shake and UI animation.'),
    field('Screen shake', toggle({
      app,
      syncers,
      label: 'Shake',
      get: () => app.settings().accessibility.screenShake,
      set: (v) => app.set({ accessibility: { screenShake: v } }),
    })),
    field('Flash effects', toggle({
      app,
      syncers,
      label: 'Flashes',
      get: () => app.settings().accessibility.flashes,
      set: (v) => app.set({ accessibility: { flashes: v } }),
    }), 'Turn off to remove bright impact flashes. KO cues stay readable without them.'),
  ];
}

function practiceTab({ app, syncers }) {
  return [
    el('div', { class: 'bui-h3', text: 'Practice' }),
    field('Practice overlay', toggle({
      app,
      syncers,
      label: 'Show practice overlay',
      get: () => !!app.settings().debug?.practiceOverlay,
      set: (v) => {
        app.set({ debug: { practiceOverlay: v } });
        try {
          app.api?.setPracticeOverlay?.(v);
        } catch { /* the app layer applies it from the settings change instead */ }
      },
    }), 'Draws input history, the stages of an attack, hitboxes, hurtboxes and the blast boundaries. The app applies it from the next match.'),
  ];
}

function controlsTab({ app, syncers, cleanups, rebuild, status }) {
  const rows = [];
  const padStatus = el('span', { class: 'bui-note' });
  const syncPad = () => {
    const connected = safePad(app);
    padStatus.textContent = connected
      ? `Gamepad connected: ${connected}`
      : 'No gamepad detected — press any button on a connected pad.';
  };
  syncPad();
  syncers.push(syncPad);
  const timer = setInterval(syncPad, 700);
  cleanups.push(() => clearInterval(timer));

  for (const action of ACTION_LIST) {
    const keyCell = el('span', { class: 'bui-keyrow' });
    const padCell = el('span', { class: 'bui-keyrow' });
    const sync = () => {
      const b = readBindings(app.api, app.model);
      const l = labelsFor(b, action);
      keyCell.replaceChildren(...chips(l.keys));
      padCell.replaceChildren(...chips(l.pad));
    };
    sync();
    syncers.push(sync);
    rows.push(el('tr', null,
      el('td', { text: actionLabel(action) }),
      el('td', null, keyCell),
      el('td', null, padCell),
      el('td', null, el('div', { class: 'bui-row' },
        button('Key', () => capture(app, { device: 'keys', action, status, rebuild }), { size: 's', aria: `Rebind keyboard for ${actionLabel(action)}` }),
        button('Pad', () => capture(app, { device: 'pad', action, status, rebuild }), { size: 's', aria: `Rebind gamepad for ${actionLabel(action)}` }),
        button('Clear', () => {
          clearBinding(app.api, app.model, action, 'keys');
          clearBinding(app.api, app.model, action, 'pad');
          status.textContent = `Cleared ${actionLabel(action)}.`;
          rebuild();
        }, { size: 's', variant: 'ghost', aria: `Clear bindings for ${actionLabel(action)}` }),
      )),
    ));
  }

  const table = el('table', { class: 'bui-table' },
    el('thead', null, el('tr', null,
      el('th', { text: 'Action' }),
      el('th', { text: 'Keyboard' }),
      el('th', { text: 'Gamepad' }),
      el('th', { text: 'Rebind' }),
    )),
    el('tbody', null, rows),
  );

  return [
    el('div', { class: 'bui-row bui-row--between' },
      el('div', { class: 'bui-h3', text: 'Controls' }),
      padStatus,
    ),
    el('div', { class: 'bui-scroll' }, table),
    el('div', { class: 'bui-row' },
      button('Reset to defaults', () => {
        resetBindings(app.api, app.model);
        status.textContent = 'Bindings reset to the default layout.';
        rebuild();
      }, { size: 's' }),
      el('span', { class: 'bui-hint', text: 'Stuck inputs clear automatically when the window loses focus or a pad disconnects.' }),
    ),
  ];
}

function chips(list) {
  if (!list || !list.length) return [el('span', { class: 'bui-note', text: 'unbound' })];
  return list.slice(0, 4).map((label) => kbd(label));
}

function safePad(app) {
  try {
    const id = app.api?.input?.isPadConnected?.();
    if (id === false) return null;
    if (typeof id === 'string') return id;
    if (id === true) return 'gamepad';
  } catch { /* fall through to the browser list */ }
  try {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    return pads[0]?.id || null;
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ capture

/** Listen for the next key or pad button and bind it. Esc / click cancels. */
function capture(app, { device, action, status, rebuild }) {
  const overlay = el('div', { class: 'bui-capture' },
    el('div', null,
      el('div', { text: device === 'keys' ? `Press a key for “${actionLabel(action)}”` : `Press a gamepad button for “${actionLabel(action)}”` }),
      el('div', { class: 'bui-hint', text: 'Esc or click to cancel' }),
    ),
  );
  let done = false;
  let raf = 0;
  const cleanup = () => {
    done = true;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    overlay.remove();
  };
  const finish = (value) => {
    if (done) return;
    cleanup();
    if (!value) {
      status.textContent = 'Rebind cancelled.';
      return;
    }
    const res = remapBinding(app.api, app.model, action, device, value);
    const label = device === 'keys' ? keyLabel(value) : padLabel(value);
    status.textContent = res.ok
      ? `${actionLabel(action)} is now ${label}${res.cleared.length ? ` (taken from ${res.cleared.map(actionLabel).join(', ')})` : ''}.`
      : `${actionLabel(action)} could not be rebound — the input module refused ${label}.`;
    rebuild();
  };
  function onKey(e) {
    e.preventDefault();
    e.stopPropagation();
    if (e.code === 'Escape') {
      finish(null);
      return;
    }
    if (device === 'keys') finish(e.code);
  }
  window.addEventListener('keydown', onKey, true);
  overlay.addEventListener('click', () => finish(null));
  app.layer.appendChild(overlay);

  if (device === 'pad') {
    const poll = () => {
      if (done) return;
      raf = requestAnimationFrame(poll);
      let pads = [];
      try {
        pads = [...(navigator.getGamepads?.() || [])].filter(Boolean);
      } catch { /* ignore */ }
      for (const pad of pads) {
        for (let i = 0; i < (pad.buttons?.length || 0); i++) {
          const b = pad.buttons[i];
          if (b && (b.pressed || b.value > 0.5)) {
            finish({ kind: 'button', index: i });
            return;
          }
        }
      }
    };
    raf = requestAnimationFrame(poll);
  }
}

// ------------------------------------------------------------------ controls

function field(label, control, hint) {
  return el('div', { class: 'bui-field' },
    el('span', { class: 'bui-field__label', text: label }),
    control,
    hint ? el('span', { class: 'bui-field__hint', text: hint }) : null,
  );
}

function toggle({ app, syncers, label, get, set }) {
  const b = el('button', { type: 'button', class: 'bui-toggle', role: 'switch' },
    el('span', { class: 'bui-toggle__dot' }),
    el('span', { text: label }),
  );
  const sync = () => {
    const v = !!get();
    b.classList.toggle('is-on', v);
    b.setAttribute('aria-checked', String(v));
  };
  b.addEventListener('click', () => {
    set(!get());
    sync();
    app.sfx('ui_toggle');
  });
  sync();
  syncers.push(sync);
  return b;
}

function segmented({ app, syncers, options, get, set }) {
  const wrap = el('div', { class: 'bui-seg' });
  const buttons = options.map((o) => {
    const b = button(o.label, () => {
      set(o.value);
      sync();
      app.sfx('ui_toggle');
    }, { size: 's' });
    b.dataset.value = String(o.value);
    return b;
  });
  const sync = () => {
    const cur = get();
    for (const b of buttons) {
      const on = b.dataset.value === String(cur);
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };
  sync();
  syncers.push(sync);
  wrap.append(...buttons);
  return wrap;
}

function slider({ app, syncers, get, set, label }) {
  const input = el('input', { type: 'range', class: 'bui-range', min: '0', max: '100', step: '5', 'aria-label': label });
  const readout = el('span', { class: 'bui-note' });
  const sync = () => {
    const v = Math.round((get() ?? 0) * 100);
    if (document.activeElement !== input) input.value = String(v);
    readout.textContent = `${v}%`;
  };
  input.addEventListener('input', () => {
    set(Number(input.value) / 100);
    readout.textContent = `${input.value}%`;
  });
  sync();
  syncers.push(sync);
  return el('div', { class: 'bui-row' }, input, readout);
}
