// Data the UI needs from the authoritative data modules (`data` owns them).
// Everything is normalised into arrays here so screens never care about key order.

import { FIGHTERS } from '../../sim/data/fighters.js';
import { STAGES } from '../../sim/data/stages.js';
import {
  ACTIONS, ACTION_LABELS as DATA_ACTION_LABELS, DEFAULT_KEYS, DEFAULT_PAD,
  PAD_BUTTON_LABELS, PAD_AXIS_LABELS,
} from '../../sim/data/controls.js';

export const FIGHTER_LIST = Object.values(FIGHTERS || {});
export const STAGE_LIST = Object.values(STAGES || {});
export const ACTION_LIST = ACTIONS || [];
export { DEFAULT_KEYS, DEFAULT_PAD, PAD_BUTTON_LABELS, PAD_AXIS_LABELS, FIGHTERS };

export function fighterById(id) {
  return (FIGHTERS && FIGHTERS[id]) || FIGHTER_LIST[0] || null;
}

export function stageById(id) {
  return (STAGES && STAGES[id]) || STAGE_LIST[0] || null;
}

export function defaultFighterId() {
  return FIGHTER_LIST[0]?.id || 'blaze';
}

export function defaultStageId() {
  return (STAGE_LIST.find((s) => s.size === 'compact') || STAGE_LIST[0])?.id || 'plains';
}

/** One-line description of a fighter for the select cards, from data only. */
export function fighterBlurb(f) {
  if (!f) return '';
  return f.blurb || f.description || f.archetype || 'fighter';
}

const METER_FIELDS = [
  { label: 'Speed', pick: (f) => f.stats?.maxRun },
  { label: 'Jump', pick: (f) => f.stats?.jumpVel },
  { label: 'Weight', pick: (f) => f.stats?.weight },
  { label: 'Power', pick: (f) => f.moves?.forward?.damage },
];

/**
 * 0..1 meter values for the select cards, scaled across the roster so the bars stay
 * meaningful whatever the tuning pass does to the numbers.
 */
export function fighterMeters(f) {
  if (!f) return [];
  const out = [];
  for (const field of METER_FIELDS) {
    const v = field.pick(f);
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    let lo = Infinity;
    let hi = -Infinity;
    for (const other of FIGHTER_LIST) {
      const o = field.pick(other);
      if (typeof o !== 'number' || !Number.isFinite(o)) continue;
      if (o < lo) lo = o;
      if (o > hi) hi = o;
    }
    const t = hi > lo ? (v - lo) / (hi - lo) : 0.5;
    out.push({ label: field.label, value: Math.max(0.08, Math.min(1, t)) });
  }
  return out;
}

const MOVE_LABELS = {
  forward: 'heavy swing', up: 'launcher', down: 'sweep', special: 'charged special',
};

export function moveLabel(moveId) {
  return MOVE_LABELS[moveId] || moveId;
}

// Fallbacks only: `data` owns the labels and the remap screen uses these when the input
// module does not supply its own.
const FALLBACK_ACTION_LABELS = {
  left: 'Move left', right: 'Move right', up: 'Aim up', down: 'Aim down / drop through',
  jump: 'Jump (×2)', attack: 'Attack', special: 'Special (hold to charge)',
  menu: 'Menu', mute: 'Mute', rematch: 'Quick rematch',
};

export function actionLabel(action) {
  return DATA_ACTION_LABELS?.[action] || FALLBACK_ACTION_LABELS[action] || action;
}
