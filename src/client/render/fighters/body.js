// Shared body construction: the four fighters are the same articulated mascot
// skeleton with different proportions, colours and accessories, so the parts that
// are common are built here once.
import { ball, capsule } from './geo.js';
import { eyePart } from './rig.js';

/**
 * Attach the standard parts. `s` describes proportions and colours; `dims` (from the
 * fighter definition) supplies the bone lengths.
 */
export function buildBody(rig, s) {
  const d = rig.def.dims;
  const t = s.torso;
  rig.part('torso', 'torso', () => [
    ball(t.rx, t.ry, t.rz, { pos: [0, t.y, 0], color: t.color, tint: t.tint, band: t.band }),
    ...(s.chest
      ? [ball(s.chest.rx, s.chest.ry, s.chest.rz, {
        pos: [s.chest.x, s.chest.y, s.chest.z], color: s.chest.color, tint: s.chest.tint, band: s.chest.band,
      })]
      : []),
    ...(s.waist
      ? [ball(s.waist.rx, s.waist.ry, s.waist.rz, {
        pos: [0, s.waist.y, 0], color: s.waist.color, tint: s.waist.tint, band: s.waist.band,
      })]
      : []),
  ]);
  const h = s.head;
  rig.part('head', 'head', () => [
    ball(h.rx, h.ry, h.rz, { pos: [0, h.y, 0], color: h.color, tint: h.tint, band: h.band }),
    ...(s.face || []),
  ]);
  eyePart(rig, Math.min(h.rx, h.rz), s.eyeYaw != null ? s.eyeYaw : 0.55, {
    y: h.y + (s.eyeY || 0),
    spread: s.eyeSpread || 0.4,
    size: s.eyeSize || 1,
  });
  for (const side of ['F', 'B']) {
    rig.part('arm' + side, 'arm' + side, () => [
      capsule(s.arm.r, Math.max(0.5, d.armLen - s.arm.r * 0.6), {
        pos: [0, -d.armLen / 2, 0], color: s.arm.color, tint: s.arm.tint, band: s.arm.band,
      }),
    ]);
    rig.part('fore' + side, 'fore' + side, () => [
      capsule(s.arm.r * (s.foreScale || 0.95), Math.max(0.5, d.foreLen - s.arm.r * 0.5), {
        pos: [0, -d.foreLen / 2, 0], color: s.arm.color, tint: s.arm.tint, band: s.arm.band,
      }),
    ]);
    rig.part('hand' + side, 'hand' + side, () => [
      ball(s.hand.r, s.hand.r, s.hand.r, {
        pos: [0, -s.hand.r * 0.35, 0], color: s.hand.color, tint: s.hand.tint, band: s.hand.band,
      }),
      ...(s.hand.extra || []),
    ]);
    rig.part('leg' + side, 'leg' + side, () => [
      capsule(s.leg.r, Math.max(0.5, d.thigh - s.leg.r * 0.6), {
        pos: [0, -d.thigh / 2, 0], color: s.leg.color, tint: s.leg.tint, band: s.leg.band,
      }),
    ]);
    rig.part('shin' + side, 'shin' + side, () => [
      capsule(s.leg.r * (s.shinScale || 0.95), Math.max(0.5, d.shin - s.leg.r * 0.5), {
        pos: [0, -d.shin / 2, 0], color: s.leg.color, tint: s.leg.tint, band: s.leg.band,
      }),
    ]);
    rig.part('foot' + side, 'foot' + side, () => [
      ball(s.foot.rx, s.foot.ry, s.foot.rz, {
        pos: [s.foot.x, s.foot.y, 0], color: s.foot.color, tint: s.foot.tint, band: s.foot.band,
      }),
    ]);
  }
}

/** Cross-fade time when the pose name changes. Held keys stay crisp. */
export function defaultBlend(pose) {
  switch (pose) {
    case 'attack_forward':
    case 'attack_up':
    case 'attack_down':
    case 'special_release':
    case 'item_throw':
      return 0.035;
    case 'hitstun':
    case 'launch':
      return 0.03;
    case 'respawn':
    case 'victory':
    case 'defeat':
      return 0.16;
    case 'land':
      return 0.04;
    default:
      return 0.07;
  }
}

/** Procedural run cycle shared by the roster; fighters tune the numbers. */
export function runCycle(phase, o) {
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  return {
    x: o.x || 1,
    y: 0,
    lean: o.lean,
    twist: o.twist,
    head: o.head,
    headTwist: 0,
    aF: o.armBase + -s * o.armSwing,
    eF: o.elbow,
    aB: o.armBase + s * o.armSwing,
    eB: o.elbow,
    lF: s * o.stride + o.legBase,
    kF: o.kneeBase + o.knee * Math.max(0, c),
    lB: -s * o.stride + o.legBase,
    kB: o.kneeBase + o.knee * Math.max(0, -c),
    fF: 0,
    fB: 0,
    // lowest at foot strike, highest as the legs pass: reads as planted weight
    sq: o.sqLow + (o.sqHigh - o.sqLow) * (1 - Math.abs(s)),
    spin: 0,
    plant: 1,
    item: 0,
  };
}
