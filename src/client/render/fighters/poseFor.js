// Simulation fighter state -> rig pose.
//
// The action vocabulary is `simcore`'s (#27): idle, run, jump, fall, fastfall,
// attack_forward, attack_up, attack_down, special_charge, special_release,
// item_fire, item_throw, hitstun, respawn, out. Looser spellings are accepted so
// menus and previews can synthesise a state without knowing the sim's names.

const ALIASES = {
  idle: 'idle',
  stand: 'idle',
  run: 'run',
  walk: 'run',
  dash: 'run',
  jump: 'jump',
  rise: 'jump',
  fall: 'fall',
  fastfall: 'fastfall',
  fast_fall: 'fastfall',
  land: 'land',
  forward: 'attack_forward',
  attackforward: 'attack_forward',
  attackf: 'attack_forward',
  f: 'attack_forward',
  up: 'attack_up',
  attackup: 'attack_up',
  attacku: 'attack_up',
  u: 'attack_up',
  down: 'attack_down',
  attackdown: 'attack_down',
  attackd: 'attack_down',
  d: 'attack_down',
  attack: 'attack',
  special: 'special',
  charge: 'special_charge',
  specialcharge: 'special_charge',
  release: 'special_release',
  specialrelease: 'special_release',
  shoot: 'special_release',
  itemfire: 'item_fire',
  fire: 'item_fire',
  gun: 'item_fire',
  itemthrow: 'item_throw',
  throw: 'item_throw',
  bomb: 'item_throw',
  hit: 'hitstun',
  stun: 'hitstun',
  hitstun: 'hitstun',
  launch: 'launch',
  tumble: 'launch',
  knockback: 'launch',
  respawn: 'respawn',
  spawn: 'respawn',
  out: 'out',
  dead: 'out',
  eliminated: 'out',
  ko: 'out',
  victory: 'victory',
  win: 'victory',
  defeat: 'defeat',
  lose: 'defeat',
};

const AIM = { f: 'forward', u: 'up', d: 'down', forward: 'forward', up: 'up', down: 'down' };

function normalise(action) {
  if (!action) return 'idle';
  const key = String(action).toLowerCase().replace(/[^a-z_]/g, '');
  return ALIASES[key] || ALIASES[key.replace(/_/g, '')] || 'idle';
}

function aimOf(f) {
  const raw = f.aim || f.attackDir || f.move || 'f';
  return AIM[String(raw).toLowerCase()] || 'forward';
}

/**
 * @param {object} f simulation slot (or view slot) — reads action, actionTick,
 *   actionTotal, actionStage, aim, move, attackKind, charge01, facing, onGround,
 *   vx, vy, heldItem, invulnTicks, hitstunTicks, respawnTicks, eliminated
 * @returns {{pose:string, t:number, extras:object}} `t` is 0..1 through the action
 */
export function poseFor(f) {
  if (!f) return { pose: 'idle', t: 0, extras: {} };
  let pose = normalise(f.action);
  const total = f.actionTotal > 0 ? f.actionTotal : 0;
  const tick = f.actionTick > 0 ? f.actionTick : 0;
  const t = total > 0 ? Math.min(1, tick / total) : 0;
  const onGround = f.onGround !== false;
  const vx = f.vx || 0;
  const vy = f.vy || 0;

  if (pose === 'attack') pose = 'attack_' + aimOf(f);
  if (pose === 'special') pose = (f.charge01 || 0) > 0 ? 'special_charge' : 'special_release';
  if (pose === 'hitstun') {
    // a launched fighter tumbles; a grounded one flinches
    const fast = Math.hypot(vx, vy) > 110;
    if (!onGround || fast) pose = 'launch';
  }
  if (pose === 'idle') {
    if (!onGround) pose = vy > 0 ? 'jump' : 'fall';
    else if (Math.abs(vx) > 40) pose = 'run';
  }
  if (f.eliminated || f.spectator) pose = 'out';
  if (pose === 'special_charge' && !(f.charge01 > 0)) pose = 'special_release';

  const extras = {
    tick,
    total,
    stage: f.actionStage || null,
    ticks: { tick, total },
    charge01: f.charge01 || 0,
    facing: f.facing < 0 ? -1 : 1,
    onGround,
    vx,
    vy,
    attackKind: f.attackKind || null,
    heldItem: f.heldItem || null,
    item: f.heldItem || (f.attackKind && f.attackKind !== 'unarmed' ? f.attackKind : null),
    invuln: !!(f.invuln || f.invulnTicks > 0),
    flash: f.hitFlash || f.flash || 0,
    hidden: f.respawnTicks > 0,
  };
  if (pose === 'special_charge') return { pose, t: extras.charge01, extras };
  return { pose, t, extras };
}
