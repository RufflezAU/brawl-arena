// Keyboard / pad focus navigation inside a screen. Buttons are real <button>s, so Tab
// and Enter work natively; this adds arrow-key and gamepad movement between them.

const FOCUSABLE = 'button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';

export function focusables(root) {
  if (!root) return [];
  return [...root.querySelectorAll(FOCUSABLE)].filter((n) => n.offsetParent !== null || n === document.activeElement);
}

export function focusFirst(root) {
  const list = focusables(root);
  const pref = list.find((n) => n.dataset.autofocus === '1') || list[0];
  if (pref) pref.focus({ preventScroll: false });
  return pref || null;
}

const DIR = {
  left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1],
};

export function moveFocus(root, dir) {
  const list = focusables(root);
  if (!list.length) return false;
  const cur = document.activeElement;
  const from = list.includes(cur) ? cur : null;
  const [dx, dy] = DIR[dir] || [0, 0];
  if (!from) {
    focusFirst(root);
    return true;
  }
  const a = from.getBoundingClientRect();
  const ax = a.left + a.width / 2;
  const ay = a.top + a.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const node of list) {
    if (node === from) continue;
    const b = node.getBoundingClientRect();
    const bx = b.left + b.width / 2;
    const by = b.top + b.height / 2;
    const vx = bx - ax;
    const vy = by - ay;
    const along = vx * dx + vy * dy;
    if (along <= 1) continue;
    const across = Math.abs(vx * dy) + Math.abs(vy * dx);
    const score = along + across * 2.2;
    if (score < bestScore) {
      bestScore = score;
      best = node;
    }
  }
  if (!best) return false;
  best.focus();
  return true;
}

/**
 * Poll the first connected gamepad for menu navigation while a screen is visible.
 * Returns a stop function. Uses its own rAF loop and never touches the sim.
 */
export function startPadNav(root, { onBack, onConfirm, isActive }) {
  let raf = 0;
  let last = 0;
  let held = null;
  let heldSince = 0;
  const REPEAT_MS = 220;

  function poll(now) {
    raf = requestAnimationFrame(poll);
    if (!isActive()) return;
    const pad = firstPad();
    if (!pad) return;
    const dir = padDir(pad);
    const confirm = padPressed(pad, 0);
    const back = padPressed(pad, 1);
    if (dir !== held) {
      held = dir;
      heldSince = now;
      if (dir) moveFocus(root, dir);
      return;
    }
    if (dir && now - heldSince > REPEAT_MS) {
      heldSince = now;
      moveFocus(root, dir);
      return;
    }
    if (now - last < 180) return;
    if (confirm) {
      last = now;
      const act = document.activeElement;
      if (act && root.contains(act) && typeof act.click === 'function') act.click();
      else onConfirm?.();
    } else if (back) {
      last = now;
      onBack?.();
    }
  }
  raf = requestAnimationFrame(poll);
  return () => cancelAnimationFrame(raf);
}

function firstPad() {
  try {
    const pads = navigator.getGamepads ? [...navigator.getGamepads()].filter(Boolean) : [];
    return pads[0] || null;
  } catch {
    return null;
  }
}

function padPressed(pad, index) {
  const b = pad.buttons && pad.buttons[index];
  return !!(b && (b.pressed || b.value > 0.5));
}

function padDir(pad) {
  if (padPressed(pad, 12)) return 'up';
  if (padPressed(pad, 13)) return 'down';
  if (padPressed(pad, 14)) return 'left';
  if (padPressed(pad, 15)) return 'right';
  const ax = pad.axes?.[0] || 0;
  const ay = pad.axes?.[1] || 0;
  if (Math.abs(ax) > 0.55 && Math.abs(ax) >= Math.abs(ay)) return ax < 0 ? 'left' : 'right';
  if (Math.abs(ay) > 0.55) return ay < 0 ? 'up' : 'down';
  return null;
}
