// Public surface of the networking layer. `shell` wires `createNetClient` into
// `api.net`; `tools/netlab` drives the same client with Node `ws` sockets.

export { createNetClient } from './netclient.js';
export { Predictor } from './prediction.js';
export { SnapshotBuffer, interpolateList, interpolateSlot } from './interpolation.js';
export { EventDeduper } from './events.js';
export { ServerClock } from './clock.js';
export { Ring } from './metrics.js';
export * from './protocol.js';
