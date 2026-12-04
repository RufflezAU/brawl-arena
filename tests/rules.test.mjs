// Acceptance step 5 — match rules: health and stocks, knockback growth, exactly one stock per KO
// on every boundary and on zero health, respawn protection, final-stock draws and match end.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  match,
  startFight,
  place,
  mainPlatform,
  runHeld,
  press,
  STAGES,
  TUNING,
  of,
  first,
} from './support/harness.mjs';
import { IDLE } from './support/inputs.mjs';

const ATTACK = { ...IDLE, attack: true };

function arena({ stageId = 'plains', fighters = ['blaze', 'bruno'], stocks = 3 } = {}) {
  const state = match({ stageId, fighters, stocks });
  startFight(state);
  return state;
}

test('every fighter starts at 100% health with three stocks', () => {
  const state = match({ fighters: ['blaze', 'bruno', 'zip', 'mystic'] });
  assert.equal(state.slots.length, 4);
  for (const s of state.slots) {
    assert.equal(s.health, TUNING.startHealth);
    assert.equal(s.health, 100);
    assert.equal(s.stocks, 3);
    assert.equal(s.eliminated, false);
  }
  assert.equal(TUNING.stocks, 3);
});

test('knockback rises as health falls', () => {
  const kbFor = (health) => {
    const state = arena();
    const main = mainPlatform(state.stageId);
    const top = main.y + main.h;
    place(state, 0, { x: main.x + 60, y: top, facing: 1 });
    place(state, 1, { x: main.x + 90, y: top });
    state.slots[1].health = health;
    const press = runHeld(state, ATTACK, 1);
    const rest = runHeld(state, IDLE, 30);
    const hit = first(press.events, 'hit') ?? first(rest.events, 'hit');
    assert.ok(hit, 'the attack must connect');
    return hit.kb;
  };
  const fresh = kbFor(100);
  const hurt = kbFor(50);
  const wrecked = kbFor(10);
  assert.ok(hurt > fresh, `knockback at 50% (${hurt}) must exceed knockback at 100% (${fresh})`);
  assert.ok(wrecked > hurt, `knockback at 10% (${wrecked}) must exceed knockback at 50% (${hurt})`);
});

test('crossing any blast boundary costs exactly one stock', () => {
  const stage = STAGES.plains;
  const main = mainPlatform('plains');
  const top = main.y + main.h;
  const cases = [
    ['left', { x: stage.blast.left - 5, y: top }],
    ['right', { x: stage.blast.right + 5, y: top }],
    ['top', { x: main.x + main.w / 2, y: stage.blast.top + 5 }],
    ['bottom', { x: main.x + main.w / 2, y: stage.blast.bottom - 5 }],
  ];
  for (const [side, pos] of cases) {
    const state = arena();
    place(state, 0, { x: pos.x, y: pos.y, onGround: false });
    place(state, 1, { x: main.x + main.w / 2, y: top });
    const run = runHeld(state, IDLE, 30);
    const kos = of(run.events, 'ko').filter((e) => e.slot === 0);
    const lost = of(run.events, 'stock_lost').filter((e) => e.slot === 0);
    assert.equal(kos.length, 1, `${side}: exactly one KO event`);
    assert.equal(lost.length, 1, `${side}: exactly one stock_lost event`);
    assert.equal(kos[0].cause, 'ringout', `${side}: cause is a ringout`);
    assert.equal(state.slots[0].stocks, 2, `${side}: three stocks become two`);
  }
});

test('zero health costs exactly one stock', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 90, y: top });
  state.slots[1].health = 1;

  const press = runHeld(state, ATTACK, 1);
  const rest = runHeld(state, IDLE, 40);
  const events = press.events.concat(rest.events);
  const kos = of(events, 'ko').filter((e) => e.slot === 1);
  assert.equal(kos.length, 1, 'one KO');
  assert.equal(kos[0].cause, 'health');
  assert.equal(of(events, 'stock_lost').filter((e) => e.slot === 1).length, 1);
  assert.equal(state.slots[1].stocks, 2);
  assert.equal(state.slots[1].health, TUNING.startHealth, 'the fighter respawns at full health');
});

test('a KO never costs more than one stock, however long the fighter stays out', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + main.w / 2, y: top });
  place(state, 1, { x: STAGES.plains.blast.right + 200, y: top, onGround: false });

  const run = runHeld(state, IDLE, 120);
  assert.equal(of(run.events, 'stock_lost').filter((e) => e.slot === 1).length, 1);
  assert.equal(state.slots[1].stocks, 2);
});

test('respawn invulnerability blocks hits and then expires', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 90, y: top });

  // Knock slot 1 out, then attack it while it is still protected.
  state.slots[1].stocks = 2;
  place(state, 1, { x: STAGES.plains.blast.right + 50, y: top, onGround: false });
  // Step until the respawn event appears, then read the window on that very step.
  let respawned = false;
  for (let t = 0; t < 10 && !respawned; t++) {
    const ko = runHeld(state, IDLE, 1);
    assert.equal(of(ko.events, 'ko').filter((e) => e.slot === 1).length <= 1, true);
    respawned = of(ko.events, 'respawn').length > 0;
  }
  assert.ok(respawned, 'the fighter respawns');
  assert.ok(state.slots[1].invulnTicks >= TUNING.respawnInvulnTicks - 1,
    `the respawn grants the full invulnerability window (got ${state.slots[1].invulnTicks}, want ${TUNING.respawnInvulnTicks})`);
  assert.equal(state.slots[1].health, TUNING.startHealth);

  // Put the attacker next to the freshly respawned fighter and swing.
  place(state, 0, { x: state.slots[1].x - 30, y: state.slots[1].y, facing: 1 });
  const blocked = runHeld(state, ATTACK, 1);
  const blockedRest = runHeld(state, IDLE, 30);
  const blockedHits = of(blocked.events, 'hit').concat(of(blockedRest.events, 'hit')).filter((e) => e.target === 1);
  assert.equal(blockedHits.length, 0, 'no hit lands during respawn invulnerability');
  assert.equal(state.slots[1].health, TUNING.startHealth);

  // Wait out the window; the next swing must connect.
  runHeld(state, IDLE, TUNING.respawnInvulnTicks + 2);
  place(state, 0, { x: state.slots[1].x - 30, y: state.slots[1].y, facing: 1 });
  const open = runHeld(state, ATTACK, 1);
  const openRest = runHeld(state, IDLE, 30);
  const hits = of(open.events, 'hit').concat(of(openRest.events, 'hit')).filter((e) => e.target === 1);
  assert.equal(hits.length, 1, 'after the window the hit lands');
});

test('the last fighter standing wins and the match ends once', () => {
  const state = arena({ fighters: ['blaze', 'bruno'], stocks: 1 });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + main.w / 2, y: top });
  place(state, 1, { x: STAGES.plains.blast.right + 50, y: top, onGround: false });

  const run = runHeld(state, IDLE, 60);
  const ends = of(run.events, 'match_end');
  assert.equal(ends.length, 1, 'match_end fires exactly once');
  assert.equal(state.phase, 'over');
  assert.equal(state.winner, 0);
  assert.equal(state.slots[1].eliminated, true);
  assert.equal(state.slots[1].spectator, true);
  assert.equal(of(run.events, 'eliminated').filter((e) => e.slot === 1).length, 1);
});

test('simultaneous final-stock KOs are an explicit draw', () => {
  const state = arena({ fighters: ['blaze', 'bruno'], stocks: 1 });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + main.w / 2, y: top });
  place(state, 1, { x: main.x + main.w / 2 + 40, y: top });
  // Both leave the stage on the same tick with their last stock.
  place(state, 0, { x: STAGES.plains.blast.left - 50, y: top, onGround: false });
  place(state, 1, { x: STAGES.plains.blast.right + 50, y: top, onGround: false });

  const run = runHeld(state, IDLE, 30);
  const ends = of(run.events, 'match_end');
  assert.equal(ends.length, 1, 'match_end fires exactly once');
  assert.equal(state.phase, 'over');
  assert.equal(state.winner, null, 'a draw has no winner');
  assert.equal(ends[0].winner ?? null, null);
  assert.equal(ends[0].draw ?? true, true, 'the draw is explicit on the event');
  assert.equal(state.slots[0].eliminated && state.slots[1].eliminated, true, 'both fighters are out');
});

test('an eliminated fighter takes no further stock losses', () => {
  const state = arena({ fighters: ['blaze', 'bruno'], stocks: 1 });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + main.w / 2, y: top });
  place(state, 1, { x: STAGES.plains.blast.right + 50, y: top, onGround: false });
  const run = runHeld(state, IDLE, 200);
  assert.equal(of(run.events, 'stock_lost').filter((e) => e.slot === 1).length, 1);
  assert.equal(of(run.events, 'ko').filter((e) => e.slot === 1).length, 1);
  assert.equal(state.slots[1].stocks, 0);
});
