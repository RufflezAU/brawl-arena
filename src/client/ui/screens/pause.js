// Pause. Pure overlay: nothing here can lose the match — resuming only hides the panel.

import { el, button, kbd } from '../dom.js';
import { ACTION_LIST, actionLabel } from '../data.js';
import { labelsFor } from '../bindings.js';

const SHOW_ACTIONS = ['left', 'right', 'jump', 'down', 'attack', 'special'];

export function createPause(app) {
  return {
    build(data) {
      const mode = data.mode === 'online' ? 'online' : 'offline';
      const spectating = !!data.spectating;
      const b = app.bindings();

      const rows = [];
      for (const action of SHOW_ACTIONS) {
        if (!ACTION_LIST.includes(action)) continue;
        const l = labelsFor(b, action);
        const chips = [...l.keys.slice(0, 3), ...l.pad.slice(0, 2)].map((t) => kbd(t));
        rows.push(el('span', { text: actionLabel(action) }));
        rows.push(el('span', { class: 'bui-keyrow' }, chips.length ? chips : el('span', { class: 'bui-note', text: 'unbound' })));
      }

      const resume = () => {
        app.hide();
        app.emit('resume', { mode });
      };

      const panel = el('div', { class: 'bui-panel bui-panel--narrow' },
        el('div', { class: 'bui-h2', text: spectating ? 'Paused · spectating' : 'Paused' }),
        el('div', { class: 'bui-note', text: 'The match is held where it is. Resume to continue exactly where you left off.' }),
        button('Resume', resume, { variant: 'primary', size: 'xl', autofocus: true }),
        el('div', { class: 'bui-row bui-row--center' },
          button('Settings', () => app.go('settings', { from: 'pause' })),
          mode === 'offline'
            ? button('Restart match', () => {
              app.hide();
              app.emit('restart', { mode });
            })
            : null,
          button(spectating ? 'Leave room' : 'Quit to lobby', () => {
            app.hide();
            app.emit('quit', { to: 'lobby', mode });
          }, { variant: 'danger' }),
        ),
        el('div', { class: 'bui-col' },
          el('div', { class: 'bui-h3', text: 'Controls' }),
          el('div', { class: 'bui-legend' }, rows),
          el('div', { class: 'bui-hint', text: 'Up/Down + Attack = launcher / sweep. Hold Special to charge.' }),
        ),
      );

      return {
        el: panel,
        primary: resume,
        back: () => {
          resume();
          return true;
        },
      };
    },
  };
}
