// Acceptance step 5 — items: pickups resolve once per eligible target, simultaneous claims,
// heal/bat/hammer/blaster/bomb behaviour, and the spawn cadence and field cap.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  match,
  startFight,
  place,
  restItem,
  mainPlatform,
  runHeld,
  press,
  give,
  STAGES,
  TUNING,
  ITEMS,
  of,
  first,
} from './support/harness.mjs';
import { IDLE } from './support/inputs.mjs';

const ATTACK = { ...IDLE, attack: true };

function arena({ stageId = 'plains', fighters = ['blaze', 'bruno', 'zip', 'mystic'] } = {}) {
  const state = match({ stageId, fighters });
  startFight(state);
  return state;
}

test('a pickup resolves exactly once for the fighter that claims it', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  const item = restItem(state, 'bat', main.x + 100);
  place(state, 0, { x: main.x + 100, y: top });
  place(state, 1, { x: main.x + 400, y: top });

  const run = runHeld(state, IDLE, 30);
  const pickups = of(run.events, 'pickup');
  assert.equal(pickups.length, 1, 'one pickup event');
  assert.equal(pickups[0].slot, 0);
  assert.equal(state.items.find((i) => i.id === item.id), undefined, 'the item leaves the field');
  assert.equal(state.slots[0].heldItem, 'bat');
  assert.equal(state.slots[0].itemAmmo, ITEMS.bat.uses);
  assert.equal(state.slots[1].heldItem, null);
});

test('simultaneous pickup claims: two fighters on the same item, one pickup', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  restItem(state, 'hammer', main.x + 100);
  // Both fighters stand inside the pickup volume on the same tick.
  place(state, 0, { x: main.x + 100, y: top });
  place(state, 1, { x: main.x + 100, y: top });

  const run = runHeld(state, IDLE, 20);
  const pickups = of(run.events, 'pickup');
  assert.equal(pickups.length, 1, 'exactly one claim wins');
  const holders = state.slots.filter((s) => s.heldItem === 'hammer');
  assert.equal(holders.length, 1, 'exactly one fighter holds the item');
  assert.equal(state.items.length, 0, 'the item is gone from the field');
});

test('a fighter already holding an item cannot claim a second one (heal excepted)', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  restItem(state, 'bat', main.x + 100);
  restItem(state, 'hammer', main.x + 120);
  place(state, 0, { x: main.x + 110, y: top });
  place(state, 1, { x: main.x + 400, y: top });

  const run = runHeld(state, IDLE, 10);
  assert.equal(of(run.events, 'pickup').length, 1, 'only the first item is claimed');
  assert.equal(state.items.length, 1, 'the second item stays on the field');
});

test('the heal restores up to 30 points, is capped at full health, and works while holding an item', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 100, y: top });
  place(state, 1, { x: main.x + 400, y: top });
  state.slots[0].health = 40;
  give(state, 0, 'bat', 3);

  restItem(state, 'heal', main.x + 100);
  const run = runHeld(state, IDLE, 5);
  assert.equal(of(run.events, 'pickup').length, 1, 'a heal is pickable while holding another item');
  assert.equal(state.slots[0].health, 70, '40% + 30 points');
  assert.equal(state.slots[0].heldItem, 'bat', 'the held item is untouched');

  // Capped at full health.
  state.slots[0].health = 90;
  restItem(state, 'heal', main.x + 100);
  runHeld(state, IDLE, 5);
  assert.equal(state.slots[0].health, 100, 'the heal never exceeds full health');
});

test('the bat has six swings and then breaks', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 500, y: top });
  give(state, 0, 'bat');

  let uses = 0;
  for (let i = 0; i < 12; i++) {
    const run = press(state, ATTACK, 1, 60);
    uses += of(run.events, 'item_use').length;
  }
  assert.equal(uses, ITEMS.bat.uses, `the bat is used exactly ${ITEMS.bat.uses} times`);
  assert.equal(state.slots[0].heldItem, null, 'the bat is gone after the last swing');
});

test('the hammer has three slower, heavier swings', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 500, y: top });
  give(state, 0, 'hammer');

  let uses = 0;
  for (let i = 0; i < 8; i++) {
    const run = press(state, ATTACK, 1, 90);
    uses += of(run.events, 'item_use').length;
  }
  assert.equal(uses, ITEMS.hammer.uses, `the hammer is used exactly ${ITEMS.hammer.uses} times`);
  assert.equal(state.slots[0].heldItem, null);
  assert.equal(ITEMS.hammer.heavy, true);
  assert.ok(ITEMS.hammer.damageMult > ITEMS.bat.damageMult, 'the hammer hits harder than the bat');
});

test('a hammer swing on a target is flagged heavy and out-damages a bat swing', () => {
  const swing = (kind) => {
    const state = arena({ fighters: ['blaze', 'bruno'] });
    const main = mainPlatform(state.stageId);
    const top = main.y + main.h;
    place(state, 0, { x: main.x + 60, y: top, facing: 1 });
    place(state, 1, { x: main.x + 90, y: top });
    state.slots[1].health = 100;
    give(state, 0, kind, 1);
    const run = press(state, ATTACK, 1, 90);
    const hit = first(run.events, 'hit');
    assert.ok(hit, `${kind} must connect`);
    return hit;
  };
  const bat = swing('bat');
  const hammer = swing('hammer');
  assert.equal(hammer.heavy, true, 'the hammer hit is flagged heavy');
  assert.ok(hammer.damage > bat.damage, `hammer ${hammer.damage} must exceed bat ${bat.damage}`);
  assert.ok(hammer.kb > bat.kb, 'and launch harder');
});

test('the bomb is thrown once and detonates after its fuse', () => {
  const state = arena({ fighters: ['blaze', 'bruno'] });
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  place(state, 0, { x: main.x + 60, y: top, facing: 1 });
  place(state, 1, { x: main.x + 90, y: top });
  state.slots[1].health = 100;
  give(state, 0, 'bomb', 1);

  // Throw, then walk the fuse down and stand the target on the bomb just before it blows.
  const thrown = press(state, ATTACK, 1, 0);
  assert.equal(of(thrown.events, 'item_use').length, 1, 'the bomb is thrown');
  assert.equal(state.slots[0].heldItem, null, 'the bomb is gone from the hand');
  const bomb = state.items.find((it) => it.kind === 'bomb' && it.state === 'fuse');
  assert.ok(bomb, 'the thrown bomb is in play with a fuse');

  let steps = 1;
  while (bomb.fuseTicks > 12 && steps < 400) {
    runHeld(state, IDLE, 1);
    steps++;
  }
  assert.ok(bomb.fuseTicks > 0, 'the fuse is still burning');
  // Stand the target on the ground right beside the bomb, so its hurtbox centre is within the
  // 95 px blast radius.
  assert.ok(Math.abs(bomb.y - (top + ITEMS.bomb.size)) < 20, `the bomb has come to rest (y ${bomb.y} vs ${top + ITEMS.bomb.size})`);
  place(state, 1, { x: bomb.x, y: top, onGround: true });
  state.slots[1].health = 100;

  const rest = runHeld(state, IDLE, 30);
  const boom = first(rest.events, 'explosion');
  assert.ok(boom, 'the bomb explodes');
  const fuse = steps + boom.step;
  assert.ok(Math.abs(fuse - ITEMS.bomb.fuseTicks) <= 3, `fuse ${fuse} steps vs ${ITEMS.bomb.fuseTicks}`);
  const hits = of(rest.events, 'hit').filter((h) => h.target === 1);
  assert.equal(hits.length, 1, 'the blast damages the target exactly once');
});

test('items spawn on the reference cadence and the field cap holds', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  state.slots.forEach((s, i) => place(state, i, { x: main.x + main.w - 20, y: top }));

  const run = runHeld(state, IDLE, 1500);
  const spawns = of(run.events, 'spawn_item');
  assert.ok(spawns.length >= 3, `items must appear (got ${spawns.length})`);
  assert.ok(Math.abs(spawns[0].step - TUNING.itemFirstSpawnTicks) <= 2,
    `first spawn at step ${spawns[0].step} vs ${TUNING.itemFirstSpawnTicks}`);

  const gaps = spawns.slice(1).map((e, i) => e.step - spawns[i].step);
  const [min, max] = [TUNING.itemSpawnIntervalCompactMin, TUNING.itemSpawnIntervalCompactMax];
  for (const g of gaps) {
    assert.ok(g >= min - 1 && g <= max + 1, `spawn gap ${g} outside the compact range ${min}-${max}`);
  }
  assert.ok(state.items.length <= TUNING.itemMaxCompact, `at most ${TUNING.itemMaxCompact} items on a compact stage (got ${state.items.length})`);
  assert.ok(spawns.every((e) => ITEMS[e.kind]), 'every spawned item kind is one of the five');
});

test('spawned items fall and come to rest on a platform', () => {
  const state = arena();
  const main = mainPlatform(state.stageId);
  const top = main.y + main.h;
  // Keep every fighter at the far end so nothing picks the items up.
  state.slots.forEach((s) => place(state, s.slot, { x: main.x + main.w - 20, y: top }));

  let rested = false;
  for (let t = 0; t < 900 && !rested; t++) {
    runHeld(state, IDLE, 1);
    for (const it of state.items) {
      if (it.state === 'resting' || (it.vy === 0 && it.y > STAGES.plains.blast.bottom)) rested = true;
    }
  }
  assert.ok(rested, 'an item comes to rest');
});
