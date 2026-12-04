// The single point of contact between the simulation and `src/sim/data/**` (owned by `data`).
// Nothing else in `src/sim` imports the data modules, so a data field rename is a one-file fix.

import { FIGHTERS, FIGHTER_IDS } from './data/fighters.js';
import { STAGES, STAGE_IDS } from './data/stages.js';
import { ITEMS, ITEM_IDS, ITEM_PICKUP, ITEM_SPAWN } from './data/items.js';
import { TUNING } from './data/tuning.js';

export const TICK_HZ = 60;
export const DT = 1 / 60;

export { FIGHTERS, FIGHTER_IDS, STAGES, STAGE_IDS, ITEMS, ITEM_IDS, ITEM_PICKUP, ITEM_SPAWN, TUNING };

export function requireFighter(id) {
  const f = FIGHTERS[id];
  if (!f) throw new Error(`unknown fighter id "${id}"`);
  return f;
}

export function requireStage(id) {
  const s = STAGES[id];
  if (!s) throw new Error(`unknown stage id "${id}"`);
  return s;
}

/** How many times a pickup can be used before it breaks. */
export function itemUses(kind) {
  return ITEMS[kind].uses;
}
