// Tiny DOM helpers shared by every screen. No framework: the UI is a handful of
// screens that are rebuilt on demand, so plain elements keep it cheap and legible.

export function el(tag, props, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else if (k === 'html') node.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(node.style, v);
      else if (k === 'dataset') Object.assign(node.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
      else if (k === 'disabled' || k === 'checked' || k === 'selected' || k === 'value') node[k] = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
  }
  append(node, children);
  return node;
}

export function append(node, children) {
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    node.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
  }
  return node;
}

export function clear(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
  return node;
}

/** `replaceChildren` that ignores null / false, so conditional children are safe. */
export function setChildren(node, ...children) {
  node.replaceChildren(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return node;
}

/** `button(label, onClick, opts)` — the one button factory, so focus styling is uniform. */
export function button(label, onClick, opts = {}) {
  const b = el('button', {
    type: 'button',
    class: `bui-btn ${opts.variant ? `bui-btn--${opts.variant}` : ''} ${opts.size ? `bui-btn--${opts.size}` : ''}`.trim(),
    'aria-label': opts.aria || null,
    disabled: opts.disabled || null,
    onclick: (e) => {
      e.preventDefault();
      if (b.disabled) return;
      onClick(e);
    },
  }, label);
  if (opts.title) b.title = opts.title;
  if (opts.autofocus) b.dataset.autofocus = '1';
  return b;
}

const KEY_LABELS = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
  Space: 'Space', Escape: 'Esc', Enter: 'Enter', Tab: 'Tab',
  Period: '.', Slash: '/', Comma: ',', Semicolon: ';', Quote: "'",
  BracketLeft: '[', BracketRight: ']', Backslash: '\\', Minus: '-', Equal: '=', Backquote: '`',
  Backspace: 'Bksp', Delete: 'Del', CapsLock: 'Caps',
  ShiftLeft: 'L-Shift', ShiftRight: 'R-Shift',
  ControlLeft: 'L-Ctrl', ControlRight: 'R-Ctrl',
  AltLeft: 'L-Alt', AltRight: 'R-Alt',
};

export function keyLabel(code) {
  if (!code) return '—';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (/^Key[A-Z]$/.test(code)) return code.slice(3);
  if (/^Digit\d$/.test(code)) return code.slice(5);
  if (/^Numpad/.test(code)) return 'Num ' + code.slice(6);
  return code;
}

// Standard Xbox layout, which is what the reference preset targets.
const PAD_LABELS = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3',
  'D-Up', 'D-Down', 'D-Left', 'D-Right', 'Home'];

/** Accepts whatever shape the input module uses for a pad binding and labels it. */
export function padLabel(binding) {
  if (binding == null) return '—';
  if (typeof binding === 'number') return PAD_LABELS[binding] ?? `Btn ${binding}`;
  if (typeof binding === 'string') {
    const m = /^button:(\d+)$/i.exec(binding) || /^b(\d+)$/i.exec(binding);
    if (m) return PAD_LABELS[+m[1]] ?? `Btn ${m[1]}`;
    const a = /^axis:(\d+):(-?\d+)$/i.exec(binding);
    if (a) return `${axisName(+a[1])} ${+a[2] < 0 ? '−' : '+'}`;
    return binding;
  }
  if (typeof binding === 'object') {
    if (Array.isArray(binding.buttons) || Array.isArray(binding.axes)) {
      // `data`'s descriptive default shape: { buttons:[index], axes:[{index,dir}] }
      const parts = [
        ...(binding.buttons || []).map((i) => padLabel(i)),
        ...(binding.axes || []).map((a) => `${axisName(a.index)} ${(a.dir ?? 1) < 0 ? '−' : '+'}`),
      ];
      return parts.join(' / ') || '—';
    }
    if (binding.kind === 'axis' || typeof binding.axis === 'number') {
      const dir = binding.dir ?? binding.direction ?? binding.sign ?? 1;
      return `${axisName(binding.index ?? binding.axis)} ${dir < 0 ? '−' : '+'}`;
    }
    if (binding.kind === 'button' || typeof binding.button === 'number' || typeof binding.index === 'number') {
      return padLabel(binding.index ?? binding.button);
    }
    if (binding.code) return keyLabel(binding.code);
  }
  return String(binding);
}

function axisName(i) {
  return ['L-Stick X', 'L-Stick Y', 'R-Stick X', 'R-Stick Y'][i] ?? `Axis ${i}`;
}

export function kbd(text) {
  return el('kbd', { class: 'bui-kbd', text });
}

/** Clamp helper for sliders and numeric settings. */
export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function titleCase(s) {
  return String(s).replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
