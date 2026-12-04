#!/usr/bin/env node
// Room server entry point.
//
//   node server/index.js --port 8787 [--host 127.0.0.1] [--static dist]
//                        [--snapshot-every 2] [--stocks 3] [--bot-level 3] [--quiet]
//
// The browser client connects to `ws://<host>:<port>`; `GET /health` and `GET /stats`
// report liveness and per-room / per-connection counters.

import path from 'node:path';
import { createRoomServer } from './hub.js';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) out[key] = true;
    else {
      out[key] = next;
      i++;
    }
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const num = (v, d) => (v === undefined ? d : Number(v));

const server = createRoomServer({
  port: num(args.port, 8787),
  host: typeof args.host === 'string' ? args.host : '127.0.0.1',
  snapshotEvery: num(args['snapshot-every'], 2),
  stocks: num(args.stocks, 3),
  startHealth: num(args['start-health'], 100),
  botLevel: num(args['bot-level'], 3),
  staticDir: typeof args.static === 'string' ? path.resolve(args.static) : null,
  logger: args.quiet ? null : (m) => console.log(m),
});

const { port, host } = await server.listen();
console.log(`Brawl Arena room server listening on ws://${host}:${port}`);
console.log(`  tick ${server.cfg.tickHz} Hz, snapshot every ${server.cfg.snapshotEvery} tick(s), max ${server.cfg.maxPlayers} players`);
if (server.cfg.staticDir) console.log(`  serving ${server.cfg.staticDir} over http://${host}:${port}/`);
console.log(`  health: http://${host}:${port}/health   stats: http://${host}:${port}/stats`);

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal}: shutting down`);
  await server.close();
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
