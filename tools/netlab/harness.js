// Netlab harness: drives the real room server with real Node `ws` clients running the
// real client code (src/client/net), under seeded message-level and packet-level
// impairment, and records the numbers the spec asks for.
//
// Nothing here is a mock: the server, the simulation, the protocol, prediction,
// reconciliation, interpolation and event deduplication are the shipped code paths.

import { WebSocket } from 'ws';
import { createRoomServer } from '../../server/hub.js';
import { createNetClient } from '../../src/client/net/netclient.js';
import { createDelayedSocket, createPacketProxy } from './impairment.js';
import { mulberry32 } from './rng.js';
import { wouldHit } from './hitprobe.js';

const TICK_MS = 1000 / 60;

async function loadDeps(cfg) {
  const sim = cfg.sim || (await import(cfg.simPath || '../../src/sim/index.js'));
  let data = cfg.data || null;
  if (!data) {
    const [f, s] = await Promise.all([
      import('../../src/sim/data/fighters.js'),
      import('../../src/sim/data/stages.js'),
    ]);
    data = { FIGHTERS: f.FIGHTERS, STAGES: s.STAGES };
  }
  let bots = cfg.bots || null;
  if (!bots && cfg.useBots !== false) {
    try {
      bots = await import('../../src/sim/bots.js');
    } catch {
      bots = null;
    }
  }
  return { sim, data, bots };
}

const NEUTRAL = Object.freeze({ mx: 0, my: 0, jump: 0, attack: 0, special: 0 });

// ------------------------------------------------------------------ scripts

function nearestOpponent(sample, selfSlot) {
  const me = sample.slots[selfSlot];
  if (!me) return null;
  let best = null;
  let bd = Infinity;
  for (const o of sample.slots) {
    if (!o || o.slot === selfSlot || o.eliminated || o.respawnTicks > 0) continue;
    const d = Math.hypot(o.x - me.x, o.y - me.y);
    if (d < bd) {
      bd = d;
      best = o;
    }
  }
  return best ? { target: best, dist: bd } : null;
}

/** A plausible player: chase, attack in range, stay on the stage, occasionally jump. */
function brawlScript(rng, cfg, data) {
  return (ctx) => {
    const sample = ctx.sample;
    if (!sample || ctx.selfSlot < 0) return NEUTRAL;
    const me = sample.slots[ctx.selfSlot];
    if (!me || me.eliminated) return NEUTRAL;
    const near = nearestOpponent(sample, ctx.selfSlot);
    const out = { mx: 0, my: 0, jump: 0, attack: 0, special: 0 };
    const stage = data && data.STAGES ? data.STAGES[cfg.stageId || 'plains'] : null;
    const main = stage ? stage.platforms.find((p) => p.main) || stage.platforms[0] : null;
    if (main) {
      const top = main.y + main.h;
      // Stay on the stage: this is a harness player, not a recovery test.
      if (me.x < main.x + 30) out.mx = 1;
      else if (me.x > main.x + main.w - 30) out.mx = -1;
      if (me.y < top - 40 && !me.onGround && rng() < 0.5) out.jump = 1;
    }
    if (!near) return out;
    const dx = near.target.x - me.x;
    if (out.mx === 0 && Math.abs(dx) > 30) out.mx = dx > 0 ? 1 : -1;
    // Aggressive on purpose: the harness needs matches that actually finish inside the
    // run budget, so the players close in and swing whenever they are near reach.
    if (near.dist < 95 && rng() < 0.6) out.attack = 1;
    if (near.target.y - me.y > 60 && rng() < 0.15) out.jump = 1;
    if (near.target.y - me.y < -80 && rng() < 0.05) out.my = -1;
    if (Math.abs(dx) > 170 && rng() < 0.05) out.special = 1;
    if (rng() < 0.01) out.jump = 1;
    return out;
  };
}

/**
 * Walk into range, then swing on a cadence keyed to the harness's own frame counter, so
 * both clients press attack on the same local tick. Whether that becomes a mirrored trade
 * on the server then depends only on the network, which is exactly what we want to measure.
 */
function tradeScript(rng) {
  return (ctx) => {
    const sample = ctx.sample;
    if (!sample || ctx.selfSlot < 0) return NEUTRAL;
    const me = sample.slots[ctx.selfSlot];
    if (!me || me.eliminated) return NEUTRAL;
    const near = nearestOpponent(sample, ctx.selfSlot);
    const out = { mx: 0, my: 0, jump: 0, attack: 0, special: 0 };
    if (!near) return out;
    const dx = near.target.x - me.x;
    if (Math.abs(dx) > 46) out.mx = dx > 0 ? 1 : -1;
    else if (ctx.frame % 30 < 2) out.attack = 1;
    return out;
  };
}

/** Hover just outside the forward hitbox and swing: a near-miss on purpose. */
function nearmissScript(rng) {
  let tick = 0;
  return (ctx) => {
    tick++;
    const sample = ctx.sample;
    if (!sample || ctx.selfSlot < 0) return NEUTRAL;
    const me = sample.slots[ctx.selfSlot];
    if (!me || me.eliminated) return NEUTRAL;
    const near = nearestOpponent(sample, ctx.selfSlot);
    const out = { mx: 0, my: 0, jump: 0, attack: 0, special: 0 };
    if (!near) return out;
    const dx = near.target.x - me.x;
    const want = 78 + Math.sin(tick / 40) * 14; // 64..92: straddles the 66 px reach
    if (dx > want + 6) out.mx = 1;
    else if (dx < want - 6) out.mx = -1;
    if (tick % 24 < 2) out.attack = 1;
    return out;
  };
}

function idleScript() {
  return () => NEUTRAL;
}

const SCRIPTS = { brawl: brawlScript, trade: tradeScript, nearmiss: nearmissScript, idle: idleScript };

// ------------------------------------------------------------------ probes

/**
 * Per-client record of every melee attack: which targets the client was *showing* in
 * range, and which targets the server confirmed.
 */
function makeProbe(player, data, events, seenHitIds) {
  const attacks = [];
  let open = null;
  return {
    attacks,
    onFrame(sample) {
      const client = player.client;
      const predictor = client.predictor;
      const selfSlot = client.state().localSlot;
      if (!predictor || !predictor.ready || selfSlot < 0 || !sample) {
        open = null;
        return;
      }
      const me = predictor.state.slots[selfSlot];
      const isMelee = typeof me.action === 'string' && me.action.startsWith('attack_');
      if (!isMelee) {
        open = null;
        return;
      }
      const fighter = data.FIGHTERS[me.fighterId];
      if (!open) {
        open = {
          attacker: selfSlot,
          startTick: client.clock.tickNow(),
          rendered: new Set(),
          renderedAuth: new Set(),
          authBoth: new Set(),
          auth: new Set(),
          frames: 0,
        };
        attacks.push(open);
      }
      open.frames++;
      if (open.frames > 40) {
        open = null;
        return;
      }
      const latest = client.buffer.latest();
      const authMe = latest ? latest.s.slots[selfSlot] : null;
      for (const target of sample.slots) {
        if (!target || target.slot === selfSlot) continue;
        const tf = data.FIGHTERS[target.fighterId];
        if (wouldHit(me, target, fighter, tf)) open.rendered.add(target.slot);
        const authTarget = latest && latest.s.slots[target.slot];
        if (authTarget && wouldHit(me, authTarget, fighter, tf)) open.renderedAuth.add(target.slot);
        // Probe validation: both poses from the newest authoritative snapshot.
        if (authMe && authTarget && wouldHit(authMe, authTarget, fighter, tf)) open.authBoth.add(target.slot);
      }
    },
    onEvents(batch) {
      const selfSlot = player.client.state().localSlot;
      for (const ev of batch) {
        if (ev.type !== 'hit') continue;
        // Every client sees every event; count each server hit once for the global tally,
        // but every client still attributes its own hits to its own attack records.
        if (!seenHitIds.has(ev.id)) {
          seenHitIds.add(ev.id);
          events.push({ id: ev.id, tick: ev.t, attacker: ev.attacker, target: ev.target, client: player.i });
        }
        if (ev.attacker !== selfSlot) continue;
        if (!open) {
          open = { attacker: selfSlot, startTick: ev.t, rendered: new Set(), renderedAuth: new Set(), authBoth: new Set(), auth: new Set(), frames: 0 };
          attacks.push(open);
        }
        open.auth.add(ev.target);
      }
    },
  };
}

function summarizeProbes(players) {
  let attacks = 0;
  let attacksRendered = 0;
  let attacksAuth = 0;
  let clientFalseHits = 0;
  let serverHitsNotRendered = 0;
  let renderedAuthPoseAgreements = 0;
  let authPoseAgreements = 0;
  const perPlayer = [];
  for (const p of players) {
    let pAttacks = 0;
    let pFalse = 0;
    let pMissed = 0;
    for (const a of p.probe.attacks) {
      attacks++;
      pAttacks++;
      if (a.rendered.size) attacksRendered++;
      if (a.auth.size) attacksAuth++;
      if (a.rendered.size && !a.auth.size) {
        clientFalseHits++;
        pFalse++;
      }
      // Probe validation: with both poses taken from the newest authoritative snapshot
      // the probe should agree with the server almost always.
      if ((a.auth.size > 0) === (a.authBoth.size > 0)) authPoseAgreements++;
      for (const t of a.auth) {
        if (!a.rendered.has(t)) {
          serverHitsNotRendered++;
          pMissed++;
        }
        if (a.renderedAuth.has(t)) renderedAuthPoseAgreements++;
      }
    }
    perPlayer.push({ player: p.i, attacks: pAttacks, clientFalseHits: pFalse, serverHitsNotRendered: pMissed });
  }
  return {
    attacks,
    attacksRenderedAsHit: attacksRendered,
    attacksWithServerHit: attacksAuth,
    clientFalseHits,
    serverHitsNotRendered,
    serverHitsRenderedOnAuthPose: renderedAuthPoseAgreements,
    probeAgreementOnAuthPoses: attacks ? +(authPoseAgreements / attacks).toFixed(4) : 0,
    disagreementRate: attacks ? +((clientFalseHits + serverHitsNotRendered) / attacks).toFixed(4) : 0,
    perPlayer,
  };
}

function countTrades(hitEvents) {
  const sorted = [...hitEvents].sort((a, b) => a.tick - b.tick);
  let mirrored = 0;
  let sameTick = 0;
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      if (sorted[j].tick - sorted[i].tick > 8) break;
      const a = sorted[i];
      const b = sorted[j];
      if (a.attacker === b.target && b.attacker === a.target && a.attacker !== b.attacker) {
        mirrored++;
        if (a.tick === b.tick) sameTick++;
      }
    }
  }
  return { mirroredTrades: mirrored, sameTickTrades: sameTick };
}

// ------------------------------------------------------------------ scenario

/**
 * @param {object} cfg
 * @param {string} cfg.name
 * @param {number} [cfg.players]
 * @param {number} [cfg.bots]
 * @param {number} [cfg.seconds]
 * @param {string} [cfg.stageId]
 * @param {string[]} [cfg.fighters]
 * @param {string} [cfg.script]
 * @param {number} [cfg.stocks]
 * @param {number} [cfg.seed]
 * @param {{mode:'none'|'message'|'packet', latencyMs?:number, jitterMs?:number, lossRate?:number}} [cfg.impairment]
 * @param {object} [cfg.perPlayer] index -> { latencyMs, throttleEvery, stallAtMs, stallMs }
 */
export async function runScenario(cfg) {
  const now = () => performance.now();
  const { sim, data, bots } = await loadDeps(cfg);
  const seed = cfg.seed ?? 1;
  const playerCount = cfg.players ?? 2;
  const stocks = cfg.stocks ?? 1;
  const seconds = cfg.seconds ?? 25;
  const impairment = { mode: 'none', latencyMs: 0, jitterMs: 0, lossRate: 0, ...(cfg.impairment || {}) };
  const scriptName = cfg.script || 'brawl';

  const server = createRoomServer({
    sim,
    data,
    bots,
    port: 0,
    host: '127.0.0.1',
    snapshotEvery: cfg.snapshotEvery ?? 2,
    stocks,
    startHealth: cfg.startHealth ?? 100,
    logger: null,
    now,
    rand: mulberry32(seed * 7919 + 17),
  });
  const { port } = await server.listen(0, '127.0.0.1');

  let proxy = null;
  let url = `ws://127.0.0.1:${port}`;
  if (impairment.mode === 'packet') {
    proxy = await createPacketProxy({
      targetPort: port,
      seed: seed * 31 + 7,
      latencyMs: impairment.latencyMs,
      jitterMs: impairment.jitterMs,
      lossRate: impairment.lossRate,
      now,
    });
    url = `ws://127.0.0.1:${proxy.port}`;
  }

  const hitEvents = [];
  const seenHitIds = new Set();
  const errors = [];
  const players = [];
  for (let i = 0; i < playerCount; i++) {
    const extra = (cfg.perPlayer && cfg.perPlayer[i]) || {};
    let WS = WebSocket;
    if (impairment.mode === 'message' || extra.latencyMs) {
      WS = createDelayedSocket({
        WS: WebSocket,
        seed: seed * 1000 + i,
        latencyMs: impairment.latencyMs,
        jitterMs: impairment.jitterMs,
        lossRate: impairment.lossRate,
        extraLatencyMs: extra.latencyMs || 0,
        now,
      });
    }
    const rng = mulberry32(seed * 97 + i * 13 + 1);
    const script = (SCRIPTS[scriptName] || brawlScript)(rng, cfg, data);
    const player = { i, lastSample: null, script, scriptCtx: { sample: null, selfSlot: -1, tick: 0 } };
    const client = createNetClient(url, {
      WebSocket: WS,
      sim,
      name: `P${i + 1}`,
      fighterId: (cfg.fighters || ['blaze', 'bruno', 'zip', 'mystic'])[i % (cfg.fighters || ['blaze', 'bruno', 'zip', 'mystic']).length],
      now,
      rand: mulberry32(seed * 11 + i),
      maxReconnectAttempts: cfg.maxReconnectAttempts ?? 4,
      replayHorizon: cfg.replayHorizon,
      pollInput: () => {
        player.scriptCtx.sample = player.lastSample;
        player.scriptCtx.selfSlot = client.state().localSlot;
        player.scriptCtx.serverTick = client.clock.tickNow();
        player.scriptCtx.frame = player.frame || 0;
        return script(player.scriptCtx);
      },
    });
    player.client = client;
    player.probe = makeProbe(player, data, hitEvents, seenHitIds);
    client.on('events', (batch) => player.probe.onEvents(batch.ev));
    client.on('error', (msg) => errors.push({ player: i, code: msg.code, message: msg.message }));
    client.on('match_end', (msg) => {
      player.matchEnd = msg;
    });
    players.push(player);
  }

  // ---- lobby
  const host = players[0];
  await host.client.connect();
  const joined = await host.client.createRoom();
  const code = joined.code;
  for (let i = 1; i < players.length; i++) {
    await players[i].client.connect();
    await players[i].client.joinRoom(code);
  }
  for (let b = 0; b < (cfg.bots || 0); b++) host.client.addBot((cfg.fighters || ['blaze'])[b % 4]);
  if (cfg.stageId) host.client.setStage(cfg.stageId);
  await new Promise((r) => setTimeout(r, 60));
  host.client.startMatch();

  // ---- drive
  const startedAt = now();
  let frameIndex = 0;
  let nextAt = now();
  let stopped = false;
  let timer = null;
  const stalls = players.map((p) => {
    const extra = (cfg.perPlayer && cfg.perPlayer[p.i]) || {};
    return {
      from: extra.stallAtMs != null ? startedAt + extra.stallAtMs : null,
      until: extra.stallAtMs != null ? startedAt + extra.stallAtMs + (extra.stallMs || 1500) : 0,
      throttleEvery: extra.throttleEvery || 1,
      stalled: false,
      done: false,
    };
  });

  function frame() {
    if (stopped) return;
    const t = now();
    while (t >= nextAt) {
      nextAt += TICK_MS;
      frameIndex++;
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        const s = stalls[i];
        if (s.from !== null && t >= s.from && t < s.until) {
          if (!s.stalled) {
            s.stalled = true;
            p.stallStartedAt = t;
          }
          continue; // temporary stall: no input, no sampling, no rendering
        }
        if (s.stalled && !s.done) {
          s.stalled = false;
          s.done = true;
          p.stallEndedAt = t;
          p.client.requestResync();
        }
        if (s.throttleEvery > 1 && frameIndex % s.throttleEvery !== 0) continue;
        p.frame = frameIndex;
        p.client.update(TICK_MS);
        const sample = p.client.sample();
        if (sample) {
          p.lastSample = sample;
          p.probe.onFrame(sample);
        }
      }
    }
    const elapsed = t - startedAt;
    const allEnded = players.every((p) => p.matchEnd);
    if (allEnded || elapsed >= seconds * 1000) {
      finish();
      return;
    }
    timer = setTimeout(frame, Math.max(0, nextAt - now()));
  }

  let report = null;
  function finish() {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    const serverStats = server.stats();
    const probes = summarizeProbes(players);
    const trades = countTrades(hitEvents);
    report = {
      scenario: cfg.name,
      seed,
      players: playerCount,
      bots: cfg.bots || 0,
      stageId: cfg.stageId || 'plains',
      script: scriptName,
      stocks,
      seconds: +((now() - startedAt) / 1000).toFixed(2),
      impairment,
      perPlayerImpairment: cfg.perPlayer || {},
      completed: players.every((p) => !!p.matchEnd),
      result: host.matchEnd || null,
      errors,
      hitEvents: hitEvents.length,
      trades,
      probes,
      clients: players.map((p) => ({
        player: p.i,
        rttMs: +p.client.state().rttMs.toFixed(2),
        metrics: p.client.metrics(),
        socket: p.client.socket ? p.client.socket.stats || null : null,
      })),
      server: {
        tickHz: serverStats.tickHz,
        snapshotEvery: serverStats.snapshotEvery,
        loop: serverStats.server,
        rooms: serverStats.rooms,
        connections: serverStats.connections,
      },
      proxy: proxy ? { ...proxy.stats } : null,
    };
  }

  timer = setTimeout(frame, 0);
  await new Promise((resolve) => {
    const wait = setInterval(() => {
      if (stopped) {
        clearInterval(wait);
        resolve();
      }
    }, 50);
  });

  for (const p of players) p.client.close();
  if (proxy) await proxy.close();
  await server.close();
  return report;
}

// ------------------------------------------------------------------ room-full

/** Fill a room to capacity, then prove the next join is refused clearly. */
export async function runRoomFull(cfg = {}) {
  const now = () => performance.now();
  const { sim, data, bots } = await loadDeps(cfg);
  const server = createRoomServer({ sim, data, bots, port: 0, host: '127.0.0.1', logger: null, now });
  const { port } = await server.listen(0, '127.0.0.1');
  const url = `ws://127.0.0.1:${port}`;
  const clients = [];
  const out = { scenario: 'room_full', capacity: cfg.players ?? 8, attempts: [], errors: [] };
  try {
    for (let i = 0; i < (cfg.players ?? 8); i++) {
      const client = createNetClient(url, {
        WebSocket,
        sim,
        name: `P${i + 1}`,
        fighterId: ['blaze', 'bruno', 'zip', 'mystic'][i % 4],
        now,
      });
      clients.push(client);
      await client.connect();
      if (i === 0) await client.createRoom();
      else await client.joinRoom(out.code);
      if (i === 0) out.code = client.state().roomCode;
    }
    const extra = createNetClient(url, { WebSocket, sim, name: 'P9', fighterId: 'blaze', now });
    clients.push(extra);
    await extra.connect();
    try {
      await extra.joinRoom(out.code);
      out.attempts.push({ attempt: 'join_full_room', refused: false });
    } catch (err) {
      out.attempts.push({ attempt: 'join_full_room', refused: true, code: err.code, message: err.message });
    }
    try {
      await extra.joinRoom('ZZZZ');
    } catch (err) {
      out.attempts.push({ attempt: 'join_unknown_room', refused: true, code: err.code, message: err.message });
    }
    out.occupancy = clients[0].state().room ? clients[0].state().room.occupancy : null;
    out.maxPlayers = clients[0].state().room ? clients[0].state().room.maxPlayers : null;
  } finally {
    for (const c of clients) c.close();
    await server.close();
  }
  return out;
}

// ------------------------------------------------------------------ slow client

/**
 * One client stops reading its socket. The server's outbound queue must cap itself:
 * snapshots coalesce, events are never dropped silently, and the connection is either
 * asked to resync or closed with CLOSE.SLOW_CLIENT.
 */
export async function runSlowClient(cfg = {}) {
  const now = () => performance.now();
  const { sim, data, bots } = await loadDeps(cfg);
  const server = createRoomServer({
    sim,
    data,
    bots,
    port: 0,
    host: '127.0.0.1',
    stocks: 3,
    logger: null,
    now,
    rand: mulberry32(4242),
    outHighWaterBytes: cfg.outHighWaterBytes ?? 8 * 1024,
    slowClientTimeoutMs: cfg.slowClientTimeoutMs ?? 1200,
  });
  const { port } = await server.listen(0, '127.0.0.1');
  const url = `ws://127.0.0.1:${port}`;
  const clients = [];
  const out = { scenario: 'slow_client', steps: [] };
  try {
    for (let i = 0; i < 3; i++) {
      const client = createNetClient(url, {
        WebSocket,
        sim,
        name: `P${i + 1}`,
        fighterId: ['blaze', 'bruno', 'zip'][i],
        now,
        pollInput: () => ({ mx: i === 1 ? 1 : -1, my: 0, jump: 0, attack: 1, special: 0 }),
      });
      clients.push(client);
      await client.connect();
      if (i === 0) await client.createRoom();
      else await client.joinRoom(clients[0].state().roomCode);
    }
    clients[0].startMatch();
    const started = now();
    while (now() - started < 800) {
      for (const c of clients) {
        c.update(TICK_MS);
        c.sample();
      }
      await new Promise((r) => setTimeout(r, TICK_MS));
    }

    // Freeze the third client's socket: it stops draining, so the server's queue grows.
    const slow = clients[2];
    const socket = slow.socket;
    const raw = socket && socket._socket ? socket._socket : null;
    if (raw && raw.pause) raw.pause();
    out.steps.push({ step: 'paused_socket', paused: !!raw });

    const t0 = now();
    let closedCode = null;
    let closedReason = null;
    const off = slow.on('close', (ev) => {
      closedCode = ev.code;
      closedReason = ev.reason;
    });
    while (now() - t0 < 6000 && closedCode === null) {
      for (const c of clients.slice(0, 2)) {
        c.update(TICK_MS);
        c.sample();
      }
      await new Promise((r) => setTimeout(r, TICK_MS));
    }
    off();
    const stats = server.stats();
    const conn = stats.connections.find((c) => c.playerId === slow.state().clientId);
    out.steps.push({
      step: 'server_side',
      closedCode,
      closedReason,
      serverClosedReason: conn ? conn.closedReason : null,
      stalledMs: +(now() - t0).toFixed(0),
      connection: conn || null,
      room: stats.rooms[0] ? { tick: stats.rooms[0].tick, mode: stats.rooms[0].mode } : null,
    });
    const healthy = clients[1];
    out.steps.push({
      step: 'healthy_client_unaffected',
      connected: healthy.state().connected,
      snapshots: healthy.metrics().counts.snaps,
      hashMismatch: healthy.metrics().counts.snapshotHashMismatch,
    });
  } finally {
    for (const c of clients) c.close();
    await server.close();
  }
  return out;
}

// ------------------------------------------------------------------ reconnect

/** Drop one client's socket mid-match and prove it resumes on the same seat. */
export async function runReconnect(cfg = {}) {
  const now = () => performance.now();
  const { sim, data, bots } = await loadDeps(cfg);
  const server = createRoomServer({ sim, data, bots, port: 0, host: '127.0.0.1', stocks: cfg.stocks ?? 3, logger: null, now });
  const { port } = await server.listen(0, '127.0.0.1');
  const url = `ws://127.0.0.1:${port}`;
  const clients = [];
  const out = { scenario: 'reconnect', steps: [] };
  try {
    for (let i = 0; i < 2; i++) {
      const client = createNetClient(url, {
        WebSocket,
        sim,
        name: `P${i + 1}`,
        fighterId: ['blaze', 'bruno'][i],
        now,
        maxReconnectAttempts: 8,
        pollInput: () => ({ mx: i === 0 ? 1 : -1, my: 0, jump: 0, attack: 1, special: 0 }),
      });
      clients.push(client);
      await client.connect();
      if (i === 0) await client.createRoom();
      else await client.joinRoom(clients[0].state().roomCode);
    }
    clients[0].startMatch();
    const drive = () => {
      for (const c of clients) {
        c.update(TICK_MS);
        c.sample();
      }
    };
    const started = now();
    while (now() - started < 1500) {
      drive();
      await new Promise((r) => setTimeout(r, TICK_MS));
    }
    const before = clients[1].state();
    out.steps.push({ step: 'before_drop', slot: before.localSlot, connected: before.connected, tick: clients[1].buffer.latest()?.tick ?? null });

    // Hard drop: close the socket without telling the client, so it must reconnect.
    const dropped = clients[1];
    dropped.dropSocketForTest();
    const t0 = now();
    let resumed = false;
    while (now() - t0 < 8000) {
      drive();
      await new Promise((r) => setTimeout(r, TICK_MS));
      if (dropped.state().connected && dropped.state().hasPrediction) {
        resumed = true;
        break;
      }
    }
    const after = dropped.state();
    out.steps.push({
      step: 'after_reconnect',
      resumed,
      resumeMs: +(now() - t0).toFixed(1),
      slot: after.localSlot,
      sameSeat: after.localSlot === before.localSlot,
      hasPrediction: after.hasPrediction,
      snapshotTick: dropped.buffer.latest()?.tick ?? null,
    });
    out.serverRooms = server.stats().rooms;
  } finally {
    for (const c of clients) c.close();
    await server.close();
  }
  return out;
}
