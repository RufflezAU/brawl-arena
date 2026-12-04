// FALLBACK DATA — only used for the exports `src/sim/data/**` (owned by `data`) has not landed.
// Same shape as the contract and the field names `simcore` published in #29, so this file can
// stand in for any missing module without the rest of the app noticing. Values are transcribed
// from Brawl_Arena_Online.html; anything the reference does not state is marked `// TUNED:`.
//
// Plane convention (#27): y is UP, origin is the reference's top-left, so a reference canvas
// y of 400 is y = -400. Platform rects are min-corner + w/h; the top surface is y + h.

const REF_VIEW_H = 540; // compact stages: reference canvas height

function platforms(refList) {
  return refList.map((p, i) => {
    const solid = !!p[3];
    const h = solid ? 44 : 18; // TUNED: the reference draws no body; 44/18 read as ground vs ledge
    return { id: 'p' + i, x: p[0], y: -(p[1] + h), w: p[2], h, oneWay: !solid };
  });
}

function stage(id, name, size, ref) {
  const view = ref.view || [0, 0, 960, REF_VIEW_H];
  const bz = ref.bz || [-150, -260, 1110, 720];
  const sp = ref.sp || [260, 700, 40];
  const spawns = [];
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    spawns.push({ x: Math.round(sp[0] + (sp[1] - sp[0]) * t), y: -sp[2] });
  }
  return {
    id,
    name,
    size,
    platforms: platforms(ref.p),
    spawns,
    blast: { left: bz[0], right: bz[2], top: -bz[1], bottom: -bz[3] },
    view: { minX: view[0], maxX: view[2], minY: -view[3], maxY: -view[1], pad: 40 },
    theme: {
      sky: ref.s,
      soil: ref.th.soil,
      top: ref.th.top,
      hi: ref.th.hi,
      pl: ref.th.pl,
      lighting: {
        keyColor: 0xfff1dc, keyIntensity: 2.5,
        fillSky: 0xc4dcff, fillGround: 0x40364c, fillIntensity: 1.5,
        rimColor: 0xa9dcff, rimIntensity: 1.25,
      },
      haze: ref.s ? ref.s[1] : 0x000000,
    },
  };
}

export const STAGES = {
  plains: stage('plains', 'Battle Plains', 'compact', {
    s: ['#5db8ff', '#dff4ff'],
    th: { soil: ['#8a5a3a', '#4a2f20'], top: '#4fbf5a', hi: '#9be89f', pl: ['#b98a58', '#7a5230'] },
    p: [[230, 400, 500], [290, 300, 120], [550, 300, 120], [420, 200, 120]],
  }),
  towers: stage('towers', 'Sky Towers', 'compact', {
    s: ['#1b0b3d', '#e0728f'],
    th: { soil: ['#6d6d8c', '#34344d'], top: '#8d7bd6', hi: '#c3b8ff', pl: ['#7d78a8', '#4a4670'] },
    p: [[300, 420, 360], [130, 320, 120], [710, 320, 120], [390, 270, 180], [420, 150, 120]],
  }),
  isles: stage('isles', 'Floating Isles', 'compact', {
    s: ['#071a22', '#2c8a86'],
    th: { soil: ['#2f7d7a', '#12383a'], top: '#37d6a0', hi: '#9ffff0', pl: ['#3b9a94', '#1c5555'] },
    p: [[110, 410, 200], [650, 410, 200], [380, 330, 200], [210, 220, 110], [640, 220, 110], [430, 130, 100]],
  }),
  citadel: stage('citadel', 'Citadel XL', 'xl', {
    big: 1, s: ['#ff9966', '#ffe8c2'],
    th: { soil: ['#7b6a5a', '#3d342c'], top: '#8fbf5a', hi: '#d0f09a', pl: ['#a89078', '#6b5844'] },
    view: [0, 0, 1800, 1100], bz: [-250, -350, 2050, 1350], sp: [620, 1180, 760],
    p: [[500, 900, 800, 1], [60, 760, 280, 1], [1460, 760, 280, 1], [380, 700, 180], [1240, 700, 180], [720, 640, 360],
      [200, 520, 200], [1400, 520, 200], [520, 440, 200], [1080, 440, 200], [780, 330, 240], [350, 250, 180],
      [1270, 250, 180], [800, 150, 200]],
  }),
  neon: stage('neon', 'Neon City XL', 'xl', {
    big: 1, s: ['#0a0420', '#d6246e'],
    th: { soil: ['#3a2f6b', '#150f33'], top: '#00e5ff', hi: '#b8fbff', pl: ['#6a4bd1', '#2c1b73'] },
    view: [0, 0, 2000, 1000], bz: [-250, -350, 2250, 1250], sp: [1040, 1280, 600],
    p: [[1000, 780, 320, 1], [100, 760, 300, 1], [560, 700, 260, 1], [1500, 720, 300, 1], [420, 560, 140],
      [760, 500, 200], [1210, 540, 180], [1640, 540, 140], [250, 380, 180], [600, 330, 160], [980, 300, 240],
      [1380, 340, 160], [1700, 380, 180], [820, 150, 160]],
  }),
  crystal: stage('crystal', 'Crystal Caves XL', 'xl', {
    big: 1, s: ['#1a0a33', '#4b2a8c'],
    th: { soil: ['#5a3fa0', '#24164d'], top: '#b36bff', hi: '#f0d4ff', pl: ['#7d5ad6', '#3a2480'] },
    view: [0, 0, 1700, 1200], bz: [-250, -350, 1950, 1450], sp: [550, 1150, 860],
    p: [[450, 1000, 800, 1], [100, 880, 260, 1], [1340, 880, 260, 1], [390, 790, 150], [775, 760, 150],
      [1160, 790, 150], [150, 650, 180], [560, 620, 160], [980, 620, 160], [1370, 650, 180], [330, 500, 200],
      [750, 470, 200], [1170, 500, 200], [100, 360, 160], [620, 330, 140], [1000, 330, 140], [1440, 360, 160],
      [700, 210, 300, 1], [300, 200, 140], [1260, 200, 140]],
  }),
  forge: stage('forge', 'Lava Forge XL', 'xl', {
    big: 1, s: ['#1a0505', '#8a1f0a'],
    th: { soil: ['#4a3a3a', '#1a1212'], top: '#ff7a2e', hi: '#ffd07a', pl: ['#6b4a3a', '#2e1c16'] },
    view: [0, 0, 2200, 1100], bz: [-250, -350, 2450, 1350], sp: [950, 1250, 700],
    p: [[850, 800, 500, 1], [150, 860, 500, 1], [1550, 860, 500, 1], [60, 680, 200], [1940, 680, 200],
      [420, 640, 220], [1560, 640, 220], [900, 620, 400], [250, 480, 200], [880, 440, 440, 1], [1750, 480, 200],
      [560, 330, 200], [1440, 330, 200], [1000, 230, 200]],
  }),
};

// Reference roster (`TY`): speed, jump, weight, damage scale.
const ROSTER = {
  blaze: { name: 'Blaze', sp: 3.4, jp: 11, w: 1.0, d: 1.0, body: { w: 32, h: 54 } },
  bruno: { name: 'Bruno', sp: 2.8, jp: 10, w: 1.3, d: 1.3, body: { w: 42, h: 56 } },
  zip: { name: 'Zip', sp: 4.2, jp: 12, w: 0.8, d: 0.8, body: { w: 26, h: 44 } },
  mystic: { name: 'Mystic', sp: 3.2, jp: 11, w: 0.9, d: 0.9, body: { w: 30, h: 62 } },
};

function fighter(id, r) {
  // Reference: `at` counts 16 -> 0 and the hit window is `at > 5 && at < 12`, i.e. elapsed
  // ticks 4..9 with `actionTick` 0 on the start tick (#29).
  const move = (base, aim) => ({
    startup: 4, active: 6, recovery: 6, cooldown: 22,
    hitboxes: [{
      from: 4, to: 9,
      x: aim === 'up' ? -36 : -6, // min corner relative to the feet-centre, facing right
      y: aim === 'up' ? 24 : aim === 'down' ? -46 : -14,
      w: 72, h: 76,
    }],
    damage: base * r.d,
    angle: aim === 'up' ? 81.5 : aim === 'down' ? 19.3 : 28.8, // degrees from +x toward +y
    baseKb: 4,
    kbScale: 0.13,
    hitstun: 0, // derived from knockback
    hitstop: 0, // derived from knockback
  });
  return {
    id,
    name: r.name,
    stats: {
      runAccel: 0.8, airAccel: 0.35,
      maxRun: r.sp * 2.2, airMaxSpeed: r.sp * 2.2,
      groundFriction: 0.8, airFriction: 0.97,
      gravity: 0.5, maxFall: 13, fastFallSpeed: 16,
      jumpVel: r.jp, doubleJumpVel: r.jp * 0.9,
      weight: r.w, damageScale: r.d,
    },
    body: r.body,
    moves: {
      forward: move(6, 'f'),
      up: move(5, 'u'),
      down: move(7, 'd'),
      special: {
        startup: 0, active: 0, recovery: 12, cooldown: 40,
        hitboxes: [],
        charge: { maxTicks: 60, scaleFromTicks: 8, speedBonus: 3, sizeBonus: 12, damageBonus: 1.7, kbBonus: 0.9 },
      },
    },
    projectile: {
      speed: id === 'mystic' ? 7 : 5.5,
      life: 80,
      size: id === 'mystic' ? 11 : 7,
      damage: 4 * r.d,
      kb: 0.7,
      angle: 21.8,
    },
  };
}

export const FIGHTERS = {
  blaze: fighter('blaze', ROSTER.blaze),
  bruno: fighter('bruno', ROSTER.bruno),
  zip: fighter('zip', ROSTER.zip),
  mystic: fighter('mystic', ROSTER.mystic),
};

export const ITEMS = {
  heal: { size: 14, weight: 28, heal: 30 },
  bat: { size: 16, weight: 18, uses: 6, damageMult: 2, kbMult: 1.5, heavy: false },
  hammer: { size: 18, weight: 18, uses: 3, damageMult: 2.6, kbMult: 2.1, heavy: true },
  blaster: {
    size: 15, weight: 18, magazine: 14, fireIntervalTicks: 11,
    projectile: { speed: 12, life: 45, size: 5, damage: 3, kb: 0.35, angle: 21.8 },
  },
  bomb: { size: 15, weight: 18, fuseTicks: 90, radius: 95, damage: 12, kb: 1.3, throwSpeedX: 6, throwSpeedY: 4, gravity: 0.4 },
};

export const TUNING = {
  stocks: 3,
  startHealth: 100,
  respawnInvulnTicks: 150,
  respawnDelayTicks: 90,
  countdownTicks: 180,
  maxJumps: 2,
  jumpBufferTicks: 6,
  lateJumpGrace: 6,
  attackBufferTicks: 6,
  fastFallAccel: 0.35,
  dropThroughTicks: 12,
  footHalfWidth: 8,
  damageScale: 1.4,
  kbBase: 4,
  kbPctScale: 0.13,
  kbDmgScale: 0.3,
  hitstunMax: 40,
  hitstunKbScale: 1.8,
  hitstopMax: 8,
  hitstopKbScale: 0.35,
  chargeMoveScale: 0.45,
  itemFirstSpawnTicks: 200,
  itemSpawnIntervalMin: 160,
  itemSpawnIntervalMax: 320,
  itemMaxCompact: 3,
  itemMaxXL: 6,
  itemLifetimeTicks: 1500,
  itemGravity: 0.3,
  itemMaxFall: 6,
  itemSpawnHeight: 300,
  itemPickupHalfW: 28,
  itemPickupHalfH: 34,
  explosionUpBias: 20,
  hardLandSpeed: 5,
};

export const ACTIONS = ['left', 'right', 'up', 'down', 'jump', 'attack', 'special', 'menu', 'mute', 'rematch'];

export const DEFAULT_KEYS = {
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  jump: ['KeyW', 'ArrowUp', 'Space'],
  attack: ['KeyF', 'Period'],
  special: ['KeyG', 'Slash'],
  menu: ['Escape'],
  mute: ['KeyM'],
  rematch: ['Enter'],
};

/** Xbox layout: movement on the stick or D-pad, A attack, X special, B jump. */
export const DEFAULT_PAD = {
  left: [{ kind: 'axis', index: 0, dir: -1 }, { kind: 'button', index: 14 }],
  right: [{ kind: 'axis', index: 0, dir: 1 }, { kind: 'button', index: 15 }],
  up: [{ kind: 'axis', index: 1, dir: -1 }, { kind: 'button', index: 12 }],
  down: [{ kind: 'axis', index: 1, dir: 1 }, { kind: 'button', index: 13 }],
  jump: [{ kind: 'button', index: 1 }],
  attack: [{ kind: 'button', index: 0 }],
  special: [{ kind: 'button', index: 2 }, { kind: 'button', index: 3 }],
  menu: [{ kind: 'button', index: 9 }],
  mute: [],
  rematch: [],
};
