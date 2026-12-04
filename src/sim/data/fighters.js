// src/sim/data/fighters.js
// Fighter tuning, transcribed from the design reference Brawl_Arena_Online.html
// (`const TY=[...]`, `upd()`, `hits()`, `hit()` and `drawF()` in the same file).
//
// Plane: x right, y up, reference pixels. Every offset in this file is relative to the
// fighter's origin, which is its FEET (the reference's `f.x, f.y`), with the fighter facing
// right; a left-facing fighter mirrors x.
//
// Conventions the simulation must respect to reproduce the reference:
//
// 1. Damage. The reference's `hit()` multiplies every damage instance by 1.4
//    (`TUNING.damageScale`), and a fighter's `TY.d` multiplies it again. Each `damage` field
//    here already includes that fighter's `TY.d`, so the damage applied is
//    `damage * TUNING.damageScale` and `stats.damageScale` must NOT be applied again. The
//    comment on each field gives the reference expression it came from.
// 2. Knockback. The reference is `kb = (4 + pct * 0.13 + hitDamage * 0.3) * m / weight`, with
//    `pct` the target's accumulated damage AFTER the hit and `m` the weapon multiplier. That
//    is why every move carries `baseKb: 4` and `kbScale: 0.13`: they are the reference's own
//    constants, restated per move so a move is readable on its own. The `m` multiplier lives
//    on the weapon (`ITEMS.*.kbMult`) or on `projectile.kb`.
// 3. Hit test. The reference asks whether the TARGET'S HURTBOX CENTRE lies inside the
//    attacker's hitbox rect (`Math.abs(v.x - bx) < 36 && Math.abs(v.y - 24 - by) < 38`).
//    `body` is that 72x76 hurt volume, centred 24 above the feet, so its min corner sits 14
//    below the feet: rect = [x - body.w / 2, y + body.minY, body.w, body.h]. Rect-vs-rect
//    overlap would double every attack's reach.
// 4. Tick windows. `actionTick` is 0 on the tick the action starts, so a hitbox window
//    `{ from: 4, to: 10 }` is live on actionTicks 4..9: `to` is EXCLUSIVE, and every hitbox
//    says so in its own `toExclusive: true` field. `active` always equals `to - from`.
//
// Unarmed timing in the reference, from ref upd()/hits(): `f.at = 16` is set on the start tick
// and decremented at the end of that same tick, and the hit test runs afterwards, so `at` is
// 15 on actionTick 0 and the window `at > 5 && at < 12` covers actionTicks 4..9, giving
// startup 4, active 6, recovery 6. Blaze and Mystic keep that exactly. Bruno and Zip carry
// weight-class timings instead (coordinator decision, swarm board): Bruno 12/6/16 forward,
// 10/6/14 up, 13/6/17 down, and Zip 3/4/4 forward and up, 4/4/5 down. Every one of those
// values is marked `// TUNED:` at the field, with the reference value it replaces.
//
// Pure data: no functions, no imports, no randomness. Loads unchanged in the browser and in
// Node.

export const FIGHTERS = {
  // ---- Blaze ---- ref { n:'Blaze', h:'balanced', sp:3.4, jp:11, w:1, d:1 }
  blaze: {
    id: 'blaze',
    name: 'Blaze',
    archetype: 'balanced',
    stats: {
      runAccel: 0.8, // ref upd(): `f.vx += dir * (f.g ? .8 : .35)`
      maxRun: 7.48, // ref: `mx = f.T.sp * 2.2`
      airAccel: 0.35,
      airMaxSpeed: 7.48, // ref: the same clamp applies in the air
      groundFriction: 0.8, // ref upd(): `f.vx *= f.g ? .8 : .97`
      airFriction: 0.97,
      gravity: 0.5, // ref upd(): `f.vy = Math.min(f.vy + .5, 13)`; mirrors TUNING.gravity
      maxFall: 13, // ref: the same clamp; mirrors TUNING.maxFallSpeed
      fastFallSpeed: 13, // ref has no separate fast-fall cap, so the terminal speed applies
      fastFallAccel: 0.35, // ref upd(): `if (i.d && !f.g && f.vy > 0) f.vy += .35`
      jumpVel: 11, // ref TY.jp, y-up
      doubleJumpVel: 9.9, // ref: `f.vy = -f.T.jp * .9`
      maxJumps: 2, // ref: `f.jumps < 2`, one ground jump plus one aerial jump
      weight: 1, // ref TY.w; divides knockback, so higher weight resists launch
      damageScale: 1, // ref TY.d, already folded into every `damage` field below
      chargeMoveScale: 0.45, // ref upd(): accel scale while charging
    },
    // ref hits(): |dx| < 36 and |dy| < 38 around (x, y + 24)
    body: { w: 72, h: 76, cx: 0, cy: 24, minY: -14 },
    // ref step(): a projectile hits when |dx| < r + 16 and |dy| < r + 26 around (x, y + 24)
    bodyVsProjectile: { w: 32, h: 52, cx: 0, cy: 24, minY: -2 },
    // ref drawF(): silhouette bounds, presentation only. Blaze's flame crest reaches ~69.
    art: { w: 32, h: 69 },
    moves: {
      forward: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22, // ref upd(): `f.cd = 22`
        // ref hits(): hit centre (face * 30, +24), half extents 36 x 38
        hitboxes: [{ from: 4, to: 10, x: -6, y: -14, w: 72, h: 76, toExclusive: true }],
        damage: 6, // ref hits(): `6 * a.T.d`, TY.d = 1
        angle: 28.81, // ref launch vector (face, +0.55), degrees above forward
        baseKb: 4, // ref hit(): the flat term of the knockback formula
        kbScale: 0.13, // ref hit(): knockback gained per point of accumulated damage
        hitstun: 1.8, // ref hit(): `Math.min(40, kb * 1.8 | 0)`, ticks per knockback unit
        hitstunMax: 40,
        hitstop: 3, // TUNED: the reference has no hitstop; short base, scaled by TUNING.hitstop*
      },
      up: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22,
        // ref hits(): hit centre (0, +62)
        hitboxes: [{ from: 4, to: 10, x: -36, y: 24, w: 72, h: 76, toExclusive: true }],
        damage: 5, // ref hits(): `5 * a.T.d`
        angle: 81.47, // ref launch vector (face * 0.15, +1)
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: as forward; the launcher is the low-payoff move in the reference
      },
      down: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22,
        // ref hits(): hit centre (0, -8), i.e. just under the feet
        hitboxes: [{ from: 4, to: 10, x: -36, y: -46, w: 72, h: 76, toExclusive: true }],
        damage: 7, // ref hits(): `7 * a.T.d`
        angle: 19.29, // ref launch vector (face, +0.35)
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 4, // TUNED: one tick over forward, tracking its higher damage
      },
      special: {
        // ref upd(): the shot leaves on the tick the special button is released, so there is
        // no windup and no body hitbox; `f.sc = 40` is the recharge. The recovery below is
        // TUNED, not the reference's.
        startup: 0,
        active: 0,
        // TUNED: the reference gives the special no recovery, so `special_release` was
        // overwritten on the same tick and the release pose could never show. Six ticks give
        // the release cue and the return of control something to land on.
        recovery: 6,
        cooldown: 40,
        hitboxes: [],
        damage: 4, // ref upd(): `4 * f.T.d * (1 + p * 1.7)`
        angle: 21.8, // ref step(): projectile launch vector (sign(vx), +0.4)
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: light projectile contact
        charge: {
          maxTicks: 60, // ref upd(): `f.ch = Math.min(60, f.ch + 1)`
          scaleFromTicks: 8, // ref: `p = f.ch >= 8 ? f.ch / 60 : 0`
          minTicks: 8, // same value as scaleFromTicks, under the contract's name
          readyTick: 60, // ref: the charge-ready cue fires when ch reaches 60
          curve: 'linear', // ref: power is exactly ch / 60
          curveSamples: [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75], [1, 1]],
          speedBonus: 3, // ref: `(my ? 7 : 5.5) + p * 3`
          sizeBonus: 12, // ref: `(my ? 11 : 7) + p * 12`
          damageBonus: 1.7, // ref: `4 * f.T.d * (1 + p * 1.7)`
          kbBonus: 0.9, // ref: `kb: .7 + p * .9`
        },
      },
    },
    // ref upd(): uncharged special shot, spawned at (x + face * 20, y + 26)
    projectile: {
      speed: 5.5,
      life: 80, // ref: `life: 80`
      size: 7, // radius in px
      damage: 4, // ref: `4 * f.T.d`, TY.d = 1
      angle: 21.8,
      kb: 0.7, // ref: `kb: .7 + p * .9` - the `m` multiplier of the knockback formula
      baseKb: 4,
      kbScale: 0.13,
      hitstun: 1.8,
      hitstunMax: 40,
      hitstop: 3, // TUNED: light projectile contact
      offsetX: 20,
      offsetY: 26,
      gravity: 0, // ref step(): projectiles travel flat
    },
  },

  // ---- Bruno ---- ref { n:'Bruno', h:'heavy', sp:2.8, jp:10, w:1.3, d:1.3 }
  bruno: {
    id: 'bruno',
    name: 'Bruno',
    archetype: 'heavy',
    stats: {
      runAccel: 0.8,
      maxRun: 6.16, // ref: 2.8 * 2.2
      airAccel: 0.35,
      airMaxSpeed: 6.16,
      groundFriction: 0.8,
      airFriction: 0.97,
      gravity: 0.5,
      maxFall: 13,
      fastFallSpeed: 13,
      fastFallAccel: 0.35,
      jumpVel: 10, // ref TY.jp
      doubleJumpVel: 9, // ref: 10 * .9
      maxJumps: 2,
      weight: 1.3, // ref TY.w
      damageScale: 1.3, // ref TY.d, already folded into every `damage` field below
      chargeMoveScale: 0.45,
    },
    body: { w: 72, h: 76, cx: 0, cy: 24, minY: -14 },
    bodyVsProjectile: { w: 32, h: 52, cx: 0, cy: 24, minY: -2 },
    // ref drawF(): Bruno is drawn 1.12x wide and his horns reach 60 above the feet
    art: { w: 36, h: 60 },
    moves: {
      forward: {
        // TUNED: reference is 4/6/6. Bruno's swing has to read before impact and be punishable
        // after a miss, so the windup is 12 ticks (200 ms) and the recovery 16.
        startup: 12,
        active: 6,
        recovery: 16,
        // TUNED: reference cooldown is 22, shorter than this 34-tick action, which would let a
        // new swing start mid-recovery; the cooldown is raised to the action length.
        cooldown: 34,
        hitboxes: [{ from: 12, to: 18, x: -6, y: -14, w: 72, h: 76, toExclusive: true }],
        damage: 7.8, // ref hits(): `6 * a.T.d`, TY.d = 1.3
        angle: 28.81,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 5, // TUNED: two ticks over the reference-flavoured 3, to sell the weight
      },
      up: {
        // TUNED: reference is 4/6/6. The launcher keeps a readable windup but is a little
        // quicker than the forward swing, so Bruno still has an anti-air answer.
        startup: 10,
        active: 6,
        recovery: 14,
        cooldown: 30, // TUNED: reference 22, raised to the 30-tick action length as above
        hitboxes: [{ from: 10, to: 16, x: -36, y: 24, w: 72, h: 76, toExclusive: true }],
        damage: 6.5, // ref hits(): `5 * a.T.d`, TY.d = 1.3
        angle: 81.47,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 5, // TUNED: as Bruno's forward
      },
      down: {
        // TUNED: reference is 4/6/6. This is Bruno's heaviest hit (9.1 damage), so it carries
        // the longest windup and the longest recovery of his three swings.
        startup: 13,
        active: 6,
        recovery: 17,
        cooldown: 36, // TUNED: reference 22, raised to the 36-tick action length as above
        hitboxes: [{ from: 13, to: 19, x: -36, y: -46, w: 72, h: 76, toExclusive: true }],
        damage: 9.1, // ref hits(): `7 * a.T.d`, TY.d = 1.3
        angle: 19.29,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 6, // TUNED: three ticks over the reference-flavoured 3, for the heaviest hit
      },
      special: {
        startup: 0,
        active: 0,
        // TUNED: the reference gives the special no recovery, so `special_release` was
        // overwritten on the same tick and the release pose could never show. Six ticks give
        // the release cue and the return of control something to land on.
        recovery: 6,
        cooldown: 40,
        hitboxes: [],
        damage: 5.2, // ref upd(): `4 * f.T.d`, TY.d = 1.3
        angle: 21.8,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: light projectile contact
        charge: {
          maxTicks: 60,
          scaleFromTicks: 8,
          minTicks: 8,
          readyTick: 60,
          curve: 'linear',
          curveSamples: [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75], [1, 1]],
          speedBonus: 3,
          sizeBonus: 12,
          damageBonus: 1.7,
          kbBonus: 0.9,
        },
      },
    },
    projectile: {
      speed: 5.5,
      life: 80,
      size: 7,
      damage: 5.2, // ref: `4 * f.T.d`, TY.d = 1.3
      angle: 21.8,
      kb: 0.7,
      baseKb: 4,
      kbScale: 0.13,
      hitstun: 1.8,
      hitstunMax: 40,
      hitstop: 3, // TUNED: light projectile contact
      offsetX: 20,
      offsetY: 26,
      gravity: 0,
    },
  },

  // ---- Zip ---- ref { n:'Zip', h:'fast', sp:4.2, jp:12, w:.8, d:.8 }
  zip: {
    id: 'zip',
    name: 'Zip',
    archetype: 'fast',
    stats: {
      runAccel: 0.8,
      maxRun: 9.24, // ref: 4.2 * 2.2
      airAccel: 0.35,
      airMaxSpeed: 9.24,
      groundFriction: 0.8,
      airFriction: 0.97,
      gravity: 0.5,
      maxFall: 13,
      fastFallSpeed: 13,
      fastFallAccel: 0.35,
      jumpVel: 12, // ref TY.jp
      doubleJumpVel: 10.8, // ref: 12 * .9
      maxJumps: 2,
      weight: 0.8, // ref TY.w
      damageScale: 0.8, // ref TY.d, already folded into every `damage` field below
      chargeMoveScale: 0.45,
    },
    body: { w: 72, h: 76, cx: 0, cy: 24, minY: -14 },
    bodyVsProjectile: { w: 32, h: 52, cx: 0, cy: 24, minY: -2 },
    // ref drawF(): headband at 45; the scarf trails behind rather than above
    art: { w: 32, h: 48 },
    moves: {
      forward: {
        // TUNED: reference is 4/6/6. Zip is the fast fighter, so the swing starts a tick
        // earlier, stays live for four ticks and gives control back in four.
        startup: 3,
        active: 4,
        recovery: 4,
        cooldown: 22, // reference cadence kept; the shorter action just frees movement sooner
        hitboxes: [{ from: 3, to: 7, x: -6, y: -14, w: 72, h: 76, toExclusive: true }],
        damage: 4.8, // ref hits(): `6 * a.T.d`, TY.d = 0.8
        angle: 28.81,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 2, // TUNED: one tick under the reference-flavoured 3, for a lighter contact
      },
      up: {
        // TUNED: reference is 4/6/6; Zip's launcher is as quick as his forward swing.
        startup: 3,
        active: 4,
        recovery: 4,
        cooldown: 22,
        hitboxes: [{ from: 3, to: 7, x: -36, y: 24, w: 72, h: 76, toExclusive: true }],
        damage: 4, // ref hits(): `5 * a.T.d`, TY.d = 0.8
        angle: 81.47,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 2, // TUNED: as Zip's forward
      },
      down: {
        // TUNED: reference is 4/6/6. Zip's sweep is his heaviest hit, so it starts a tick later
        // and recovers a tick longer than his other two swings.
        startup: 4,
        active: 4,
        recovery: 5,
        cooldown: 22,
        hitboxes: [{ from: 4, to: 8, x: -36, y: -46, w: 72, h: 76, toExclusive: true }],
        damage: 5.6, // ref hits(): `7 * a.T.d`, TY.d = 0.8
        angle: 19.29,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: matches the reference-flavoured 3, as the heavier of Zip's swings
      },
      special: {
        startup: 0,
        active: 0,
        // TUNED: the reference gives the special no recovery, so `special_release` was
        // overwritten on the same tick and the release pose could never show. Six ticks give
        // the release cue and the return of control something to land on.
        recovery: 6,
        cooldown: 40,
        hitboxes: [],
        damage: 3.2, // ref upd(): `4 * f.T.d`, TY.d = 0.8
        angle: 21.8,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: light projectile contact
        charge: {
          maxTicks: 60,
          scaleFromTicks: 8,
          minTicks: 8,
          readyTick: 60,
          curve: 'linear',
          curveSamples: [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75], [1, 1]],
          speedBonus: 3,
          sizeBonus: 12,
          damageBonus: 1.7,
          kbBonus: 0.9,
        },
      },
    },
    projectile: {
      speed: 5.5,
      life: 80,
      size: 7,
      damage: 3.2, // ref: `4 * f.T.d`, TY.d = 0.8
      angle: 21.8,
      kb: 0.7,
      baseKb: 4,
      kbScale: 0.13,
      hitstun: 1.8,
      hitstunMax: 40,
      hitstop: 3, // TUNED: light projectile contact
      offsetX: 20,
      offsetY: 26,
      gravity: 0,
    },
  },

  // ---- Mystic ---- ref { n:'Mystic', h:'ranged', sp:3.2, jp:11, w:.9, d:.9 }
  mystic: {
    id: 'mystic',
    name: 'Mystic',
    archetype: 'ranged',
    stats: {
      runAccel: 0.8,
      maxRun: 7.04, // ref: 3.2 * 2.2
      airAccel: 0.35,
      airMaxSpeed: 7.04,
      groundFriction: 0.8,
      airFriction: 0.97,
      gravity: 0.5,
      maxFall: 13,
      fastFallSpeed: 13,
      fastFallAccel: 0.35,
      jumpVel: 11, // ref TY.jp
      doubleJumpVel: 9.9, // ref: 11 * .9
      maxJumps: 2,
      weight: 0.9, // ref TY.w
      damageScale: 0.9, // ref TY.d, already folded into every `damage` field below
      chargeMoveScale: 0.45,
    },
    body: { w: 72, h: 76, cx: 0, cy: 24, minY: -14 },
    bodyVsProjectile: { w: 32, h: 52, cx: 0, cy: 24, minY: -2 },
    // ref drawF(): the hat tip reaches 80 above the feet and the brim is 44 wide
    art: { w: 44, h: 80 },
    moves: {
      forward: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22,
        hitboxes: [{ from: 4, to: 10, x: -6, y: -14, w: 72, h: 76, toExclusive: true }],
        damage: 5.4, // ref hits(): `6 * a.T.d`, TY.d = 0.9
        angle: 28.81,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: as Blaze
      },
      up: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22,
        hitboxes: [{ from: 4, to: 10, x: -36, y: 24, w: 72, h: 76, toExclusive: true }],
        damage: 4.5, // ref hits(): `5 * a.T.d`, TY.d = 0.9
        angle: 81.47,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: as forward
      },
      down: {
        startup: 4,
        active: 6,
        recovery: 6,
        cooldown: 22,
        hitboxes: [{ from: 4, to: 10, x: -36, y: -46, w: 72, h: 76, toExclusive: true }],
        damage: 6.3, // ref hits(): `7 * a.T.d`, TY.d = 0.9
        angle: 19.29,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 4, // TUNED: one tick over forward
      },
      special: {
        startup: 0,
        active: 0,
        // TUNED: the reference gives the special no recovery, so `special_release` was
        // overwritten on the same tick and the release pose could never show. Six ticks give
        // the release cue and the return of control something to land on.
        recovery: 6,
        cooldown: 40,
        hitboxes: [],
        damage: 3.6, // ref upd(): `4 * f.T.d`, TY.d = 0.9
        angle: 21.8,
        baseKb: 4,
        kbScale: 0.13,
        hitstun: 1.8,
        hitstunMax: 40,
        hitstop: 3, // TUNED: light projectile contact
        charge: {
          maxTicks: 60,
          scaleFromTicks: 8,
          minTicks: 8,
          readyTick: 60,
          curve: 'linear',
          curveSamples: [[0, 0], [0.25, 0.25], [0.5, 0.5], [0.75, 0.75], [1, 1]],
          speedBonus: 3,
          sizeBonus: 12,
          damageBonus: 1.7,
          kbBonus: 0.9,
        },
      },
    },
    // ref upd(): Mystic's base shot is faster and larger (`my ? 7 : 5.5`, `my ? 11 : 7`)
    projectile: {
      speed: 7,
      life: 80,
      size: 11,
      damage: 3.6, // ref: `4 * f.T.d`, TY.d = 0.9
      angle: 21.8,
      kb: 0.7,
      baseKb: 4,
      kbScale: 0.13,
      hitstun: 1.8,
      hitstunMax: 40,
      hitstop: 3, // TUNED: light projectile contact
      offsetX: 20,
      offsetY: 26,
      gravity: 0,
    },
  },
};

export const FIGHTER_IDS = ['blaze', 'bruno', 'zip', 'mystic'];

// Player colours, ref `const PAL`. Eight entries, indexed by slot colour index.
export const PLAYER_COLORS = [
  '#ff5a4e', '#4e8bff', '#ffd43b', '#51d88a',
  '#b36bff', '#ff9f43', '#2ee6d6', '#ff6bd6',
];
