// Bruno — wide body, short horns, planted footsteps, heavyweight.
// Identity at any zoom: a barrel torso wider than the head, two short pale horns,
// oversized fists, and a stance that never leaves the ground.
import { ball, cone, cyl } from './geo.js';
import { buildBody, defaultBlend, runCycle } from './body.js';
import { P } from './poses.js';
import { ITEM_PARTS } from './props.js';

const HIDE = 0x3a2c3a;
const HORN = 0xf4ead6;

const def = {
  id: 'bruno',
  name: 'Bruno',
  phase: 2.1,
  breath: 0.5,
  jumpRef: 10,
  runRate: (Math.PI * 2) / 118,
  dims: {
    thigh: 6, shin: 6, footH: 4, torsoH: 18, centreY: 24,
    armLen: 10, foreLen: 10, shoulderX: 0, shoulderY: 14, shoulderZ: 13,
    hipX: 0, legZ: 8,
  },
  items: ITEM_PARTS,

  build(rig) {
    buildBody(rig, {
      torso: { rx: 19, ry: 13, rz: 15, y: 9, color: 0xffffff, tint: 1, band: 0.02 },
      chest: { rx: 12, ry: 9, rz: 9, x: 8, y: 8, z: 2, color: 0xffe6c2, tint: 0, band: 0.2 },
      waist: { rx: 17, ry: 4, rz: 14, y: 1.5, color: HIDE, tint: 0, band: -0.1 },
      head: { rx: 10.5, ry: 9.5, rz: 10, y: 5, color: 0xffffff, tint: 1, band: 0.0 },
      arm: { r: 5.6, color: 0xffffff, tint: 1, band: 0.05, foreScale: 1.05 },
      hand: { r: 7.2, color: 0x6a4f80, tint: 0, band: -0.05 },
      leg: { r: 5.2, color: 0xffffff, tint: 1, band: 0.05, shinScale: 1.05 },
      foot: { rx: 8, ry: 4, rz: 6, x: 3, y: -0.8, color: HIDE, tint: 0, band: -0.05 },
      eyeY: 0.5,
      eyeSize: 1.0,
      eyeSpread: 0.36,
    });
    // Short horns, staggered in x so both read in profile.
    rig.part('head', 'horns', () => [
      cone(3.1, 10, { pos: [4.5, 15.5, 5.5], rot: [0.25, 0, -0.2], color: HORN, band: 0.1 }),
      cone(3.1, 10, { pos: [-4.5, 15.5, -5.5], rot: [-0.25, 0, 0.25], color: HORN, band: 0.1 }),
      cone(2.4, 7, { pos: [8.5, 12, -4], rot: [-0.3, 0, -0.5], color: HORN, band: 0.1 }),
    ]);
    // Shoulder mass: reads as width even when the arms are raised.
    for (const side of ['F', 'B']) {
      const z = side === 'F' ? 13 : -13;
      rig.mesh(rig.j.torso, 'pad' + side, () => [
        ball(7.5, 5.5, 6.5, { pos: [0, 15.5, z], color: HIDE, tint: 0, band: -0.05 }),
      ]);
    }
  },

  poses: {
    idle: P({}, {
      lean: 0.12, twist: 0.3, head: 0.05,
      aF: 0.35, eF: 0.9, aB: -0.35, eB: 0.8,
      lF: 0.5, kF: 0.45, lB: -0.5, kB: 0.35,
    }),
    jump: P({}, { plant: 0, lean: 0.1, head: 0.2, aF: 1.9, eF: 0.5, aB: -0.8, eB: 0.6, lF: 0.7, kF: 1.2, lB: -0.2, kB: 0.9, sq: 1.04 }),
    jumpRise: P({}, { plant: 0, lean: 0.05, head: 0.3, aF: 2.5, eF: 0.3, aB: -1.0, eB: 0.4, lF: 0.3, kF: 0.5, lB: -0.4, kB: 0.7, sq: 1.1 }),
    fall: P({}, { plant: 0, lean: 0.0, head: -0.05, aF: 1.6, eF: 0.4, aB: -1.4, eB: 0.5, lF: 0.5, kF: 0.6, lB: -0.3, kB: 0.5, sq: 1.03 }),
    fastfall: P({}, { plant: 0, lean: 0.3, head: -0.25, aF: 2.4, eF: 0.9, aB: 2.2, eB: 0.9, lF: 0.9, kF: 1.6, lB: 0.4, kB: 1.5, sq: 1.1 }),
    land: P({}, { lean: 0.35, head: 0.05, aF: 0.6, eF: 0.8, aB: -0.5, eB: 0.8, lF: 0.8, kF: 1.3, lB: -0.5, kB: 1.1, sq: 0.82 }),
    charge: P({}, { x: -2, lean: -0.15, twist: 0.3, head: 0.1, aF: -0.5, eF: 1.2, aB: -0.8, eB: 1.2, lF: 0.7, kF: 0.7, lB: -0.7, kB: 0.5, sq: 0.95 }),
    chargeFull: P({}, { x: -4, lean: -0.3, twist: 0.35, head: 0.2, aF: -0.9, eF: 1.5, aB: -1.2, eB: 1.5, lF: 0.85, kF: 0.9, lB: -0.85, kB: 0.6, sq: 0.9 }),
    hitstun: P({}, { x: -3, lean: -0.3, head: 0.4, aF: -0.6, eF: 0.5, aB: 1.0, eB: 0.6, lF: 0.6, kF: 0.3, lB: -0.6, kB: 0.7 }),
    launch: P({}, { plant: 0, lean: -0.25, head: 0.4, aF: 2.0, eF: 0.3, aB: -1.4, eB: 0.3, lF: 0.8, kF: 0.5, lB: -0.5, kB: 0.6, sq: 1.04 }),
    respawn: P({}, { plant: 0, y: 2, lean: 0.05, head: -0.05, aF: 0.7, eF: 0.6, aB: -0.5, eB: 0.5, lF: 0.3, kF: 0.5, lB: -0.2, kB: 0.5 }),
    victory: P({}, { plant: 0, y: 2, lean: -0.15, head: 0.35, aF: 2.9, eF: 0.3, aB: 2.7, eB: 0.3, lF: 0.4, kF: 0.8, lB: -0.3, kB: 0.8 }),
    defeat: P({}, { lean: 0.55, head: -0.45, aF: 0.15, eF: 0.2, aB: 0.05, eB: 0.2, lF: 0.5, kF: 1.1, lB: -0.4, kB: 1.0, sq: 0.9 }),
    aim: P({}, { lean: 0.1, head: 0.05, aF: 1.4, eF: 0.15, aB: 0.5, eB: 1.2, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
  },

  attacks: {
    // His strongest swing: both fists go over the head and behind the back, the
    // whole body arches, then everything comes down in front. The recovery is an
    // overextended slump he cannot pull out of quickly.
    forward: {
      windup: P({}, { x: -5, lean: -0.55, twist: 0.15, head: 0.3, aF: 3.45, eF: 0.55, aB: 3.3, eB: 0.6, lF: 0.75, kF: 0.55, lB: -0.75, kB: 0.45, sq: 0.94 }),
      contact: P({}, { x: 11, lean: 0.85, twist: 0.0, head: -0.15, aF: 1.15, eF: 0.1, aB: 1.05, eB: 0.12, lF: 1.05, kF: 1.15, lB: -0.75, kB: 0.1, sq: 0.92 }),
      recover: P({}, { x: 9, lean: 1.1, twist: 0.3, head: -0.4, aF: 0.45, eF: 0.05, aB: 0.35, eB: 0.1, lF: 1.05, kF: 1.3, lB: -0.7, kB: 0.5, sq: 0.86 }),
      coil: { lean: -0.1, x: -2, aF: 0.12 },
      follow: { x: 2, lean: 0.06 },
    },
    // Double heave: deep squat, then both fists straight up with the body stretched.
    up: {
      windup: P({}, { x: -1, lean: 0.6, twist: 0.2, head: -0.25, aF: -0.7, eF: 0.5, aB: -0.8, eB: 0.5, lF: 0.85, kF: 1.5, lB: -0.2, kB: 1.4, sq: 0.8 }),
      contact: P({}, { x: 3, y: 4, lean: -0.3, twist: 0.0, head: 0.45, aF: 3.15, eF: 0.08, aB: 3.0, eB: 0.1, lF: 0.15, kF: 0.1, lB: -0.25, kB: 0.15, sq: 1.1 }),
      recover: P({}, { x: 1, y: 1, lean: -0.05, head: 0.2, aF: 2.2, eF: 0.7, aB: 2.0, eB: 0.7, lF: 0.4, kF: 0.6, lB: -0.4, kB: 0.5 }),
    },
    // Ground pound: fists overhead, then the whole body folds onto the floor.
    down: {
      windup: P({}, { x: -3, lean: -0.3, twist: 0.2, head: 0.3, aF: 2.9, eF: 0.4, aB: 2.8, eB: 0.4, lF: 0.6, kF: 0.4, lB: -0.6, kB: 0.4, sq: 1.06 }),
      contact: P({}, { x: 8, lean: 0.95, twist: 0.0, head: -0.35, aF: 0.6, eF: 0.12, aB: 0.5, eB: 0.18, lF: 1.0, kF: 1.5, lB: -0.6, kB: 1.2, sq: 0.78 }),
      recover: P({}, { x: 6, lean: 0.8, head: -0.3, aF: 0.4, eF: 0.3, aB: 0.3, eB: 0.3, lF: 0.9, kF: 1.3, lB: -0.6, kB: 1.0, sq: 0.85 }),
    },
    special: {
      contact: P({}, { x: 12, lean: 0.6, twist: 0.0, head: 0.0, aF: 1.5, eF: 0.05, aB: 1.4, eB: 0.1, lF: 1.0, kF: 1.0, lB: -0.8, kB: 0.1 }),
      recover: P({}, { x: 5, lean: 0.35, aF: 1.0, eF: 0.6, aB: 0.9, eB: 0.6, lF: 0.8, kF: 0.8, lB: -0.6, kB: 0.3 }),
    },
    fire: {
      windup: P({}, { lean: 0.1, head: 0.05, aF: 1.4, eF: 0.15, aB: 0.5, eB: 1.2, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
      contact: P({}, { x: 2, lean: -0.02, head: 0.1, aF: 1.58, eF: 0.32, aB: 0.5, eB: 1.2, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
      recover: P({}, { lean: 0.1, head: 0.05, aF: 1.4, eF: 0.15, aB: 0.5, eB: 1.2, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
    },
    throw: {
      windup: P({}, { x: -3, lean: -0.3, head: 0.2, aF: 2.8, eF: 0.8, aB: 0.7, eB: 0.5, lF: 0.5, kF: 0.5, lB: -0.6, kB: 0.5 }),
      contact: P({}, { x: 7, lean: 0.65, aF: 1.0, eF: 0.1, aB: -1.0, eB: 0.4, lF: 0.9, kF: 0.9, lB: -0.8, kB: 0.15 }),
      recover: P({}, { x: 4, lean: 0.4, aF: 0.7, eF: 0.6, aB: -0.6, eB: 0.6, lF: 0.7, kF: 0.7, lB: -0.6, kB: 0.3 }),
    },
  },

  run(phase) {
    // short, heavy steps: the body drops on every footfall
    return runCycle(phase, {
      lean: 0.22, twist: 0.2, head: 0.1, armBase: 0.15, armSwing: 0.8, elbow: 0.9,
      stride: 0.7, legBase: 0.05, kneeBase: 0.3, knee: 0.7, sqLow: 0.88, sqHigh: 1.04,
    });
  },

  blendFor: defaultBlend,

  signature: [
    { pose: 'idle', t: 0, hold: 0.5 },
    { pose: 'attack_forward', t: 0.12, hold: 0.55 },
    { pose: 'attack_forward', t: 0.45, hold: 0.35 },
    { pose: 'attack_forward', t: 0.8, hold: 0.45 },
    { pose: 'idle', t: 0, hold: 0.4 },
  ],
};

export default def;
