// Blaze — flame crest, forward-leaning stance, balanced.
// Identity at any zoom: three swept-back emissive flame tongues on the head and a
// body that leans into its direction of travel even when standing still.
import { ball, cone } from './geo.js';
import { buildBody, defaultBlend, runCycle } from './body.js';
import { P } from './poses.js';
import { ITEM_PARTS } from './props.js';

const NAVY = 0x2a2f4a;

const def = {
  id: 'blaze',
  name: 'Blaze',
  phase: 0.7,
  breath: 0.7,
  jumpRef: 11,
  runRate: (Math.PI * 2) / 150,
  dims: {
    thigh: 7, shin: 7, footH: 3, torsoH: 14, centreY: 22,
    armLen: 8, foreLen: 8, shoulderX: 0, shoulderY: 11, shoulderZ: 7.5,
    hipX: 0, legZ: 4.5,
  },
  items: ITEM_PARTS,

  build(rig) {
    buildBody(rig, {
      torso: { rx: 9, ry: 9.5, rz: 8, y: 7, color: 0xffffff, tint: 1, band: 0.05 },
      chest: { rx: 4.5, ry: 6, rz: 5, x: 5, y: 7.5, z: 1.5, color: 0xffe9c4, tint: 0, band: 0.18 },
      head: { rx: 10, ry: 9, rz: 9.5, y: 7, color: 0xffffff, tint: 1, band: 0.02 },
      arm: { r: 3.2, color: 0xffffff, tint: 1, band: 0.05 },
      hand: { r: 4.6, color: 0xf6f2ff, tint: 0, band: 0.0 },
      leg: { r: 3.4, color: 0xffffff, tint: 1, band: 0.05 },
      foot: { rx: 5.6, ry: 3.2, rz: 4, x: 2, y: -0.6, color: NAVY, tint: 0, band: 0.0 },
      eyeY: 0.5,
      eyeSize: 1.15,
    });
    // Flame crest: swept back so it trails the forward lean.
    rig.joint('crest', rig.j.head, -1.5, 13, 0);
    rig.part('crest', 'crest', () => [
      cone(4.4, 18, { pos: [-1, 8, 0], rot: [0, 0, 0.3], color: 0xff7a1a, emit: 1 }),
      cone(3.3, 13, { pos: [-4.5, 5, 3.2], rot: [0.2, 0, 0.55], color: 0xffb02e, emit: 1 }),
      cone(3.3, 13, { pos: [-4.5, 5, -3.2], rot: [-0.2, 0, 0.55], color: 0xffb02e, emit: 1 }),
      cone(2.3, 9, { pos: [2.6, 4, 0], rot: [0, 0, 0.08], color: 0xffe066, emit: 1 }),
    ]);
  },

  poses: {
    idle: P({}, {
      x: 1, lean: 0.3, twist: 0.35, head: 0.18,
      aF: 0.75, eF: 1.35, aB: -0.55, eB: 1.15,
      lF: 0.55, kF: 0.55, lB: -0.55, kB: 0.3,
    }),
    jump: P({}, { plant: 0, lean: 0.2, head: 0.25, aF: 2.2, eF: 0.5, aB: -0.9, eB: 0.8, lF: 1.0, kF: 1.5, lB: -0.3, kB: 1.1, sq: 1.06 }),
    jumpRise: P({}, { plant: 0, lean: 0.15, head: 0.35, aF: 2.7, eF: 0.2, aB: -1.2, eB: 0.4, lF: 0.35, kF: 0.5, lB: -0.5, kB: 0.9, sq: 1.14 }),
    fall: P({}, { plant: 0, lean: 0.05, head: -0.05, aF: 1.9, eF: 0.4, aB: -1.5, eB: 0.5, lF: 0.5, kF: 0.7, lB: -0.2, kB: 0.5, sq: 1.04 }),
    fastfall: P({}, { plant: 0, lean: 0.35, head: -0.3, aF: 2.6, eF: 0.9, aB: 2.4, eB: 0.9, lF: 0.9, kF: 1.7, lB: 0.4, kB: 1.6, sq: 1.12 }),
    land: P({}, { lean: 0.4, head: 0.1, aF: 0.9, eF: 1.2, aB: -0.7, eB: 1.0, lF: 0.9, kF: 1.4, lB: -0.4, kB: 1.2, sq: 0.86 }),
    charge: P({}, { x: -2, lean: 0.12, twist: 0.5, head: 0.1, aF: 1.15, eF: 1.0, aB: -0.9, eB: 0.9, lF: 0.7, kF: 0.7, lB: -0.7, kB: 0.4 }),
    chargeFull: P({}, { x: -3, lean: 0.05, twist: 0.55, head: 0.15, aF: 1.35, eF: 1.25, aB: -1.1, eB: 1.1, lF: 0.85, kF: 0.85, lB: -0.85, kB: 0.5, sq: 1.03 }),
    hitstun: P({}, { x: -3, lean: -0.45, twist: 0.2, head: 0.5, aF: -0.9, eF: 0.5, aB: 1.2, eB: 0.7, lF: 0.7, kF: 0.3, lB: -0.6, kB: 0.8, sq: 0.97 }),
    launch: P({}, { plant: 0, lean: -0.3, head: 0.5, aF: 2.2, eF: 0.3, aB: -1.6, eB: 0.3, lF: 0.9, kF: 0.5, lB: -0.5, kB: 0.7, sq: 1.05 }),
    respawn: P({}, { plant: 0, y: 2, lean: 0.1, head: -0.1, aF: 0.9, eF: 0.6, aB: -0.6, eB: 0.5, lF: 0.3, kF: 0.5, lB: -0.2, kB: 0.6 }),
    victory: P({}, { plant: 0, y: 3, lean: -0.1, head: 0.4, aF: 2.9, eF: 0.2, aB: -0.8, eB: 1.4, lF: 0.4, kF: 0.9, lB: -0.3, kB: 0.9 }),
    defeat: P({}, { lean: 0.5, head: -0.5, aF: 0.2, eF: 0.3, aB: 0.1, eB: 0.3, lF: 0.5, kF: 1.0, lB: -0.3, kB: 1.0, sq: 0.92 }),
    aim: P({}, { lean: 0.15, head: 0.1, aF: 1.45, eF: 0.1, aB: 0.6, eB: 1.4, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
  },

  attacks: {
    // Straight punch: coil away from the camera, then the whole body drives in.
    forward: {
      windup: P({}, { x: -4, lean: 0.0, twist: -0.45, head: 0.2, aF: -0.8, eF: 3.1, aB: 1.1, eB: 0.5, lF: 0.55, kF: 0.5, lB: -0.75, kB: 0.5, sq: 0.96 }),
      contact: P({}, { x: 9, lean: 0.65, twist: -0.2, head: 0.1, aF: 1.5, eF: 0.05, aB: -1.2, eB: 0.4, lF: 1.05, kF: 1.1, lB: -0.9, kB: 0.1 }),
      recover: P({}, { x: 5, lean: 0.45, twist: 0.1, head: 0.1, aF: 1.0, eF: 1.2, aB: -0.6, eB: 0.8, lF: 0.8, kF: 0.8, lB: -0.6, kB: 0.3 }),
    },
    // Rising uppercut: crouched coil, then a straight vertical arm and a long body.
    up: {
      windup: P({}, { x: -1, y: -1, lean: 0.6, twist: -0.2, head: -0.2, aF: -0.6, eF: 2.6, aB: 0.5, eB: 1.5, lF: 0.85, kF: 1.5, lB: -0.3, kB: 1.4, sq: 0.82 }),
      contact: P({}, { x: 3, y: 4, lean: -0.3, twist: -0.1, head: 0.55, aF: 3.1, eF: 0.05, aB: -1.0, eB: 0.5, lF: 0.15, kF: 0.1, lB: -0.25, kB: 0.15, sq: 1.12 }),
      recover: P({}, { x: 1, y: 1, lean: 0.0, twist: 0.2, head: 0.25, aF: 2.2, eF: 1.0, aB: -0.5, eB: 0.8, lF: 0.4, kF: 0.6, lB: -0.4, kB: 0.5 }),
    },
    // Axe kick: the front leg goes high behind the body, then drops forward and low.
    down: {
      windup: P({}, { x: -3, lean: -0.4, twist: 0.2, head: 0.25, aF: 1.7, eF: 0.8, aB: -1.4, eB: 0.4, lF: 2.4, kF: 0.5, lB: -0.15, kB: 0.3, sq: 1.04, plant: 0 }),
      contact: P({}, { x: 6, lean: 0.5, twist: 0.1, head: -0.1, aF: -0.7, eF: 0.4, aB: -1.3, eB: 0.5, lF: 1.1, kF: 0.02, lB: -0.55, kB: 0.9, sq: 0.94 }),
      recover: P({}, { x: 3, lean: 0.3, head: 0.05, aF: 0.2, eF: 0.9, aB: -0.8, eB: 0.8, lF: 0.7, kF: 0.7, lB: -0.5, kB: 0.6 }),
    },
    special: {
      contact: P({}, { x: 8, lean: 0.6, twist: -0.15, head: 0.05, aF: 1.5, eF: 0.05, aB: -1.1, eB: 0.4, lF: 1.0, kF: 0.95, lB: -0.85, kB: 0.15 }),
      recover: P({}, { x: 4, lean: 0.35, twist: 0.2, aF: 1.1, eF: 0.9, aB: -0.6, eB: 0.8, lF: 0.7, kF: 0.7, lB: -0.6, kB: 0.3 }),
    },
    fire: {
      windup: P({}, { lean: 0.15, head: 0.1, aF: 1.45, eF: 0.1, aB: 0.6, eB: 1.4, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
      contact: P({}, { x: 2, lean: 0.02, head: 0.15, aF: 1.62, eF: 0.3, aB: 0.6, eB: 1.4, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
      recover: P({}, { lean: 0.15, head: 0.1, aF: 1.45, eF: 0.1, aB: 0.6, eB: 1.4, lF: 0.5, kF: 0.4, lB: -0.5, kB: 0.3 }),
    },
    throw: {
      windup: P({}, { x: -3, lean: -0.3, twist: -0.3, head: 0.2, aF: 2.9, eF: 0.9, aB: 0.8, eB: 0.5, lF: 0.5, kF: 0.5, lB: -0.6, kB: 0.5 }),
      contact: P({}, { x: 6, lean: 0.6, twist: -0.15, head: 0.0, aF: 1.3, eF: 0.1, aB: -1.1, eB: 0.4, lF: 0.9, kF: 0.9, lB: -0.8, kB: 0.15 }),
      recover: P({}, { x: 3, lean: 0.4, aF: 0.8, eF: 0.7, aB: -0.7, eB: 0.7, lF: 0.7, kF: 0.7, lB: -0.6, kB: 0.3 }),
    },
  },

  run(phase) {
    return runCycle(phase, {
      lean: 0.45, twist: 0.25, head: 0.2, armBase: 0.2, armSwing: 1.0, elbow: 1.3,
      stride: 0.95, legBase: 0.1, kneeBase: 0.35, knee: 0.9, sqLow: 0.97, sqHigh: 1.03,
    });
  },

  blendFor: defaultBlend,

  dynamics(rig, dt, time) {
    const c = rig.j.crest;
    if (!c) return;
    // the crest burns harder with speed and flickers constantly
    const sp = Math.min(1, Math.abs(rig.vel.x) / 400);
    const flick = 1 + 0.1 * Math.sin(time * 17) + 0.06 * Math.sin(time * 31 + 1.3);
    c.scale.set(1 + sp * 0.1, flick + sp * 0.25, 1);
    c.rotation.z = 0.08 * Math.sin(time * 9) + sp * 0.35;
  },

  signature: [
    { pose: 'idle', t: 0, hold: 0.5 },
    { pose: 'attack_forward', t: 0.22, hold: 0.4 },
    { pose: 'attack_forward', t: 0.45, hold: 0.3 },
    { pose: 'special_charge', t: 1, hold: 0.5 },
    { pose: 'special_release', t: 0.05, hold: 0.35 },
    { pose: 'idle', t: 0, hold: 0.4 },
  ],
};

export default def;
