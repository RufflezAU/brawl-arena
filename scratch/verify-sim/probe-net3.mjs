import { runScenario, runRoomFull, runReconnect } from '../../tools/netlab/harness.js';

const stall = await runScenario({
  name: 'one-lagging-player', players: 3, bots: 1, seconds: 10, seed: 21, stageId: 'citadel', script: 'brawl',
  perPlayer: { 1: { stallAtMs: 2500, stallMs: 2500, throttleEvery: 3 } },
});
console.log('stall run: completed', stall.completed, 'errors', JSON.stringify(stall.errors));
console.log('  server loop', JSON.stringify(stall.server.loop));
console.log('  room', JSON.stringify(stall.server.rooms.map((r) => ({ tick: r.tick, phase: r.phase, tickMs: r.stats.tickMs, inputDrops: r.stats.inputDrops, resyncs: r.stats.resyncs, botReplacements: r.stats.botReplacements }))));
console.log('  clients', JSON.stringify(stall.clients.map((c) => ({ p: c.player, rtt: c.rttMs, snaps: c.metrics.counts.snaps, resyncs: c.metrics.counts.resyncs, reconnects: c.metrics.counts.reconnects, hashMismatch: c.metrics.counts.hashMismatch, snapshotHashMismatch: c.metrics.counts.snapshotHashMismatch }))));
console.log('  per-conn server view', JSON.stringify(stall.server.connections.map((c) => ({ id: c.id, buffered: c.buffered, queued: c.queued, needsResync: c.needsResync, stalls: c.stalls, eventOverflows: c.eventOverflows, snapCoalesced: c.snapCoalesced, closedReason: c.closedReason }))));

const full = await runRoomFull({ players: 8 });
console.log('\nroom-full:', JSON.stringify(full, null, 1).slice(0, 900));

const rc = await runReconnect({});
console.log('\nreconnect:', JSON.stringify(rc, null, 1).slice(0, 1200));
