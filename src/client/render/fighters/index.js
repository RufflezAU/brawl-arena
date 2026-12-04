// Fighter rigs: `buildFighter(fighterId, ctx)` and `poseFor(fighterState)`.
//
// The rigs are original procedural models — no downloaded assets. Geometry is built
// once per fighter and shared by every instance; each instance owns one material
// (all instances compile to the same program) so `setTint` is per player.
import { Rig } from './rig.js';
import { poseFor } from './poseFor.js';
import { registerFighterData, artSize, moveTiming } from './timing.js';
import { disposeShared } from './geo.js';
import { FIGHTERS } from '../../../sim/data/fighters.js';
import blaze from './blaze.js';
import bruno from './bruno.js';
import zip from './zip.js';
import mystic from './mystic.js';

const DEFS = { blaze, bruno, zip, mystic };

// The frame data is authoritative: rig scale comes from `art`, pose keys from
// startup/active/recovery. `registerFighterData` stays exported for a host that
// wants to swap in different data (tests, tools).
registerFighterData(FIGHTERS);

export const FIGHTER_IDS = Object.keys(DEFS);

/** Every pose name `setPose` understands. */
export const POSES = [
  'idle', 'run', 'jump', 'fall', 'fastfall', 'land',
  'attack_forward', 'attack_up', 'attack_down',
  'special_charge', 'special_release', 'item_fire', 'item_throw',
  'hitstun', 'launch', 'respawn', 'victory', 'defeat', 'out',
];

/**
 * @param {string} fighterId one of FIGHTER_IDS
 * @param {object} [ctx] the shared view context; the rigs add nothing to ctx.scene
 *   and never read ctx.camera, so a preview may pass its own scene or none at all
 * @returns {{group:object, setTint:Function, setPose:Function, update:Function,
 *            dispose:Function, fighterId:string, rig:object}}
 */
export function buildFighter(fighterId, ctx) {
  const def = DEFS[fighterId];
  if (!def) throw new Error('unknown fighter: ' + fighterId);
  const rig = new Rig(def);
  return {
    fighterId: def.id,
    group: rig.root,
    rig,
    setTint(hex) {
      rig.setTint(hex);
    },
    setPose(pose, t, opts) {
      rig.setPose(pose, t, opts);
    },
    update(dt) {
      rig.update(dt);
    },
    dispose() {
      rig.dispose();
    },
  };
}

/**
 * Signature motion for the fighter-select preview: a short loop that shows the
 * fighter's identity in motion. `steps` are `{pose, t, hold}` in seconds.
 */
export function signatureMotion(fighterId) {
  const def = DEFS[fighterId];
  if (!def) return { duration: 0, steps: [] };
  let at = 0;
  const steps = def.signature.map((s) => {
    const step = { pose: s.pose, t: s.t, hold: s.hold, at };
    at += s.hold;
    return step;
  });
  return { duration: at, steps };
}

/** Advance a preview rig through its signature loop. */
export function applySignature(rig, fighterId, time) {
  const { duration, steps } = signatureMotion(fighterId);
  if (!duration) return;
  const u = ((time % duration) + duration) % duration;
  let step = steps[0];
  for (const s of steps) if (u >= s.at) step = s;
  rig.setPose(step.pose, step.t, { facing: 1, onGround: true, vx: 0, vy: 0 });
}

export { poseFor, registerFighterData, artSize, moveTiming, disposeShared };
