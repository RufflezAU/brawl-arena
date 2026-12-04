// Pose maths shared by the four rigs.
//
// A pose is a flat set of channels. Angles are radians, lengths are pixels in the
// fighter's own authored space. Sign conventions (fighter faces +x, camera at +z):
//   lean/twist   torso leans forward / turns toward the camera
//   head         chin up
//   aF,aB        shoulder swing from hanging straight down; + is forward,
//                PI/2 = straight ahead, PI = straight up, -PI/2 = straight back
//   eF,eB        elbow bend, + folds the forearm forward and up
//   lF,lB        thigh swing from hanging straight down; + is forward
//   kF,kB        knee bend, + folds the shin backward
//   fF,fB        extra ankle rotation on top of auto-levelled feet
//   x,y          hip offset; with `plant` the hips ride on whichever foot is lower
//   sq           vertical squash/stretch about the feet (x compensates)
//   spin         whole-body tumble about the body centre
//   plant        1 = feet on the ground, 0 = free (airborne)
import { moveTiming } from './timing.js';

export const CHANNELS = [
  'x', 'y', 'lean', 'twist', 'head', 'headTwist',
  'aF', 'eF', 'aB', 'eB', 'lF', 'kF', 'lB', 'kB', 'fF', 'fB',
  'sq', 'spin', 'plant', 'item',
];

const ZERO = { x: 0, y: 0, lean: 0, twist: 0, head: 0, headTwist: 0, aF: 0, eF: 0, aB: 0, eB: 0, lF: 0, kF: 0, lB: 0, kB: 0, fF: 0, fB: 0, sq: 1, spin: 0, plant: 1, item: 0 };

// Held props continue the arm during a swing and rest angled forward otherwise.
const SWING_POSES = new Set(['attack_forward', 'attack_up', 'attack_down', 'special_release', 'item_throw', 'item_fire']);
const ITEM_SWING = 0.12;
const ITEM_REST = 1.75;

/** Full pose from a partial override of a base pose. */
export function P(base, over) {
  return { ...ZERO, ...base, ...over };
}

export function mixPose(a, b, k) {
  const out = {};
  for (let i = 0; i < CHANNELS.length; i++) {
    const c = CHANNELS[i];
    out[c] = a[c] + (b[c] - a[c]) * k;
  }
  return out;
}

/** Additive tweak, used to keep a held key alive instead of frozen. */
export function push(pose, delta) {
  const out = { ...pose };
  for (const k in delta) out[k] += delta[k];
  return out;
}

export const ease = {
  lin: (u) => u,
  out: (u) => 1 - (1 - u) * (1 - u) * (1 - u),
  in: (u) => u * u,
  inOut: (u) => (u < 0.5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u)),
  // overshoot then settle: used when control returns to the player
  back: (u) => {
    const s = 1.6;
    const v = u - 1;
    return v * v * ((s + 1) * v + s) + 1;
  },
};

/**
 * Key poses for one attack, placed on the simulation's own phase boundaries.
 *   0 .. startup*0.45    reach the windup silhouette (ease out: it reads early)
 *   .. startup - swing   hold the windup, coiling a little further
 *   .. startup           swing into contact (ease in), reaching the contact pose
 *                        exactly on the first tick the hitbox is live
 *   .. startup+active    hold the defining contact pose
 *   .. +recovery*0.55    overextend / settle — the punishable window
 *   .. total             back to guard: control returns
 */
export function attackKeys(atk, tm, rest) {
  const s = tm.startup;
  const a = tm.active;
  const r = tm.recovery;
  const total = tm.total;
  // The swing happens before the window opens, never inside it: a hit must never
  // land while the limb is still coiled.
  const swing = Math.max(0.5, Math.min(2, s * 0.5));
  const coilAt = Math.max(0, s - swing);
  const windAt = Math.min(Math.max(0.8, s * 0.45), coilAt);
  return [
    { at: 0, pose: atk.entry || atk.windup },
    { at: windAt, pose: atk.windup, ease: ease.out },
    { at: coilAt, pose: push(atk.windup, atk.coil || { lean: -0.05, x: -1 }), ease: ease.lin },
    { at: s, pose: atk.contact, ease: ease.in },
    { at: s + a, pose: push(atk.contact, atk.follow || { x: 1, lean: 0.04 }), ease: ease.out },
    { at: s + a + Math.max(1, r * 0.55), pose: atk.recover, ease: ease.out },
    { at: total, pose: rest, ease: ease.inOut },
  ];
}

export function sampleKeys(keys, tick) {
  if (tick <= keys[0].at) return keys[0].pose;
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i];
    if (tick <= b.at) {
      const a = keys[i - 1];
      const u = (tick - a.at) / Math.max(1e-6, b.at - a.at);
      return mixPose(a.pose, b.pose, (b.ease || ease.lin)(u));
    }
  }
  return keys[keys.length - 1].pose;
}

/**
 * The special throw. The sim fires on the release tick and then holds the action
 * for `moves.special.recovery` ticks, so the keys are scaled to the action's own
 * length: throwing pose at tick 0, follow-through, settle, and back to guard
 * exactly when the action ends.
 */
export function releaseKeys(def, total) {
  const atk = def.attacks.special;
  return [
    { at: 0, pose: atk.contact },
    { at: Math.max(1, total * 0.3), pose: push(atk.contact, atk.follow || { x: 1, lean: 0.05 }), ease: ease.out },
    { at: Math.max(2, total * 0.65), pose: atk.recover, ease: ease.out },
    { at: total, pose: def.poses.idle, ease: ease.inOut },
  ];
}

/**
 * Sample the pose for a fighter.
 * `def` is the fighter definition, `rig` supplies live state (run phase, clock,
 * charge, velocity) so locomotion is procedural rather than keyframed.
 */
export function samplePose(def, rig, pose, t, extras) {
  const c = sampleRaw(def, rig, pose, t, extras);
  return { ...c, item: SWING_POSES.has(pose) ? ITEM_SWING : ITEM_REST };
}

function sampleRaw(def, rig, pose, t, extras) {
  const x = extras || {};
  const ps = def.poses;
  const time = rig.time;
  switch (pose) {
    case 'idle': {
      // breathing: chest rises, arms counter-swing a touch, weight shifts
      const b = Math.sin(time * 2.4 + def.phase);
      const s = Math.sin(time * 1.1 + def.phase * 2);
      return {
        ...ps.idle,
        y: ps.idle.y + b * def.breath,
        sq: ps.idle.sq + b * 0.012,
        aF: ps.idle.aF + b * 0.05,
        aB: ps.idle.aB - b * 0.05,
        eF: ps.idle.eF + s * 0.06,
        lean: ps.idle.lean + s * 0.02,
        head: ps.idle.head + b * 0.03,
      };
    }
    case 'run':
      return def.run(rig.runPhase, rig, time);
    case 'jump': {
      // launch stretch that relaxes as the rise slows
      const k = Math.max(0, Math.min(1, (x.vy || 0) / (def.jumpRef || 10)));
      return mixPose(ps.jump, ps.jumpRise, k);
    }
    case 'fall':
      return ps.fall;
    case 'fastfall':
      return ps.fastfall;
    case 'land':
      return mixPose(ps.land, ps.idle, ease.out(Math.max(0, Math.min(1, t))));
    case 'attack_forward':
    case 'attack_up':
    case 'attack_down': {
      const dir = pose.slice(7);
      const atk = def.attacks[dir];
      // bat and hammer swings reuse the fighter's own directional timing (simcore #27)
      const tm = moveTiming(def.id, dir, x.total);
      const tick = x.tick != null ? x.tick : t * tm.total;
      return sampleKeys(attackKeys(atk, tm, ps.idle), tick);
    }
    case 'special_charge': {
      // the windup grows with the charge; a full charge trembles
      const c = Math.max(0, Math.min(1, x.charge01 != null ? x.charge01 : t));
      const base = mixPose(ps.charge, ps.chargeFull, ease.out(c));
      const shake = c >= 1 ? Math.sin(time * 46) * 0.035 : Math.sin(time * 20) * 0.012 * c;
      return { ...base, aF: base.aF + shake, lean: base.lean - shake * 0.6, x: base.x + shake * 20 };
    }
    case 'special_release': {
      // Driven by the action like every other move; a caller with no actionTotal
      // (a menu preview) gets a readable default length.
      const total = x.total > 0 ? x.total : 16;
      const tick = x.tick != null ? x.tick : t * total;
      return sampleKeys(releaseKeys(def, total), tick);
    }
    case 'item_fire': {
      // held fire: recoil kicks on every shot and settles within the fire interval
      const total = Math.max(3, x.total || 8);
      const tm = { startup: 1, active: 1, recovery: total - 2, total };
      const tick = x.tick != null ? x.tick : t * total;
      return sampleKeys(attackKeys(def.attacks.fire, tm, ps.aim || ps.idle), tick);
    }
    case 'item_throw': {
      // the sim owns the length; split it so the pose is back to guard when it ends
      const total = Math.max(4, x.total || 14);
      const startup = Math.max(1, Math.round(total * 0.3));
      const active = Math.min(2, Math.max(1, total - startup - 1));
      const tm = { startup, active, recovery: Math.max(1, total - startup - active), total };
      const tick = x.tick != null ? x.tick : t * total;
      return sampleKeys(attackKeys(def.attacks.throw, tm, ps.idle), tick);
    }
    case 'hitstun':
      return ps.hitstun;
    case 'launch': {
      // tumble rate follows the launch speed so a hard hit reads as a hard spin
      const sp = Math.hypot(x.vx || 0, x.vy || 0);
      const spin = rig.spin + (x.spinDir || 1) * Math.min(1, sp / 14) * 0.5;
      return { ...ps.launch, spin };
    }
    case 'respawn':
      return {
        ...ps.respawn,
        y: ps.respawn.y + Math.sin(time * 3.2) * 2.5,
        aF: ps.respawn.aF + Math.sin(time * 3.2 + 1) * 0.12,
        aB: ps.respawn.aB - Math.sin(time * 3.2 + 1) * 0.12,
      };
    case 'victory':
      return { ...ps.victory, y: ps.victory.y + Math.abs(Math.sin(time * 5)) * 4, aF: ps.victory.aF + Math.sin(time * 5) * 0.2 };
    case 'defeat':
      return ps.defeat;
    default:
      return ps.idle;
  }
}
