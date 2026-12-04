// FALLBACK BOTS — only used while `src/sim/bots.js` (owned by `bots`) is absent. Behaviour is a
// seeded re-statement of the reference's `ai()` intent (approach, contest pickups, recover),
// driven through the same InputFrame path as a human. Level scales reaction delay and
// aggression; it never changes physics.

import { STAGES } from './data.js';

const REACT = [16, 11, 8, 5, 3, 2];
const AGGRO = [0.35, 0.55, 0.8, 1, 1.2, 1.4];

export function createBot(slot, level = 2, seed = 1) {
  let rng = ((seed >>> 0) || 1) >>> 0;
  const rand = () => {
    rng ^= rng << 13; rng >>>= 0;
    rng ^= rng >>> 17;
    rng ^= rng << 5; rng >>>= 0;
    if (rng === 0) rng = 1;
    return rng / 4294967296;
  };
  const lv = Math.max(0, Math.min(5, level | 0));
  const react = REACT[lv];
  const aggro = AGGRO[lv];
  let timer = 0;
  let plan = { mx: 0, my: 0, jump: false, attack: false, special: false };
  let prev = { jump: false, attack: false, special: false };

  function decide(state, me) {
    const stage = STAGES[state.stageId];
    const main = stage.platforms[0];
    if (!main) return { mx: 0, my: 0, jump: false, attack: false, special: false };
    const mainTop = main.y + main.h;

    let target = null;
    let best = 1e9;
    for (const g of state.slots) {
      if (g.slot === slot || g.eliminated || g.respawnTicks > 0) continue;
      const d = Math.hypot(g.x - me.x, g.y - me.y);
      if (d < best) { best = d; target = g; }
    }
    if (!target) return { mx: 0, my: 0, jump: false, attack: false, special: false };

    // Recovery: off the main platform or below it -> head for its centre and jump when falling.
    if (me.y < mainTop - 15 || me.x < main.x - 30 || me.x > main.x + main.w + 30) {
      const cx = main.x + main.w / 2;
      return { mx: me.x > cx ? -1 : 1, my: 0, jump: me.vy < 0 && rand() < 0.35, attack: false, special: false };
    }

    let tx = target.x;
    let ty = target.y;
    const item = state.items[0];
    const wantsItem = !!item && !me.heldItem && Math.abs(item.y - me.y) < 150;
    if (wantsItem) { tx = item.x; ty = item.y; }

    const dx = tx - me.x;
    let mx = 0;
    if (Math.abs(dx) > (wantsItem ? 5 : 40)) mx = dx > 0 ? 1 : -1;
    let my = 0;
    let jump = false;
    let attack = false;
    let special = false;
    if (ty > me.y + 50 && rand() < 0.06 * aggro) jump = true;
    if (ty < me.y - 40 && me.onGround && rand() < 0.02) my = -1;

    const ex = target.x - me.x;
    const ey = target.y - me.y;
    if (Math.abs(ex) < 60 && Math.abs(ey) < 55 && rand() < 0.12 * aggro) {
      attack = true;
      if (ex * me.facing < 0) mx = ex < 0 ? -1 : 1;
      my = ey > 30 ? 1 : ey < -30 ? -1 : 0;
    }
    if (me.heldItem === 'bomb' && best < 170 && rand() < 0.1) attack = true;
    if (Math.abs(ex) > 110 && Math.abs(ey) < 60 && rand() < 0.02 * aggro) special = true;
    return { mx, my, jump, attack, special };
  }

  return {
    think(state) {
      const me = state.slots[slot];
      if (!me || me.eliminated || me.respawnTicks > 0) {
        prev = { jump: false, attack: false, special: false };
        return { mx: 0, my: 0, jump: false, attack: false, special: false, jumpPressed: false, attackPressed: false, specialPressed: false, specialReleased: false };
      }
      if (--timer <= 0) {
        timer = react;
        plan = decide(state, me);
      }
      const frame = {
        mx: plan.mx, my: plan.my,
        jump: plan.jump, attack: plan.attack, special: plan.special,
        jumpPressed: plan.jump && !prev.jump,
        attackPressed: plan.attack && !prev.attack,
        specialPressed: plan.special && !prev.special,
        specialReleased: !plan.special && prev.special,
      };
      prev = { jump: plan.jump, attack: plan.attack, special: plan.special };
      return frame;
    },
  };
}
