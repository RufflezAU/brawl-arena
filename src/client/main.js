// Entry point: find the shell's DOM, start the app, and turn any failure into a readable panel
// instead of a blank page.

import { createApp } from './app/app.js';

const $ = (id) => document.getElementById(id);

const dom = {
  canvas: $('stage'),
  hudRoot: $('hud-root'),
  uiRoot: $('ui-root'),
  bootEl: $('boot'),
  bootMsg: $('boot-msg'),
  bootBar: document.querySelector('#boot-bar i'),
  fatalEl: $('fatal'),
};

function fatal(err) {
  const el = dom.fatalEl;
  // A failure the app already explained (no WebGL 2, renderer error) shows its own sentence;
  // anything else shows the stack so it can be reported.
  const explained = err && err.userMessage ? err.userMessage : null;
  const msg = explained || (err && err.stack ? err.stack : String(err));
  if (el) {
    el.style.display = 'block';
    el.textContent = explained ? msg : 'Brawl Arena Online could not start.\n\n' + msg;
  }
  if (dom.bootEl) dom.bootEl.dataset.state = 'error';
  if (dom.bootMsg) dom.bootMsg.textContent = explained || 'Something went wrong while starting the game.';
  console.error(err);
}

window.addEventListener('error', (e) => { if (e && e.error) console.error('[shell] uncaught', e.error); });
window.addEventListener('unhandledrejection', (e) => { console.error('[shell] unhandled rejection', e.reason); });

createApp(dom).catch(fatal);
