// Acceptance step 5 — combat: one hit per eligible target, aim independent of the jump edge,
// charge release, held fire, projectile expiry, and attack timings against the reference.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  match,
  step,
  NO_INPUT,
  startFight,
  place,
  parkOnTopLedge,
  mainPlatform,
  runHeld,
  press,
  give,
  FIGHTERS,
  TUNING,
  ITEMS,
  of,
  first,
} from './support/harness.mjs';
import { IDLE, latcher } from './support/inputs.mjs';
import { REF_ATTACK, REF_SPECIAL, REF_BLASTER } from './support/reference.mjs';

const ATTACK = { ...IDLE, attack: true };
const SPECIAL = { ...IDLE, special: true };

function arena({ stageId = 'plains', fighters = ['blaze', 'bruno', 'zip', 'mystic'] } = {}) {
  const state = match({ stageId, fighters });
  startFight(state);
  return state;
}

test('each attack hit resolves exactly once per eligible target', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  const x = main.x + 60;

  place(state, 0, { x, y: top, facing: 1 });
  place(state, 1, { x: x + 30, y: top });
  place(state, 2, { x: x + 50, y: top });
  // Slot 3 is in range but invulnerable: it is not an eligible target.
  place(state, 3, { x: x + 20, y: top });
  state.slots[3].invulnTicks = 999;

  const run = press(state, ATTACK, 1, 80);
  const hits = of(run.events, 'hit');

  const byTarget = new Map();
  for (const h of hits) byTarget.set(h.target, (byTarget.get(h.target) ?? 0) + 1);
  assert.equal(byTarget.get(1), 1, 'target 1 is hit exactly once');
  assert.equal(byTarget.get(2), 1, 'target 2 is hit exactly once');
  assert.equal(byTarget.has(3), false, 'an invulnerable target is not hit');
  assert.equal(hits.every((h) => h.attacker === 0), true, 'the attacker never hits itself');
});

test('a second swing after the cooldown lands again (hit bookkeeping is per attack, not per target)', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  const x = main.x + 60;
  place(state, 0, { x, y: top, facing: 1 });
  place(state, 1, { x: x + 30, y: top });
  state.slots[1].health = 100;

  const cooldown = FIGHTERS.blaze.moves.forward.cooldown;
  const first1 = press(state, ATTACK, 1, cooldown);
  assert.equal(of(first1.events, 'hit').length, 1, 'the first swing hits');

  // The first hit launched the target away; put it back in range for the second swing.
  place(state, 1, { x: x + 30, y: top });
  state.slots[1].health = 100;
  const second = press(state, ATTACK, 1, 60);
  assert.equal(of(second.events, 'hit').length, 1, 'the second swing hits again');
});

test('directional attacks follow the aim, not the jump edge', () => {
  for (const [aim, action] of [
    [0, 'attack_forward'],
    [1, 'attack_up'],
    [-1, 'attack_down'],
  ]) {
    // On the ground with no jump at all.
    const state = arena({ fighters: ['blaze', 'bruno'] });
    const main = mainPlatform(state.stageId);
    place(state, 0, { x: main.x + main.w / 2, y: main.y + main.h, facing: 1 });
    place(state, 1, { x: main.x + main.w / 2 + 400, y: main.y + main.h });
    runHeld(state, { ...ATTACK, my: aim }, 1);
    assert.equal(state.slots[0].action, action, `my=${aim} on the ground must start ${action}`);

    // In the air with the jump button held as well: the aim still decides.
    const air = arena({ fighters: ['blaze', 'bruno'] });
    place(air, 0, { x: main.x + main.w / 2, y: main.y + main.h + 120, onGround: false });
    place(air, 1, { x: main.x + main.w / 2 + 400, y: main.y + main.h });
    runHeld(air, { ...IDLE, jump: true, my: aim }, 2);
    runHeld(air, { ...ATTACK, my: aim }, 1);
    assert.equal(air.slots[0].action, action, `my=${aim} with jump held must still start ${action}`);
  }
});

test('the special can be tapped: a short press releases the base projectile', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);

  const run = press(state, SPECIAL, 1, 3);
  const spawn = of(run.events, 'projectile_spawn');
  assert.equal(spawn.length, 1, 'a tap fires exactly one projectile');
  assert.equal(of(run.events, 'charge_start').length, 1, 'charging starts on the press');
  assert.equal(of(run.events, 'charge_release').length, 1, 'and releases on the let-go');

  const p = state.projectiles[0];
  assert.ok(p, 'the projectile is in state');
  const ref = FIGHTERS.blaze.projectile;
  assert.ok(Math.abs(Math.abs(p.vx) - ref.speed) < 0.001, `tap speed ${p.vx} vs ${ref.speed}`);
  assert.ok(Math.abs(p.r - ref.size) < 0.001, `tap radius ${p.r} vs ${ref.size}`);
  assert.ok(p.life <= ref.life && p.life >= ref.life - 6, `life ${p.life} vs ${ref.life} (the run keeps stepping after the shot)`);
});

test('the special charges to full and releases the charged projectile', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);

  const max = FIGHTERS.blaze.moves.special.charge.maxTicks;
  const charging = press(state, SPECIAL, max, 0);
  const ready = first(charging.events, 'charge_ready');
  assert.ok(ready, 'charge_ready fires at full charge');
  assert.ok(ready.step >= max - 2 && ready.step <= max, `charge_ready at step ${ready.step} vs max ${max}`);
  assert.equal(state.slots[0].charge01, 1, 'charge01 reaches 1');

  const release = press(state, IDLE, 1, 2);
  assert.equal(of(release.events, 'charge_release').length, 1, 'releasing emits charge_release');
  const p = state.projectiles[0];
  assert.ok(p, 'the charged projectile is in state');
  const charge = FIGHTERS.blaze.moves.special.charge;
  const refSpeed = FIGHTERS.blaze.projectile.speed + charge.speedBonus;
  const refSize = FIGHTERS.blaze.projectile.size + charge.sizeBonus;
  assert.ok(Math.abs(Math.abs(p.vx) - refSpeed) < 0.001, `charged speed ${p.vx} vs ${refSpeed}`);
  assert.ok(Math.abs(p.r - refSize) < 0.001, `charged radius ${p.r} vs ${refSize}`);
  assert.equal(state.slots[0].charge01, 0, 'charge01 resets on release');
});

test('a hold shorter than the charge minimum fires the base projectile (reference p = 0 below 8 ticks)', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);
  const charge = FIGHTERS.blaze.moves.special.charge;
  const min = charge.minTicks ?? charge.scaleFromTicks;
  press(state, SPECIAL, Math.max(1, min - 2), 3);
  const p = state.projectiles[0];
  assert.ok(p, 'a projectile was fired');
  assert.ok(Math.abs(Math.abs(p.vx) - FIGHTERS.blaze.projectile.speed) < 0.001, 'still the base shot');
});

test('the special respects its cooldown', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);
  const cooldown = FIGHTERS.blaze.moves.special.cooldown;

  const a = press(state, SPECIAL, 1, 1);
  const b = press(state, SPECIAL, 1, 1);
  assert.equal(of(a.events, 'projectile_spawn').length + of(b.events, 'projectile_spawn').length, 1,
    'the cooldown blocks a second shot');

  runHeld(state, IDLE, cooldown);
  const c = press(state, SPECIAL, 1, 2);
  assert.equal(of(c.events, 'projectile_spawn').length, 1, 'after the cooldown a new shot fires');
});

test('a projectile expires on its own lifetime', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);

  const life = FIGHTERS.blaze.projectile.life;
  const run = press(state, SPECIAL, 1, life + 12);
  const spawn = first(run.events, 'projectile_spawn');
  const expire = first(run.events, 'projectile_expire');
  assert.ok(spawn, 'the shot was fired');
  assert.ok(expire, 'the projectile expires without hitting anything');
  const delta = expire.step - spawn.step;
  assert.ok(Math.abs(delta - life) <= 2, `expiry ${delta} steps after spawn vs life ${life}`);
  assert.equal(state.projectiles.length, 0, 'and it is gone from state');
  assert.equal(of(run.events, 'projectile_hit').length, 0, 'nothing was hit on the way');
});

test('a projectile hits once and is consumed', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 200, y: top });
  state.slots[1].health = 100;

  const run = press(state, SPECIAL, 1, 60);
  const hits = of(run.events, 'projectile_hit');
  assert.equal(hits.length, 1, 'exactly one projectile hit');
  assert.equal(hits[0].target, 1);
  assert.equal(state.projectiles.length, 0, 'the projectile is consumed');
  assert.ok(state.slots[1].health < 100, 'the target took damage');
});

test('the blaster fires on a held attack, one shot per interval, until the magazine is empty', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);

  const s = give(state, 0, 'blaster', ITEMS.blaster.magazine);

  const run = press(state, ATTACK, 220, 0);
  const shots = of(run.events, 'projectile_spawn');
  assert.equal(shots.length, ITEMS.blaster.magazine, `the magazine is ${ITEMS.blaster.magazine} shots`);
  const gaps = shots.slice(1).map((e, i) => e.step - shots[i].step);
  assert.ok(gaps.every((g) => g === ITEMS.blaster.fireIntervalTicks),
    `fire interval ${gaps} vs ${ITEMS.blaster.fireIntervalTicks}`);
  assert.equal(s.heldItem, null, 'the empty blaster leaves the fighter');
  assert.equal(s.itemAmmo, 0);
});

test('a blaster tap fires one shot only', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);
  const s = give(state, 0, 'blaster', ITEMS.blaster.magazine);
  const run = press(state, ATTACK, 1, 40);
  assert.equal(of(run.events, 'projectile_spawn').length, 1);
  assert.equal(s.itemAmmo, ITEMS.blaster.magazine - 1);
});

test('attack timings match the reference prototype (repeated runs)', () => {
  // Reference: press tick 0, first active tick 4, last active tick 9, swing ends at 16,
  // next swing allowed 22 ticks after the press.
  // Per #45 the coordinator approved a documented deviation: Bruno gets a long, readable windup
  // and a punishable recovery, Zip gets quick attacks with a smaller payoff; Blaze and Mystic
  // keep the reference 4/6/6. This test asserts exact reference equality for the two fighters
  // that must match and asserts the shape of the deviation for the other two.
  const DEVIATING = {
    bruno: { minStartup: 8, minRecovery: 10 },
    zip: { maxStartup: 4, maxRecovery: 6 },
  };

  for (const fighterId of ['blaze', 'bruno', 'zip', 'mystic']) {
    const move = FIGHTERS[fighterId].moves.forward;
    const total = move.startup + move.active + move.recovery;
    const hb = move.hitboxes[0];

    // Invariant every fighter must keep: the hitbox window is exactly [startup, startup+active).
    assert.equal(hb.from, move.startup, `${fighterId}: hitbox window must start at startup`);
    assert.equal(hb.to, move.startup + move.active, `${fighterId}: hitbox window must end at startup+active`);

    if (!DEVIATING[fighterId]) {
      assert.equal(move.startup, REF_ATTACK.startupTicks, `${fighterId}: startup ${move.startup} vs reference ${REF_ATTACK.startupTicks}`);
      assert.equal(move.active, REF_ATTACK.activeTicks, `${fighterId}: active ${move.active} vs reference ${REF_ATTACK.activeTicks}`);
      assert.equal(move.recovery, REF_ATTACK.totalTicks - REF_ATTACK.startupTicks - REF_ATTACK.activeTicks,
        `${fighterId}: recovery ${move.recovery} vs reference`);
      assert.equal(move.cooldown, REF_ATTACK.cooldown, `${fighterId}: cooldown ${move.cooldown} vs reference ${REF_ATTACK.cooldown}`);
    } else if (fighterId === 'bruno') {
      assert.ok(move.startup >= DEVIATING.bruno.minStartup,
        `Bruno's windup must be readable at 60 Hz: startup ${move.startup} ticks`);
      assert.ok(move.recovery >= DEVIATING.bruno.minRecovery,
        `Bruno's whiff must be punishable: recovery ${move.recovery} ticks`);
    } else {
      assert.ok(move.startup <= DEVIATING.zip.maxStartup, `Zip must stay quick: startup ${move.startup}`);
      assert.ok(move.recovery <= DEVIATING.zip.maxRecovery, `Zip must recover quickly: recovery ${move.recovery}`);
      assert.ok(move.damage <= FIGHTERS.blaze.moves.forward.damage,
        `Zip's quick attack must have a smaller payoff than Blaze's (${move.damage} vs ${FIGHTERS.blaze.moves.forward.damage})`);
    }

    for (let rep = 0; rep < 3; rep++) {
      const state = arena({ fighters: [fighterId, 'bruno'] });
      const main = mainPlatform(state.stageId);
      const top = main.y + main.h;
      const x = main.x + 60;
      place(state, 0, { x, y: top, facing: 1 });
      place(state, 1, { x: x + 30, y: top });
      state.slots[1].health = 100;

      const run = press(state, ATTACK, 1, 90);
      const all = of(run.events, 'hit');
      assert.equal(all.length, 1, `${fighterId}: one hit per swing`);
      assert.equal(all[0].step, move.startup,
        `${fighterId}: first hit ${all[0].step} steps after the press vs the move's startup ${move.startup}`);
      assert.equal(state.slots[0].action !== 'attack_forward' || state.slots[0].actionTick >= total, true,
        `${fighterId}: the swing must finish within ${total} action ticks`);
    }
  }
  void TUNING;
  void REF_SPECIAL;
  void REF_BLASTER;
});

test('damage, knockback and hitstun follow the reference formula', () => {
  // Reference hit(): dmg *= 1.4; v.dmg += dmg; kb = (4 + v.dmg * .13 + dmg * .3) * m / weight;
  // stun = min(40, kb * 1.8 | 0). `data` folds each fighter's TY.d into move.damage, so the
  // simulation must apply only TUNING.damageScale.
  const target = 'bruno';
  const targetWeight = FIGHTERS[target].stats.weight;

  const cases = [
    { label: 'unarmed forward', item: null, input: ATTACK, dx: 30 },
    { label: 'bat forward', item: 'bat', input: ATTACK, dx: 30 },
    { label: 'hammer forward', item: 'hammer', input: ATTACK, dx: 30 },
    { label: 'special shot', item: null, input: SPECIAL, dx: 140 },
  ];

  for (const id of ['blaze', 'bruno', 'zip', 'mystic']) {
    for (const c of cases) {
      for (const health of [100, 40]) {
        const state = arena({ fighters: [id, target] });
        const main = mainPlatform(state.stageId);
        const top = main.y + main.h;
        place(state, 0, { x: main.x + 60, y: top, facing: 1 });
        place(state, 1, { x: main.x + 60 + c.dx, y: top });
        state.slots[1].health = health;
        if (c.item) give(state, 0, c.item, 1);

        // Step until the hit lands so the hitstun can be read on the tick it is applied.
        let hit = null;
        for (let t = 0; t < 90 && !hit; t++) {
          const run = press(state, c.input, t === 0 ? 1 : 0, 1);
          hit = first(run.events, 'hit');
        }
        assert.ok(hit, `${id} ${c.label} at ${health}% must connect`);

        const move = FIGHTERS[id].moves.forward;
        const base = c.input === SPECIAL ? FIGHTERS[id].projectile.damage : move.damage;
        const damageMult = c.item ? ITEMS[c.item].damageMult : 1;
        const kbMult = c.item ? ITEMS[c.item].kbMult : c.input === SPECIAL ? FIGHTERS[id].projectile.kb : 1;
        const wantDamage = base * TUNING.damageScale * damageMult;
        const pct = TUNING.startHealth - health + wantDamage;
        const wantKb = ((TUNING.kbBase + pct * move.kbScale + wantDamage * TUNING.kbDmgScale) * kbMult) / targetWeight;
        const wantStun = Math.min(TUNING.hitstunMax, Math.floor(wantKb * TUNING.hitstunKbScale));

        assert.ok(Math.abs(hit.damage - wantDamage) < 1e-9,
          `${id} ${c.label} at ${health}%: damage ${hit.damage} vs ${wantDamage}`);
        assert.ok(Math.abs(hit.kb - wantKb) < 1e-9,
          `${id} ${c.label} at ${health}%: knockback ${hit.kb} vs ${wantKb}`);
        assert.equal(state.slots[1].hitstunTicks, wantStun,
          `${id} ${c.label} at ${health}%: hitstun ${state.slots[1].hitstunTicks} vs ${wantStun}`);
        assert.equal(hit.heavy, c.item === 'hammer', `${id} ${c.label}: heavy flag`);
        assert.ok(hit.hitstopTicks >= TUNING.hitstopMin && hit.hitstopTicks <= TUNING.hitstopMax,
          `${id} ${c.label}: hitstop ${hit.hitstopTicks} inside ${TUNING.hitstopMin}..${TUNING.hitstopMax}`);
      }
    }
  }
});

test('the special release is observable as an action', () => {
  // data's #73 gave moves.special a 6-tick recovery so the release pose has ticks to land on.
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  place(state, 0, { x: main.x + 20, y: main.y + main.h, facing: 1 });
  parkOnTopLedge(state, 1);
  assert.equal(FIGHTERS.blaze.moves.special.recovery, 6, 'the documented 6-tick release recovery');

  const latch = latcher();
  const actions = [];
  for (let i = 0; i < 14; i++) {
    step(state, [latch(i === 0 ? SPECIAL : IDLE), NO_INPUT]);
    actions.push(state.slots[0].action);
    state.events.length = 0;
  }
  assert.equal(actions[0], 'special_charge', `the press starts the charge (got ${actions[0]})`);
  const releaseTicks = actions.filter((a) => a === 'special_release').length;
  assert.ok(releaseTicks >= 1, `the release must be observable (${actions.join(',')})`);
  assert.equal(releaseTicks, FIGHTERS.blaze.moves.special.recovery,
    `the release action must last the recovery (${releaseTicks} of ${FIGHTERS.blaze.moves.special.recovery}; ${actions.join(',')})`);
  assert.equal(actions[actions.length - 1], 'idle', 'control returns afterwards');
});
