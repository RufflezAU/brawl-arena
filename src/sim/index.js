// The simulation API. Everything the rest of the game imports from `src/sim` comes from here.

export { TICK_HZ, DT } from './defs.js';
export { createMatch, step } from './match.js';
export { snapshot, restore, stateHash } from './snapshot.js';
export { NO_INPUT, makeInput } from './input.js';
export { createBot } from './bots.js';
