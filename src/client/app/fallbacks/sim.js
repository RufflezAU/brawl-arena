// FALLBACK SIMULATION — only used while `src/sim/index.js` (owned by `simcore`) is absent.
// It implements the contract's API and the conventions published in #27/#29 so the app boots,
// a match runs and every view can be developed against real state. It is NOT the authoritative
// simulation: `mods.js` prefers `src/sim/index.js` the moment that file exists.
//
// Pure JavaScript: no DOM, no Three.js, no clocks, no Math.random.

import { FIGHTERS, STAGES, ITEMS, TUNING } from './data.js';
import { createBot } from './bots.js';

export const TICK_HZ = 60;
export const DT = 1 / 60;

export const NO_INPUT = Object.freeze({
  mx: 0, my: 0, jump: false, attack: false, special: false,
  jumpPressed: false, attackPressed: false, specialPressed: false, specialReleased: false,
});

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Fill a complete InputFrame; edges come from `raw` when present, else from `prev`'s held state. */
export function makeInput(raw = {}, prev = NO_INPUT) {
  const jump = !!raw.jump;
  const attack = !!raw.attack;
  const special = !!raw.special;
  return {
    mx: clamp(Number(raw.mx) || 0, -1, 1),
    my: clamp(Number(raw.my) || 0, -1, 1),
    jump, attack, special,
    jumpPressed: raw.jumpPressed !== undefined ? !!raw.jumpPressed : jump && !prev.jump,
    attackPressed: raw.attackPressed !== undefined ? !!raw.attackPressed : attack && !prev.attack,
    specialPressed: raw.specialPressed !== undefined ? !!raw.specialPressed : special && !prev.special,
    specialReleased: raw.specialReleased !== undefined ? !!raw.specialReleased : !special && !!prev.special,
  };
}

function nextRandom(state) {
  let x = state.rng >>> 0 || 0x9e3779b9;
  x ^= x << 13; x >>>= 0;
  x ^= x >>> 17;
  x ^= x << 5; x >>>= 0;
  state.rng = x || 1;
  return (x >>> 0) / 4294967296;
}

function emit(state, type, data) {
  state.events.push({ t: state.tick, type, ...data });
}

function spawnPoint(state, slot) {
  const stage = STAGES[state.stageId];
  const list = stage.spawns && stage.spawns.length ? stage.spawns : [{ x: 480, y: -40 }];
  return list[slot % list.length];
}

export function createMatch(cfg = {}) {
  const stageId = STAGES[cfg.stageId] ? cfg.stageId : 'plains';
  const rules = { stocks: cfg.rules?.stocks ?? TUNING.stocks, startHealth: cfg.rules?.startHealth ?? TUNING.startHealth };
  const slotsCfg = cfg.slots && cfg.slots.length ? cfg.slots : [{ fighterId: 'blaze', kind: 'human' }];
  const state = {
    tick: 0,
    seed: (cfg.seed ?? 1) >>> 0,
    rng: ((cfg.seed ?? 1) >>> 0) || 1,
    stageId,
    rules,
    phase: 'countdown',
    winner: null,
    countdown: TUNING.countdownTicks,
    slots: [],
    projectiles: [],
    items: [],
    events: [],
    nextId: 1,
    itemTimer: TUNING.itemFirstSpawnTicks,
  };
  slotsCfg.forEach((c, i) => {
    const fighterId = FIGHTERS[c.fighterId] ? c.fighterId : 'blaze';
    const sp = spawnPoint(state, i);
    state.slots.push({
      slot: i, fighterId, kind: c.kind === 'bot' ? 'bot' : 'human',
      stocks: rules.stocks, health: rules.startHealth,
      eliminated: false, spectator: false,
      x: sp.x, y: sp.y, vx: 0, vy: 0, facing: i % 2 ? -1 : 1,
      onGround: false, jumpsLeft: TUNING.maxJumps, airTicks: 0,
      action: 'idle', actionTick: 0, actionTotal: 0, actionStage: null,
      move: null, aim: 'f', attackKind: null, attackId: 0,
      charge01: 0, chargeTicks: 0,
      invulnTicks: TUNING.respawnInvulnTicks, hitstunTicks: 0, hitstopTicks: 0,
      cooldown: 0, dropTicks: 0, jumpBuffer: 0, attackBuffer: 0,
      heldItem: null, itemAmmo: 0,
      respawnTicks: 0, lastHitBy: null,
      hitBy: {},
      prevInput: NO_INPUT,
    });
  });
  emit(state, 'countdown', { n: 3 });
  return state;
}

/** Reference `ground()`: the highest platform top the feet crossed downward this tick. */
function groundAt(state, x, prevY, y) {
  const plats = STAGES[state.stageId].platforms;
  let best = null;
  for (const p of plats) {
    const top = p.y + p.h;
    if (x > p.x - TUNING.footHalfWidth && x < p.x + p.w + TUNING.footHalfWidth && prevY >= top && y <= top) {
      if (best === null || top > best) best = top;
    }
  }
  return best;
}

function startAction(s, action, total) {
  s.action = action;
  s.actionTick = 0;
  s.actionTotal = total;
}

function isFree(s) {
  return s.action === 'idle' || s.action === 'run' || s.action === 'jump' || s.action === 'fall' || s.action === 'fastfall';
}

function applyHit(state, attacker, target, opts) {
  const F = FIGHTERS[target.fighterId];
  const damage = opts.damage * TUNING.damageScale;
  target.health = Math.max(0, target.health - damage);
  const pct = state.rules.startHealth - target.health;
  const kb = (opts.baseKb + pct * opts.kbScale + damage * TUNING.kbDmgScale) * (opts.kbMult ?? 1) / F.stats.weight;
  const rad = (opts.angle * Math.PI) / 180;
  const dirX = Math.cos(rad) * (opts.facing < 0 ? -1 : 1);
  const dirY = Math.sin(rad);
  target.vx = dirX * kb;
  target.vy = dirY * kb;
  target.onGround = false;
  target.hitstunTicks = Math.min(TUNING.hitstunMax, (kb * TUNING.hitstunKbScale) | 0);
  target.hitstopTicks = Math.min(TUNING.hitstopMax, Math.round(kb * TUNING.hitstopKbScale));
  startAction(target, 'hitstun', target.hitstunTicks);
  target.move = null;
  target.charge01 = 0;
  target.chargeTicks = 0;
  target.lastHitBy = attacker ? attacker.slot : null;
  emit(state, 'hit', {
    attacker: attacker ? attacker.slot : -1,
    target: target.slot,
    damage,
    kb,
    angle: opts.angle,
    heavy: !!opts.heavy,
    hitstopTicks: target.hitstopTicks,
    x: target.x,
    y: target.y + F.body.h / 2,
  });
  if (target.health <= 0) knockOut(state, target, 'health', dirX, dirY);
}

function knockOut(state, s, cause, dirX, dirY) {
  if (s.eliminated || s.respawnTicks > 0) return;
  emit(state, 'ko', { slot: s.slot, cause, x: s.x, y: s.y, dirX, dirY });
  s.stocks -= 1;
  emit(state, 'stock_lost', { slot: s.slot, stocks: s.stocks, cause });
  s.heldItem = null;
  s.itemAmmo = 0;
  s.vx = 0; s.vy = 0;
  s.hitstunTicks = 0; s.hitstopTicks = 0;
  s.charge01 = 0; s.chargeTicks = 0;
  s.move = null; s.attackKind = null;
  s.hitBy = {};
  if (s.stocks <= 0) {
    s.stocks = 0;
    s.eliminated = true;
    s.spectator = true;
    s.respawnTicks = 0;
    startAction(s, 'out', 0);
    emit(state, 'eliminated', { slot: s.slot });
  } else {
    s.health = state.rules.startHealth;
    s.respawnTicks = TUNING.respawnDelayTicks;
    startAction(s, 'respawn', TUNING.respawnDelayTicks);
  }
}

function fireProjectile(state, owner, spec, power01, kind) {
  const id = state.nextId++;
  const p = {
    id, owner: owner.slot, kind,
    x: owner.x + owner.facing * 22,
    y: owner.y + FIGHTERS[owner.fighterId].body.h * 0.5,
    vx: owner.facing * (spec.speed + (spec.chargeSpeed ?? 0) * power01),
    vy: 0,
    r: spec.size + (spec.chargeSize ?? 0) * power01,
    damage: spec.damage * (1 + (spec.chargeDamage ?? 0) * power01),
    kb: spec.kb + (spec.chargeKb ?? 0) * power01,
    angle: spec.angle,
    life: spec.life,
    fuseTicks: spec.fuseTicks ?? 0,
    power: power01,
  };
  state.projectiles.push(p);
  emit(state, 'projectile_spawn', { id, owner: owner.slot, kind, x: p.x, y: p.y });
  return p;
}

function updateSlot(state, s, rawInput) {
  const F = FIGHTERS[s.fighterId];
  const st = F.stats;
  const input = makeInput(rawInput || {}, s.prevInput);
  s.prevInput = input;

  if (s.invulnTicks > 0) s.invulnTicks--;
  if (s.cooldown > 0) s.cooldown--;
  if (s.dropTicks > 0) s.dropTicks--;

  if (s.hitstopTicks > 0) { s.hitstopTicks--; return; } // frozen: actionTick does not advance

  const stunned = s.hitstunTicks > 0;
  if (stunned) {
    s.hitstunTicks--;
    s.actionTick++;
    if (s.hitstunTicks === 0) startAction(s, 'idle', 0);
  } else {
    const dir = input.mx > 0.3 ? 1 : input.mx < -0.3 ? -1 : 0;
    const charging = s.action === 'special_charge';
    if ((isFree(s) || charging) && dir) {
      s.vx += dir * (s.onGround ? st.runAccel : st.airAccel) * (charging ? TUNING.chargeMoveScale : 1);
      s.facing = dir;
    }
    s.vx *= s.onGround ? st.groundFriction : st.airFriction;
    const max = s.onGround ? st.maxRun : st.airMaxSpeed;
    s.vx = clamp(s.vx, -max, max);

    if (input.jumpPressed) s.jumpBuffer = TUNING.jumpBufferTicks;
    else if (s.jumpBuffer > 0) s.jumpBuffer--;
    if (input.attackPressed) s.attackBuffer = TUNING.attackBufferTicks;
    else if (s.attackBuffer > 0) s.attackBuffer--;

    if (s.jumpBuffer > 0 && (isFree(s) || charging)) {
      if (s.onGround) {
        s.vy = st.jumpVel; s.onGround = false; s.jumpsLeft = TUNING.maxJumps - 1; s.airTicks = 1;
        s.jumpBuffer = 0;
        if (charging) { s.action = 'jump'; }
        emit(state, 'jump', { slot: s.slot, x: s.x, y: s.y });
      } else if (s.airTicks <= TUNING.lateJumpGrace && s.jumpsLeft === TUNING.maxJumps) {
        // Late-jump grace: this consumes the FIRST jump, so no extra aerial jump is granted.
        s.vy = st.jumpVel; s.jumpsLeft = TUNING.maxJumps - 1;
        s.jumpBuffer = 0;
        emit(state, 'jump', { slot: s.slot, x: s.x, y: s.y });
      } else if (s.jumpsLeft > 0) {
        s.vy = st.doubleJumpVel; s.jumpsLeft--;
        s.jumpBuffer = 0;
        emit(state, 'double_jump', { slot: s.slot, x: s.x, y: s.y });
      }
    }

    if (input.my < -0.5 && s.onGround) s.dropTicks = TUNING.dropThroughTicks;
    let fastFalling = false;
    if (input.my < -0.5 && !s.onGround && s.vy < 0) { s.vy -= TUNING.fastFallAccel; fastFalling = true; }

    const wantAttack = s.attackBuffer > 0 || (s.heldItem === 'blaster' && input.attack);
    if (wantAttack && s.cooldown <= 0 && isFree(s)) {
      s.attackBuffer = 0;
      if (s.heldItem === 'bomb') {
        const b = ITEMS.bomb;
        const p = fireProjectile(state, s, {
          speed: b.throwSpeedX, size: b.size, damage: b.damage, kb: b.kb, angle: 45, life: b.fuseTicks, fuseTicks: b.fuseTicks,
        }, 0, 'bomb');
        p.vy = b.throwSpeedY;
        p.vx += s.vx * 0.3;
        s.heldItem = null; s.itemAmmo = 0;
        s.cooldown = 20;
        startAction(s, 'item_throw', 10);
        emit(state, 'item_use', { slot: s.slot, kind: 'bomb' });
      } else if (s.heldItem === 'blaster') {
        const b = ITEMS.blaster;
        fireProjectile(state, s, b.projectile, 0, 'blaster');
        s.itemAmmo -= 1;
        s.cooldown = b.fireIntervalTicks;
        startAction(s, 'item_fire', 6);
        emit(state, 'item_use', { slot: s.slot, kind: 'blaster' });
        if (s.itemAmmo <= 0) { s.heldItem = null; emit(state, 'item_break', { slot: s.slot, kind: 'blaster' }); }
      } else {
        const aim = input.my > 0.5 ? 'u' : input.my < -0.5 ? 'd' : 'f';
        const moveId = aim === 'u' ? 'up' : aim === 'd' ? 'down' : 'forward';
        const mv = F.moves[moveId];
        s.aim = aim;
        s.move = moveId;
        s.attackKind = s.heldItem || 'unarmed';
        s.attackId = state.nextId++;
        s.cooldown = mv.cooldown ?? 22;
        startAction(s, 'attack_' + moveId, mv.startup + mv.active + mv.recovery);
        if (s.heldItem === 'bat' || s.heldItem === 'hammer') {
          s.itemAmmo -= 1;
          emit(state, 'item_use', { slot: s.slot, kind: s.heldItem });
          if (s.itemAmmo <= 0) { const k = s.heldItem; s.heldItem = null; emit(state, 'item_break', { slot: s.slot, kind: k }); }
        }
      }
    }

    if (input.specialPressed && s.cooldown <= 0 && isFree(s)) {
      s.chargeTicks = 0;
      s.charge01 = 0;
      startAction(s, 'special_charge', F.moves.special.charge.maxTicks);
      emit(state, 'charge_start', { slot: s.slot });
    } else if (s.action === 'special_charge') {
      const ch = F.moves.special.charge;
      s.chargeTicks++;
      s.actionTick = s.chargeTicks;
      s.charge01 = Math.min(1, s.chargeTicks / ch.maxTicks);
      if (s.chargeTicks === ch.maxTicks) emit(state, 'charge_ready', { slot: s.slot });
      if (!input.special) {
        const power = s.chargeTicks >= ch.scaleFromTicks ? s.chargeTicks / ch.maxTicks : 0;
        const spec = F.projectile;
        fireProjectile(state, s, {
          speed: spec.speed, size: spec.size, damage: spec.damage, kb: spec.kb, angle: spec.angle, life: spec.life,
          chargeSpeed: ch.speedBonus, chargeSize: ch.sizeBonus, chargeDamage: ch.damageBonus, chargeKb: ch.kbBonus,
        }, power, 'special');
        s.charge01 = 0;
        s.chargeTicks = 0;
        s.cooldown = F.moves.special.cooldown;
        startAction(s, 'special_release', F.moves.special.recovery);
        emit(state, 'charge_release', { slot: s.slot, power });
      }
    }

    if (s.action.startsWith('attack_') || s.action === 'special_release' || s.action === 'item_fire' || s.action === 'item_throw') {
      s.actionTick++;
      const mv = s.move ? F.moves[s.move] : null;
      s.actionStage = mv && s.action.startsWith('attack_')
        ? (s.actionTick < mv.startup ? 'startup' : s.actionTick < mv.startup + mv.active ? 'active' : 'recovery')
        : null;
      if (s.actionTick >= s.actionTotal) { startAction(s, 'idle', 0); s.move = null; s.actionStage = null; }
    }
  }

  // physics
  s.vy -= st.gravity;
  if (s.vy < -st.maxFall) s.vy = -st.maxFall;
  s.x += s.vx;
  const prevY = s.y;
  s.y += s.vy;
  const was = s.onGround;
  s.onGround = false;
  if (s.vy <= 0 && s.dropTicks === 0) {
    const top = groundAt(state, s.x, prevY, s.y);
    if (top !== null) {
      if (!was && s.vy < -TUNING.hardLandSpeed) emit(state, 'land', { slot: s.slot, x: s.x, y: top, speed: -s.vy });
      s.y = top; s.vy = 0; s.onGround = true;
    }
  }
  if (s.onGround) { s.jumpsLeft = TUNING.maxJumps; s.airTicks = 0; } else s.airTicks++;

  if (isFree(s) && !stunned) {
    s.action = s.onGround ? (Math.abs(s.vx) > 0.6 ? 'run' : 'idle') : s.vy > 0 ? 'jump' : 'fall';
    s.actionTick = 0;
    s.actionTotal = 0;
  }
}

function resolveMelee(state) {
  for (const a of state.slots) {
    if (a.eliminated || a.respawnTicks > 0 || !a.action.startsWith('attack_')) continue;
    const mv = FIGHTERS[a.fighterId].moves[a.move];
    if (!mv) continue;
    const item = a.attackKind === 'bat' ? ITEMS.bat : a.attackKind === 'hammer' ? ITEMS.hammer : null;
    for (const hb of mv.hitboxes) {
      if (a.actionTick < hb.from || a.actionTick > hb.to) continue;
      const minX = a.facing > 0 ? a.x + hb.x : a.x - hb.x - hb.w;
      const minY = a.y + hb.y;
      for (const v of state.slots) {
        if (v === a || v.eliminated || v.respawnTicks > 0 || v.invulnTicks > 0) continue;
        const key = a.attackId + ':' + v.slot;
        if (v.hitBy[key]) continue;
        const body = FIGHTERS[v.fighterId].body;
        const vx0 = v.x - body.w / 2;
        if (minX < vx0 + body.w && minX + hb.w > vx0 && minY < v.y + body.h && minY + hb.h > v.y) {
          v.hitBy[key] = 1;
          applyHit(state, a, v, {
            damage: mv.damage * (item ? item.damageMult : 1),
            baseKb: mv.baseKb, kbScale: mv.kbScale,
            kbMult: item ? item.kbMult : 1,
            angle: mv.angle, facing: a.facing,
            heavy: item ? item.heavy : mv.damage >= 7,
          });
        }
      }
    }
  }
}

function updateProjectiles(state) {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    if (p.kind === 'bomb') {
      p.vy -= ITEMS.bomb.gravity;
      const prevY = p.y;
      p.x += p.vx;
      p.y += p.vy;
      const top = groundAt(state, p.x, prevY, p.y);
      if (top !== null && p.vy <= 0) { p.y = top + p.r; p.vy = 0; p.vx *= 0.8; }
    } else {
      p.x += p.vx;
      p.y += p.vy;
    }
    p.life--;
    let dead = false;

    if (p.kind === 'bomb' && p.life <= 0) {
      dead = true;
      const b = ITEMS.bomb;
      emit(state, 'explosion', { x: p.x, y: p.y, radius: b.radius });
      for (const v of state.slots) {
        if (v.eliminated || v.respawnTicks > 0 || v.invulnTicks > 0) continue;
        const body = FIGHTERS[v.fighterId].body;
        const cx = v.x;
        const cy = v.y + body.h / 2;
        const dx = cx - p.x;
        const dy = cy - p.y - TUNING.explosionUpBias;
        if (Math.hypot(dx, dy) < b.radius) {
          applyHit(state, null, v, {
            damage: b.damage, baseKb: TUNING.kbBase, kbScale: TUNING.kbPctScale,
            kbMult: b.kb, angle: Math.atan2(dy, Math.abs(dx) || 1) * 180 / Math.PI, facing: dx < 0 ? -1 : 1, heavy: true,
          });
        }
      }
      emit(state, 'projectile_expire', { id: p.id, kind: p.kind, x: p.x, y: p.y });
    } else {
      for (const v of state.slots) {
        if (v.eliminated || v.respawnTicks > 0 || v.invulnTicks > 0 || v.slot === p.owner) continue;
        const body = FIGHTERS[v.fighterId].body;
        if (Math.abs(v.x - p.x) < p.r + body.w / 2 && Math.abs(v.y + body.h / 2 - p.y) < p.r + body.h / 2) {
          emit(state, 'projectile_hit', { id: p.id, owner: p.owner, target: v.slot, x: p.x, y: p.y });
          applyHit(state, state.slots[p.owner] || null, v, {
            damage: p.damage, baseKb: TUNING.kbBase, kbScale: TUNING.kbPctScale,
            kbMult: p.kb, angle: p.angle, facing: p.vx < 0 ? -1 : 1, heavy: p.kind === 'special' && p.power > 0.4,
          });
          if (p.kind !== 'bomb') { dead = true; break; }
        }
      }
      if (!dead && p.life <= 0) {
        dead = true;
        emit(state, 'projectile_expire', { id: p.id, kind: p.kind, x: p.x, y: p.y });
      }
    }
    if (dead) state.projectiles.splice(i, 1);
  }
}

function updateItems(state) {
  const stage = STAGES[state.stageId];
  const max = stage.size === 'xl' ? TUNING.itemMaxXL : TUNING.itemMaxCompact;
  if (--state.itemTimer <= 0) {
    state.itemTimer = TUNING.itemSpawnIntervalMin + ((nextRandom(state) * (TUNING.itemSpawnIntervalMax - TUNING.itemSpawnIntervalMin)) | 0);
    if (state.items.length < max && stage.platforms.length) {
      const p = stage.platforms[(nextRandom(state) * stage.platforms.length) | 0];
      const roll = nextRandom(state);
      const kind = roll < 0.28 ? 'heal' : roll < 0.46 ? 'bat' : roll < 0.64 ? 'bomb' : roll < 0.82 ? 'hammer' : 'blaster';
      const it = {
        id: state.nextId++, kind,
        x: p.x + 20 + nextRandom(state) * Math.max(1, p.w - 40),
        y: p.y + p.h + TUNING.itemSpawnHeight,
        vy: 0, state: 'falling', fuseTicks: 0, ammo: 0, age: 0,
      };
      state.items.push(it);
      emit(state, 'spawn_item', { id: it.id, kind, x: it.x, y: it.y });
    }
  }

  for (let i = state.items.length - 1; i >= 0; i--) {
    const it = state.items[i];
    const prevY = it.y;
    it.vy = Math.max(it.vy - TUNING.itemGravity, -TUNING.itemMaxFall);
    it.y += it.vy;
    const top = groundAt(state, it.x, prevY - ITEMS[it.kind].size, it.y - ITEMS[it.kind].size);
    if (top !== null && it.vy <= 0) { it.y = top + ITEMS[it.kind].size; it.vy = 0; it.state = 'resting'; }
    it.age++;
    let taken = false;
    for (const s of state.slots) {
      if (s.eliminated || s.respawnTicks > 0) continue;
      if (it.kind !== 'heal' && s.heldItem) continue;
      const body = FIGHTERS[s.fighterId].body;
      if (Math.abs(it.x - s.x) < TUNING.itemPickupHalfW && Math.abs(it.y - (s.y + body.h / 2)) < TUNING.itemPickupHalfH) {
        taken = true;
        emit(state, 'pickup', { slot: s.slot, item: it.id, kind: it.kind, x: it.x, y: it.y });
        if (it.kind === 'heal') {
          s.health = Math.min(state.rules.startHealth, s.health + ITEMS.heal.heal);
          emit(state, 'item_use', { slot: s.slot, kind: 'heal' });
        } else {
          s.heldItem = it.kind;
          s.itemAmmo = it.kind === 'blaster' ? ITEMS.blaster.magazine : it.kind === 'bat' ? ITEMS.bat.uses : it.kind === 'hammer' ? ITEMS.hammer.uses : 1;
        }
        break; // one pickup per item
      }
    }
    if (taken || it.age > TUNING.itemLifetimeTicks || it.y < stage.blast.bottom) state.items.splice(i, 1);
  }
}

function checkBoundaries(state) {
  const blast = STAGES[state.stageId].blast;
  for (const s of state.slots) {
    if (s.eliminated) continue;
    if (s.respawnTicks > 0) {
      if (--s.respawnTicks === 0) {
        const sp = spawnPoint(state, s.slot);
        s.x = sp.x; s.y = sp.y; s.vx = 0; s.vy = 0;
        s.health = state.rules.startHealth;
        s.invulnTicks = TUNING.respawnInvulnTicks;
        s.jumpsLeft = TUNING.maxJumps;
        s.hitstunTicks = 0; s.hitstopTicks = 0;
        startAction(s, 'idle', 0);
        emit(state, 'respawn', { slot: s.slot, x: s.x, y: s.y });
      }
      continue;
    }
    if (s.x < blast.left || s.x > blast.right || s.y > blast.top || s.y < blast.bottom) {
      knockOut(state, s, 'ringout', Math.sign(s.vx) || s.facing, Math.sign(s.vy) || 0);
    }
  }
  const alive = state.slots.filter((s) => !s.eliminated);
  if (alive.length <= 1 && state.slots.length > 1) {
    state.phase = 'over';
    state.winner = alive.length === 1 ? alive[0].slot : null;
    emit(state, 'match_end', { winner: state.winner, draw: alive.length === 0 });
  }
}

export function step(state, inputs = []) {
  state.tick++;
  if (state.phase === 'countdown') {
    state.countdown--;
    if (state.countdown === 120 || state.countdown === 60) emit(state, 'countdown', { n: state.countdown / 60 });
    if (state.countdown <= 0) { state.phase = 'fight'; emit(state, 'fight_start', {}); }
    return;
  }
  if (state.phase === 'over') return;

  for (const s of state.slots) {
    if (s.eliminated || s.respawnTicks > 0) continue;
    updateSlot(state, s, inputs[s.slot]);
  }
  resolveMelee(state);
  updateProjectiles(state);
  updateItems(state);
  checkBoundaries(state);
}

export function snapshot(state) {
  return JSON.parse(JSON.stringify({ ...state, events: [] }));
}

export function restore(snap) {
  const state = JSON.parse(JSON.stringify(snap));
  state.events = [];
  return state;
}

export function stateHash(state) {
  const s = snapshot(state);
  const text = JSON.stringify(s);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export { createBot };
