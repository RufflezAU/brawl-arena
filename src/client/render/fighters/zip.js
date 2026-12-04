// Zip — small silhouette, headband, trailing scarf, fast.
// Identity at any zoom: the shortest and widest-headed of the roster, a white
// headband with two tails, and a long red scarf that streams behind any movement.
import { ball, capsule, torus } from './geo.js';
import { buildBody, defaultBlend, runCycle } from './body.js';
import { P } from './poses.js';
import { ITEM_PARTS } from './props.js';

const BAND = 0xf7f4ff;
const SCARF = 0xe2333b;
const DARK = 0x272b44;

const def = {
  id: 'zip',
  name: 'Zip',
  phase: 3.4,
  breath: 1.1,
  jumpRef: 12,
  runRate: (Math.PI * 2) / 138,
  dims: {
    thigh: 5, shin: 5, footH: 2.5, torsoH: 9, centreY: 16,
    armLen: 6.5, foreLen: 6.5, shoulderX: 0, shoulderY: 7, shoulderZ: 5.5,
    hipX: 0, legZ: 3.5,
  },
  items: ITEM_PARTS,

  build(rig) {
    buildBody(rig, {
      torso: { rx: 6.5, ry: 6.5, rz: 6, y: 4.5, color: 0xffffff, tint: 1, band: 0.05 },
      head: { rx: 9, ry: 8.5, rz: 8.5, y: 6.5, color: 0xffffff, tint: 1, band: 0.02 },
      arm: { r: 2.6, color: 0xffffff, tint: 1, band: 0.05 },
      hand: { r: 3.7, color: 0xf6f2ff, tint: 0, band: 0.0 },
      leg: { r: 2.8, color: 0xffffff, tint: 1, band: 0.05 },
      foot: { rx: 4.8, ry: 2.6, rz: 3.2, x: 1.8, y: -0.5, color: DARK, tint: 0, band: 0.0 },
      eyeY: 0.4,
      eyeSize: 1.05,
      eyeSpread: 0.42,
    });
    // Headband: a white ring round the head with a red knot at the back.
    rig.part('head', 'band', () => [
      torus(8.7, 1.5, { pos: [0, 9.2, 0], rot: [Math.PI / 2, 0, 0], color: BAND, band: 0.1 }),
      ball(2.3, 2.3, 2.3, { pos: [-8.6, 9.2, 0], color: SCARF, band: 0.0 }),
      // scarf wrap at the neck
      torus(5.6, 2.1, { pos: [0, 0.6, 0], rot: [Math.PI / 2, 0, 0], color: SCARF, band: 0.05 }),
    ]);
    // Scarf: the trailing read. Five segments from the back of the neck.
    rig.chain({
      joint: rig.j.torso,
      offset: [-5, 8.6, -1],
      count: 5,
      segLen: 6.4,
      key: 'scarf',
      build: (i, n) => {
        const w = 3.4 - (i / n) * 1.4;
        return [capsule(w * 0.5, 5.2, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2], color: SCARF, band: 0.0 })];
      },
    });
    // Headband tails: thinner and shorter, so the two reads separate.
    for (const s of [0, 1]) {
      rig.chain({
        joint: rig.j.head,
        offset: [-9, 9.2, s ? 1.5 : -1.5],
        count: 3,
        segLen: 4.4,
        key: 'tail' + s,
        build: () => [capsule(0.8, 3.6, { pos: [0, 0, 0], rot: [0, 0, Math.PI / 2], color: BAND, band: 0.1 })],
      });
    }
  },

  poses: {
    idle: P({}, {
      x: 1, lean: 0.38, twist: 0.35, head: 0.2,
      aF: 0.6, eF: 1.5, aB: -0.7, eB: 1.2,
      lF: 0.6, kF: 0.6, lB: -0.6, kB: 0.35,
    }),
    jump: P({}, { plant: 0, lean: 0.25, head: 0.3, aF: 2.3, eF: 0.4, aB: -1.0, eB: 0.6, lF: 1.1, kF: 1.6, lB: -0.3, kB: 1.2, sq: 1.08 }),
    jumpRise: P({}, { plant: 0, lean: 0.2, head: 0.4, aF: 2.8, eF: 0.2, aB: -1.3, eB: 0.3, lF: 0.3, kF: 0.4, lB: -0.5, kB: 0.8, sq: 1.18 }),
    fall: P({}, { plant: 0, lean: 0.1, head: 0.0, aF: 2.0, eF: 0.4, aB: -1.6, eB: 0.4, lF: 0.6, kF: 0.8, lB: -0.3, kB: 0.6, sq: 1.05 }),
    fastfall: P({}, { plant: 0, lean: 0.5, head: -0.35, aF: -1.0, eF: 0.3, aB: -1.3, eB: 0.3, lF: 1.0, kF: 1.8, lB: 0.5, kB: 1.7, sq: 1.15 }),
    land: P({}, { lean: 0.5, head: 0.1, aF: 0.9, eF: 1.3, aB: -0.9, eB: 1.1, lF: 1.0, kF: 1.6, lB: -0.4, kB: 1.3, sq: 0.84 }),
    charge: P({}, { x: -2, lean: 0.5, twist: 0.4, head: 0.15, aF: -0.9, eF: 1.6, aB: 0.9, eB: 1.0, lF: 0.9, kF: 1.0, lB: -0.9, kB: 0.6, sq: 0.92 }),
    chargeFull: P({}, { x: -3, lean: 0.6, twist: 0.45, head: 0.2, aF: -1.2, eF: 1.9, aB: 1.1, eB: 1.1, lF: 1.0, kF: 1.2, lB: -1.0, kB: 0.7, sq: 0.88 }),
    hitstun: P({}, { x: -3, lean: -0.5, head: 0.55, aF: -1.0, eF: 0.4, aB: 1.3, eB: 0.6, lF: 0.8, kF: 0.3, lB: -0.7, kB: 0.9, sq: 0.96 }),
    launch: P({}, { plant: 0, lean: -0.35, head: 0.5, aF: 2.3, eF: 0.2, aB: -1.7, eB: 0.2, lF: 1.0, kF: 0.4, lB: -0.6, kB: 0.8, sq: 1.08 }),
    respawn: P({}, { plant: 0, y: 2, lean: 0.15, head: -0.1, aF: 1.0, eF: 0.5, aB: -0.7, eB: 0.4, lF: 0.4, kF: 0.6, lB: -0.2, kB: 0.7 }),
    victory: P({}, { plant: 0, y: 3, lean: -0.1, head: 0.45, aF: 2.9, eF: 0.2, aB: -1.2, eB: 1.5, lF: 0.5, kF: 1.0, lB: -0.3, kB: 1.0 }),
    defeat: P({}, { lean: 0.6, head: -0.5, aF: 0.2, eF: 0.3, aB: 0.1, eB: 0.3, lF: 0.6, kF: 1.2, lB: -0.3, kB: 1.1, sq: 0.9 }),
    aim: P({}, { lean: 0.3, head: 0.15, aF: 1.45, eF: 0.1, aB: 0.5, eB: 1.3, lF: 0.6, kF: 0.5, lB: -0.6, kB: 0.35 }),
  },

  attacks: {
    // Jab: a small coil and a straight arm; quick in, quick out.
    forward: {
      windup: P({}, { x: -3, lean: 0.3, twist: -0.4, head: 0.2, aF: -0.8, eF: 3.0, aB: 0.9, eB: 0.6, lF: 0.6, kF: 0.5, lB: -0.75, kB: 0.5 }),
      contact: P({}, { x: 8, lean: 0.7, twist: -0.2, head: 0.05, aF: 1.5, eF: 0.03, aB: -1.2, eB: 0.4, lF: 1.1, kF: 1.15, lB: -0.95, kB: 0.1 }),
      recover: P({}, { x: 4, lean: 0.5, twist: 0.1, aF: 1.0, eF: 1.2, aB: -0.6, eB: 0.8, lF: 0.8, kF: 0.8, lB: -0.6, kB: 0.3 }),
    },
    // Rising kick: one leg straight up, the body tipped back over the standing leg.
    up: {
      windup: P({}, { lean: 0.35, twist: 0.0, head: 0.1, aF: 0.7, eF: 1.5, aB: -0.7, eB: 1.2, lF: 0.95, kF: 1.8, lB: -0.2, kB: 1.3, sq: 0.84 }),
      contact: P({}, { x: 1, y: 4, lean: -0.5, twist: -0.1, head: 0.55, aF: -1.1, eF: 0.4, aB: -1.4, eB: 0.4, lF: 2.85, kF: 0.03, lB: -0.2, kB: 0.9, sq: 1.12 }),
      recover: P({}, { y: 1, lean: -0.15, head: 0.25, aF: 0.2, eF: 1.0, aB: -0.8, eB: 0.8, lF: 1.6, kF: 0.9, lB: -0.2, kB: 0.8 }),
    },
    // Dive kick: tucked in the air, then one leg driven down and forward.
    down: {
      windup: P({}, { x: -2, lean: -0.25, twist: 0.2, head: 0.25, aF: 2.4, eF: 0.6, aB: 2.2, eB: 0.6, lF: 1.3, kF: 1.8, lB: 0.6, kB: 1.7, sq: 0.92, plant: 0 }),
      contact: P({}, { x: 6, lean: -0.4, twist: 0.1, head: -0.25, aF: -1.3, eF: 0.3, aB: -1.5, eB: 0.3, lF: 0.6, kF: 0.0, lB: -0.5, kB: 1.6, sq: 1.06 }),
      recover: P({}, { x: 3, lean: 0.1, head: 0.0, aF: 0.3, eF: 1.0, aB: -0.8, eB: 0.9, lF: 0.7, kF: 0.9, lB: -0.4, kB: 1.0 }),
    },
    special: {
      contact: P({}, { x: 9, lean: 0.7, twist: -0.2, head: 0.05, aF: 1.5, eF: 0.02, aB: -1.3, eB: 0.3, lF: 1.1, kF: 1.1, lB: -0.95, kB: 0.1 }),
      recover: P({}, { x: 4, lean: 0.45, twist: 0.1, aF: 1.0, eF: 0.9, aB: -0.7, eB: 0.8, lF: 0.8, kF: 0.8, lB: -0.6, kB: 0.3 }),
    },
    fire: {
      windup: P({}, { lean: 0.3, head: 0.15, aF: 1.45, eF: 0.1, aB: 0.5, eB: 1.3, lF: 0.6, kF: 0.5, lB: -0.6, kB: 0.35 }),
      contact: P({}, { x: 2, lean: 0.15, head: 0.2, aF: 1.62, eF: 0.3, aB: 0.5, eB: 1.3, lF: 0.6, kF: 0.5, lB: -0.6, kB: 0.35 }),
      recover: P({}, { lean: 0.3, head: 0.15, aF: 1.45, eF: 0.1, aB: 0.5, eB: 1.3, lF: 0.6, kF: 0.5, lB: -0.6, kB: 0.35 }),
    },
    throw: {
      windup: P({}, { x: -3, lean: -0.2, head: 0.2, aF: 2.8, eF: 0.9, aB: 0.8, eB: 0.5, lF: 0.5, kF: 0.5, lB: -0.6, kB: 0.5 }),
      contact: P({}, { x: 6, lean: 0.65, twist: -0.15, aF: 1.3, eF: 0.1, aB: -1.1, eB: 0.4, lF: 0.9, kF: 0.9, lB: -0.8, kB: 0.15 }),
      recover: P({}, { x: 3, lean: 0.4, aF: 0.8, eF: 0.7, aB: -0.7, eB: 0.7, lF: 0.7, kF: 0.7, lB: -0.6, kB: 0.3 }),
    },
  },

  run(phase) {
    // arms swept back and the body low: reads as speed even in a still
    return runCycle(phase, {
      lean: 0.62, twist: 0.2, head: 0.3, armBase: -1.35, armSwing: 0.12, elbow: 0.25,
      stride: 1.05, legBase: 0.1, kneeBase: 0.3, knee: 1.0, sqLow: 0.98, sqHigh: 1.04,
    });
  },

  blendFor: defaultBlend,

  signature: [
    { pose: 'idle', t: 0, hold: 0.35 },
    { pose: 'run', t: 0, hold: 0.7 },
    { pose: 'attack_forward', t: 0.25, hold: 0.2 },
    { pose: 'attack_forward', t: 0.5, hold: 0.2 },
    { pose: 'attack_up', t: 0.5, hold: 0.3 },
    { pose: 'idle', t: 0, hold: 0.3 },
  ],
};

export default def;
