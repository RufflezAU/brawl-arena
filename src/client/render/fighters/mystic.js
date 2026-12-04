// Mystic — tall pointed hat, visible casting hand, ranged.
// Identity at any zoom: a wide hat brim with a tall bent cone above a bell-shaped
// robe, and a glowing orb held in the front hand at all times.
import { ball, cone, cyl, torus } from './geo.js';
import { buildBody, defaultBlend, runCycle } from './body.js';
import { P } from './poses.js';
import { ITEM_PARTS } from './props.js';

const HAT = 0x3b2a7a;
const HAT_DARK = 0x2a1c5c;
const GOLD = 0xffd43b;
const ORB = 0x9be7ff;

const def = {
  id: 'mystic',
  name: 'Mystic',
  phase: 4.6,
  breath: 0.8,
  jumpRef: 11,
  runRate: (Math.PI * 2) / 140,
  dims: {
    thigh: 5, shin: 5, footH: 3, torsoH: 11, centreY: 20,
    armLen: 7, foreLen: 7, shoulderX: 0, shoulderY: 8.5, shoulderZ: 6,
    hipX: 0, legZ: 3.5,
  },
  items: ITEM_PARTS,

  build(rig) {
    buildBody(rig, {
      torso: { rx: 7.5, ry: 7.5, rz: 7, y: 5.5, color: 0xffffff, tint: 1, band: 0.05 },
      chest: { rx: 3.6, ry: 5, rz: 4.5, x: 4, y: 5.5, z: 1.2, color: GOLD, tint: 0, band: 0.2 },
      head: { rx: 8.5, ry: 8.5, rz: 8.5, y: 6.5, color: 0xffffff, tint: 1, band: 0.02 },
      arm: { r: 2.9, color: 0xffffff, tint: 1, band: 0.05 },
      hand: { r: 4.2, color: 0xfff1c9, tint: 0, band: 0.0 },
      leg: { r: 3, color: 0xffffff, tint: 1, band: 0.05 },
      foot: { rx: 5, ry: 2.8, rz: 3.6, x: 1.8, y: -0.5, color: HAT_DARK, tint: 0, band: 0.0 },
      eyeY: 0.3,
      eyeSize: 1.0,
    });
    // Hat: brim + lower cone on the head, upper cone on a joint so the tip can sway.
    rig.part('head', 'hat', () => [
      cyl(14.5, 14.5, 2.2, { pos: [0, 13.4, 0], color: HAT_DARK, band: 0.0 }),
      cyl(5.5, 9.5, 14, { pos: [0, 21.4, 0], color: HAT, band: 0.05 }),
      torus(9.4, 1.4, { pos: [0, 15.2, 0], rot: [Math.PI / 2, 0, 0], color: GOLD, band: 0.1 }),
    ]);
    rig.joint('hatTip', rig.j.head, 0, 28.4, 0);
    rig.part('hatTip', 'hatTip', () => [
      cone(5.5, 17, { pos: [0, 8.5, 0], color: HAT, band: 0.05 }),
      ball(2, 2, 2, { pos: [0, 17.5, 0], color: 0xfff3a0, emit: 1 }),
    ]);
    // Robe: a bell over the legs, so the lower silhouette is a cone not two sticks.
    rig.joint('robe', rig.j.hips, 0, 0, 0);
    rig.part('robe', 'robe', () => [
      cyl(7.6, 12.6, 12, { pos: [0, -6, 0], color: 0xffffff, tint: 1, band: 0.05 }),
      torus(12.4, 1.5, { pos: [0, -12, 0], rot: [Math.PI / 2, 0, 0], color: HAT_DARK, band: 0.0 }),
    ]);
    // Casting orb in the front hand: always visible, grows with the charge.
    rig.joint('orb', rig.j.handF, 0, -4.5, 0);
    rig.part('orb', 'orb', () => [
      ball(3.4, 3.4, 3.4, { pos: [0, 0, 0], color: ORB, emit: 1 }),
      ball(1.8, 1.8, 1.8, { pos: [0.6, 0.6, 1.4], color: 0xffffff, emit: 1 }),
    ]);
  },

  poses: {
    idle: P({}, {
      lean: 0.05, twist: 0.4, head: 0.0,
      aF: 0.95, eF: 1.3, aB: -0.3, eB: 0.6,
      lF: 0.2, kF: 0.2, lB: -0.2, kB: 0.2,
    }),
    jump: P({}, { plant: 0, lean: 0.05, head: 0.25, aF: 1.8, eF: 0.6, aB: -0.7, eB: 0.5, lF: 0.5, kF: 1.0, lB: -0.1, kB: 0.8, sq: 1.05 }),
    jumpRise: P({}, { plant: 0, lean: 0.0, head: 0.35, aF: 2.4, eF: 0.3, aB: -0.9, eB: 0.4, lF: 0.2, kF: 0.4, lB: -0.3, kB: 0.6, sq: 1.12 }),
    fall: P({}, { plant: 0, lean: 0.0, head: -0.05, aF: 1.5, eF: 0.5, aB: -1.2, eB: 0.4, lF: 0.3, kF: 0.5, lB: -0.2, kB: 0.4, sq: 1.03 }),
    fastfall: P({}, { plant: 0, lean: 0.25, head: -0.25, aF: 2.2, eF: 0.8, aB: 2.0, eB: 0.8, lF: 0.7, kF: 1.4, lB: 0.3, kB: 1.3, sq: 1.1 }),
    land: P({}, { lean: 0.25, head: 0.05, aF: 0.8, eF: 1.0, aB: -0.5, eB: 0.7, lF: 0.6, kF: 1.1, lB: -0.3, kB: 0.9, sq: 0.88 }),
    charge: P({}, { x: -1, lean: -0.1, twist: 0.45, head: 0.15, aF: 1.9, eF: 0.9, aB: -0.6, eB: 0.8, lF: 0.3, kF: 0.3, lB: -0.3, kB: 0.3 }),
    chargeFull: P({}, { x: -2, lean: -0.2, twist: 0.5, head: 0.25, aF: 2.4, eF: 0.7, aB: -0.9, eB: 1.0, lF: 0.4, kF: 0.4, lB: -0.4, kB: 0.4, sq: 1.04 }),
    hitstun: P({}, { x: -3, lean: -0.35, head: 0.45, aF: -0.7, eF: 0.5, aB: 1.1, eB: 0.6, lF: 0.5, kF: 0.3, lB: -0.5, kB: 0.7 }),
    launch: P({}, { plant: 0, lean: -0.3, head: 0.45, aF: 2.1, eF: 0.3, aB: -1.5, eB: 0.3, lF: 0.8, kF: 0.5, lB: -0.5, kB: 0.7, sq: 1.05 }),
    respawn: P({}, { plant: 0, y: 2, lean: 0.0, head: -0.1, aF: 1.2, eF: 0.6, aB: -0.5, eB: 0.5, lF: 0.2, kF: 0.4, lB: -0.1, kB: 0.4 }),
    victory: P({}, { plant: 0, y: 3, lean: -0.1, head: 0.4, aF: 2.9, eF: 0.2, aB: -0.8, eB: 1.2, lF: 0.3, kF: 0.7, lB: -0.2, kB: 0.7 }),
    defeat: P({}, { lean: 0.5, head: -0.5, aF: 0.3, eF: 0.3, aB: 0.1, eB: 0.3, lF: 0.5, kF: 1.0, lB: -0.3, kB: 1.0, sq: 0.92 }),
    aim: P({}, { lean: 0.05, head: 0.05, aF: 1.45, eF: 0.1, aB: 0.4, eB: 1.2, lF: 0.2, kF: 0.2, lB: -0.2, kB: 0.2 }),
  },

  attacks: {
    // Palm thrust: the casting hand draws back to the chest, then snaps out flat.
    forward: {
      windup: P({}, { x: -3, lean: -0.2, twist: -0.45, head: 0.2, aF: -0.6, eF: 2.9, aB: 0.9, eB: 0.5, lF: 0.4, kF: 0.4, lB: -0.5, kB: 0.4 }),
      contact: P({}, { x: 8, lean: 0.45, twist: -0.15, head: 0.0, aF: 1.5, eF: 0.02, aB: -1.0, eB: 0.4, lF: 0.85, kF: 0.85, lB: -0.75, kB: 0.15 }),
      recover: P({}, { x: 4, lean: 0.25, twist: 0.2, aF: 1.1, eF: 0.9, aB: -0.5, eB: 0.7, lF: 0.6, kF: 0.6, lB: -0.5, kB: 0.3 }),
    },
    // Hand to the sky: the hat tips back and the arm is a vertical line.
    up: {
      windup: P({}, { lean: 0.35, twist: 0.0, head: -0.2, aF: 0.3, eF: 1.8, aB: -0.5, eB: 0.9, lF: 0.6, kF: 1.1, lB: -0.2, kB: 1.0, sq: 0.9 }),
      contact: P({}, { x: 1, y: 3, lean: -0.25, twist: -0.1, head: 0.55, aF: 3.15, eF: 0.03, aB: -0.8, eB: 0.5, lF: 0.1, kF: 0.05, lB: -0.2, kB: 0.1, sq: 1.08 }),
      recover: P({}, { y: 1, lean: 0.0, head: 0.2, aF: 2.2, eF: 0.8, aB: -0.4, eB: 0.7, lF: 0.3, kF: 0.4, lB: -0.3, kB: 0.4 }),
    },
    // Sweep down: the hand starts high behind the hat and cuts down in front.
    down: {
      windup: P({}, { x: -2, lean: -0.3, twist: 0.1, head: 0.3, aF: 2.7, eF: 0.5, aB: -1.0, eB: 0.5, lF: 0.4, kF: 0.3, lB: -0.4, kB: 0.3, sq: 1.05 }),
      contact: P({}, { x: 6, lean: 0.65, twist: -0.1, head: -0.2, aF: 0.45, eF: 0.03, aB: -1.1, eB: 0.5, lF: 0.85, kF: 1.05, lB: -0.6, kB: 0.6, sq: 0.9 }),
      recover: P({}, { x: 3, lean: 0.35, aF: 0.5, eF: 0.7, aB: -0.6, eB: 0.7, lF: 0.5, kF: 0.7, lB: -0.4, kB: 0.5 }),
    },
    special: {
      contact: P({}, { x: 8, lean: 0.5, twist: -0.15, head: 0.0, aF: 1.5, eF: 0.02, aB: -1.0, eB: 0.4, lF: 0.85, kF: 0.85, lB: -0.75, kB: 0.15 }),
      recover: P({}, { x: 4, lean: 0.25, twist: 0.2, aF: 1.1, eF: 0.9, aB: -0.5, eB: 0.7, lF: 0.6, kF: 0.6, lB: -0.5, kB: 0.3 }),
    },
    fire: {
      windup: P({}, { lean: 0.05, head: 0.05, aF: 1.45, eF: 0.1, aB: 0.4, eB: 1.2, lF: 0.2, kF: 0.2, lB: -0.2, kB: 0.2 }),
      contact: P({}, { x: 2, lean: -0.05, head: 0.1, aF: 1.62, eF: 0.3, aB: 0.4, eB: 1.2, lF: 0.2, kF: 0.2, lB: -0.2, kB: 0.2 }),
      recover: P({}, { lean: 0.05, head: 0.05, aF: 1.45, eF: 0.1, aB: 0.4, eB: 1.2, lF: 0.2, kF: 0.2, lB: -0.2, kB: 0.2 }),
    },
    throw: {
      windup: P({}, { x: -3, lean: -0.25, head: 0.2, aF: 2.8, eF: 0.9, aB: 0.8, eB: 0.5, lF: 0.4, kF: 0.4, lB: -0.5, kB: 0.4 }),
      contact: P({}, { x: 6, lean: 0.55, twist: -0.15, aF: 1.3, eF: 0.1, aB: -1.0, eB: 0.4, lF: 0.8, kF: 0.8, lB: -0.7, kB: 0.15 }),
      recover: P({}, { x: 3, lean: 0.35, aF: 0.8, eF: 0.7, aB: -0.6, eB: 0.7, lF: 0.6, kF: 0.6, lB: -0.5, kB: 0.3 }),
    },
  },

  run(phase) {
    // a glide: the robe hides most of the leg cycle, so the read is the lean
    return runCycle(phase, {
      lean: 0.18, twist: 0.25, head: 0.05, armBase: 0.85, armSwing: 0.12, elbow: 1.2,
      stride: 0.6, legBase: 0.0, kneeBase: 0.2, knee: 0.5, sqLow: 0.98, sqHigh: 1.02,
    });
  },

  blendFor: defaultBlend,

  dynamics(rig, dt, time) {
    const tip = rig.j.hatTip;
    const robe = rig.j.robe;
    const orb = rig.j.orb;
    const sp = Math.max(-1, Math.min(1, (rig.vel.x * rig.facing) / 400));
    if (tip) tip.rotation.z = 0.1 * Math.sin(time * 2.2) + sp * 0.35 + (rig.vel.y / 900);
    if (robe) robe.rotation.z = -0.05 * Math.sin(rig.runPhase) - sp * 0.12;
    if (orb) {
      const c = Math.max(0, Math.min(1, rig.extras.charge01 || 0));
      const s = 1 + c * 0.85 + 0.08 * Math.sin(time * 9) + (c >= 1 ? 0.12 * Math.sin(time * 26) : 0);
      orb.scale.setScalar(s);
    }
  },

  signature: [
    { pose: 'idle', t: 0, hold: 0.5 },
    { pose: 'special_charge', t: 1, hold: 0.6 },
    { pose: 'special_release', t: 0.05, hold: 0.4 },
    { pose: 'attack_forward', t: 0.45, hold: 0.35 },
    { pose: 'idle', t: 0, hold: 0.4 },
  ],
};

export default def;
