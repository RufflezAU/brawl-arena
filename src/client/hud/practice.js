// Practice overlay: input history, attack stages, hitboxes, hurtboxes and blast
// boundaries. Everything is drawn from simulation state plus the same data
// modules the simulation collides with, so the boxes on screen are the boxes the
// simulation tests (see attackStage.js for the conventions).
//
// Line style carries the meaning as well as colour:
//   hurtbox  — solid outline, label "HURT"
//   hitbox   — filled + hatched, label "HIT"
//   blast    — long dash, label "BLAST"
//   invuln   — dotted outline, label "INV"

import { UI, drawText, hatchPattern, num, roundRect } from './theme.js';
import { pixelsPerUnit, worldToScreen } from './projection.js';
import {
  activeHitboxes,
  artHeight,
  blastRect,
  hitboxRect,
  hurtboxCentre,
  hurtboxRect,
  projectileBodyRect,
  projectileReach,
  resolveMove,
  stageOf,
} from './attackStage.js';

const HISTORY_TICKS = 64;
const TICK_W = 4;

export function createInputHistory(capacity = 240) {
  const frames = new Array(capacity).fill(null);
  let head = 0;
  let count = 0;
  return {
    push(frame) {
      frames[head] = frame ? { ...frame } : null;
      head = (head + 1) % capacity;
      if (count < capacity) count++;
    },
    /** Oldest → newest, at most `limit` entries. */
    recent(limit = HISTORY_TICKS) {
      const out = [];
      const n = Math.min(limit, count);
      for (let i = n; i > 0; i--) {
        out.push(frames[(head - i + capacity * 2) % capacity]);
      }
      return out;
    },
    clear() {
      frames.fill(null);
      head = 0;
      count = 0;
    },
    get size() {
      return count;
    },
  };
}

function screenRect(rect, world, vw, vh) {
  const a = worldToScreen(rect, world.left, world.top, vw, vh);
  const b = worldToScreen(rect, world.right, world.bottom, vw, vh);
  return { x: Math.min(a.sx, b.sx), y: Math.min(a.sy, b.sy), w: Math.abs(b.sx - a.sx), h: Math.abs(b.sy - a.sy) };
}

function label(ctx, str, x, y, color) {
  drawText(ctx, str, x, y, { size: 10, weight: 800, color, strokeWidth: 3, baseline: 'top' });
}

export function drawBlastBounds(ctx, env) {
  const { rect, vw, vh, stage } = env;
  const blast = blastRect(stage);
  if (!blast) return;
  const color = UI.warn;
  ctx.save();
  ctx.setLineDash([10, 6]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = color;
  const lines = [
    { x1: blast.left, y1: blast.bottom, x2: blast.left, y2: blast.top, tag: 'BLAST ←', vertical: true },
    { x1: blast.right, y1: blast.bottom, x2: blast.right, y2: blast.top, tag: 'BLAST →', vertical: true },
    { x1: blast.left, y1: blast.top, x2: blast.right, y2: blast.top, tag: 'BLAST ↑', vertical: false },
    { x1: blast.left, y1: blast.bottom, x2: blast.right, y2: blast.bottom, tag: 'BLAST ↓', vertical: false },
  ];
  for (const ln of lines) {
    const a = worldToScreen(rect, ln.x1, ln.y1, vw, vh);
    const b = worldToScreen(rect, ln.x2, ln.y2, vw, vh);
    const x1 = Math.max(-4, Math.min(vw + 4, a.sx));
    const x2 = Math.max(-4, Math.min(vw + 4, b.sx));
    const y1 = Math.max(-4, Math.min(vh + 4, a.sy));
    const y2 = Math.max(-4, Math.min(vh + 4, b.sy));
    if ((ln.vertical && (x1 <= -4 || x1 >= vw + 4)) || (!ln.vertical && (y1 <= -4 || y1 >= vh + 4))) {
      // Line is off-screen: draw an edge strip so the boundary is still locatable.
      if (ln.vertical) {
        const ex = ln.x1 < rect.left ? 3 : vw - 3;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.moveTo(ex, 0);
        ctx.lineTo(ex, vh);
        ctx.stroke();
        ctx.setLineDash([10, 6]);
        label(ctx, ln.tag, ex < vw / 2 ? 6 : vw - 52, 6, color);
      } else {
        const ey = ln.y1 < rect.bottom ? vh - 3 : 3;
        ctx.setLineDash([3, 5]);
        ctx.beginPath();
        ctx.moveTo(0, ey);
        ctx.lineTo(vw, ey);
        ctx.stroke();
        ctx.setLineDash([10, 6]);
        label(ctx, ln.tag, vw / 2 - 24, ey < vh / 2 ? 6 : vh - 18, color);
      }
      continue;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    label(ctx, ln.tag, ln.vertical ? (x1 < vw / 2 ? x1 + 5 : x1 - 48) : vw / 2 - 24, ln.vertical ? vh / 2 : (y1 < vh / 2 ? y1 + 5 : y1 - 16), color);
  }
  ctx.restore();
}

export function drawBoxes(ctx, env) {
  const { rect, vw, vh, view, fighters } = env;
  const slots = (view && view.slots) || [];
  const hatch = hatchPattern(ctx, 'rgba(255,255,255,0.45)');
  const anyProjectile = ((view && view.projectiles) || []).length > 0;
  for (const slot of slots) {
    if (!slot || slot.eliminated) continue;
    const fighter = fighters[slot.fighterId] || null;
    const pos = worldToScreen(rect, slot.x, slot.y, vw, vh);
    if (pos.sx < -200 || pos.sx > vw + 200 || pos.sy < -200 || pos.sy > vh + 200) continue;
    const invuln = slot.invuln != null ? !!slot.invuln : num(slot.invulnTicks, 0) > 0;

    // Hurtbox — solid, or dotted while invulnerable.
    if (fighter) {
      const world = hurtboxRect(fighter, slot);
      const r = screenRect(rect, world, vw, vh);
      ctx.save();
      ctx.lineWidth = 2;
      if (invuln) {
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = UI.info;
      } else {
        ctx.strokeStyle = UI.ok;
      }
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      label(ctx, invuln ? 'INV' : 'HURT', r.x, r.y - 12, invuln ? UI.info : UI.ok);

      // Drop-through in progress: every platform is one-way, so this is the tick
      // a fighter falls through the floor it is standing on.
      if (num(slot.dropTicks, 0) > 0) {
        label(ctx, 'DROP', r.x, r.y + r.h + 2, UI.warn);
      }

      // The point the hit test actually uses: a melee hitbox must contain this
      // centre, so a box that merely overlaps the hurtbox edge is not a hit.
      const c = worldToScreen(rect, hurtboxCentre(fighter, slot).x, hurtboxCentre(fighter, slot).y, vw, vh);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c.sx, c.sy, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = UI.outline;
      ctx.stroke();
      ctx.restore();

      // The box a projectile is tested against, drawn only while one is flying.
      if (anyProjectile) {
        const pr = screenRect(rect, projectileBodyRect(fighter, slot), vw, vh);
        ctx.save();
        ctx.setLineDash([5, 3]);
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = UI.info;
        ctx.strokeRect(pr.x, pr.y, pr.w, pr.h);
        ctx.restore();
      }
    }

    // Hitboxes — filled + hatched, only while their tick window is open.
    const move = resolveMove(fighter, slot);
    if (!move) continue;
    const tick = slot.actionTick | 0;
    const boxes = activeHitboxes(move, tick);
    for (const hb of boxes) {
      const r = screenRect(rect, hitboxRect(slot, hb), vw, vh);
      ctx.save();
      ctx.fillStyle = 'rgba(255,90,78,0.28)';
      ctx.fillRect(r.x, r.y, r.w, r.h);
      if (hatch) {
        ctx.fillStyle = hatch;
        ctx.fillRect(r.x, r.y, r.w, r.h);
      }
      ctx.lineWidth = 2;
      ctx.strokeStyle = UI.danger;
      ctx.strokeRect(r.x, r.y, r.w, r.h);
      ctx.restore();
      label(ctx, 'HIT', r.x, r.y - 12, UI.danger);
    }
  }
}

export function drawAttackStages(ctx, env) {
  const { rect, vw, vh, view, fighters } = env;
  const slots = (view && view.slots) || [];
  for (const slot of slots) {
    if (!slot || slot.eliminated) continue;
    const fighter = fighters[slot.fighterId] || null;
    const move = resolveMove(fighter, slot);
    if (!move) continue;
    const info = stageOf(move, slot.actionTick, slot.actionTotal);
    if (!info) continue;
    // The simulation's own stage label wins when it disagrees with the tick maths.
    const stageName = typeof slot.actionStage === 'string' && slot.actionStage ? slot.actionStage : info.stage;
    const pos = worldToScreen(rect, slot.x, slot.y, vw, vh);
    const head = worldToScreen(rect, slot.x, slot.y + artHeight(fighter) + 44, vw, vh);
    const barW = Math.min(150, Math.max(72, info.total * 5));
    const barH = 12;
    const x = Math.round(pos.sx - barW / 2);
    const y = Math.round(head.sy);
    const segs = [
      { key: 'startup', n: info.startup, ch: 'S', color: UI.warn },
      { key: 'active', n: info.active, ch: 'A', color: UI.danger },
      { key: 'recovery', n: info.recovery, ch: 'R', color: UI.info },
    ];
    ctx.save();
    roundRect(ctx, x - 3, y - 3, barW + 6, barH + 6, 4);
    ctx.fillStyle = UI.plate;
    ctx.fill();
    let cx = x;
    for (const seg of segs) {
      if (seg.n <= 0) continue;
      const w = (seg.n / info.total) * barW;
      const on = stageName === seg.key;
      ctx.fillStyle = on ? seg.color : 'rgba(255,255,255,0.10)';
      ctx.fillRect(cx, y, w - 1, barH);
      ctx.lineWidth = 1;
      ctx.strokeStyle = on ? '#ffffff' : UI.line;
      ctx.strokeRect(cx + 0.5, y + 0.5, Math.max(1, w - 2), barH - 1);
      if (w >= 11) {
        drawText(ctx, seg.ch, cx + w / 2, y + barH / 2 + 0.5, {
          size: 9, weight: 900, align: 'center', baseline: 'middle',
          color: on ? '#0b0d1a' : UI.ink, strokeWidth: 0,
        });
      }
      cx += w;
    }
    // Current-tick cursor.
    const cur = x + ((info.t + 0.5) / info.total) * barW;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(Math.round(cur) - 1, y - 4, 2, barH + 8);
    ctx.restore();
    drawText(ctx, `${stageName.toUpperCase()} ${info.t + 1}/${info.total}`, x + barW + 6, y + barH - 1, {
      size: 10, weight: 800, color: UI.ink, strokeWidth: 3,
    });
  }
}

/** Projectile hit volumes and bomb blast radii, sized from the sim data. */
export function drawProjectiles(ctx, env) {
  const { rect, vw, vh, view, fighters, items } = env;
  const slots = (view && view.slots) || [];
  const ppu = pixelsPerUnit(rect, vw, vh);
  // The projectile test uses the target's `bodyVsProjectile`; every fighter
  // currently shares one box, so one reach rect per projectile is exact. If the
  // roster ever diverges, fall back to the widest box.
  let bodyW = 0;
  let bodyH = 0;
  for (const f of Object.values(fighters)) {
    const b = (f && f.bodyVsProjectile) || null;
    if (!b) continue;
    bodyW = Math.max(bodyW, num(b.w, 32));
    bodyH = Math.max(bodyH, num(b.h, 52));
  }
  if (!bodyW) bodyW = 32;
  if (!bodyH) bodyH = 52;
  for (const p of (view && view.projectiles) || []) {
    if (!p) continue;
    const owner = slots.find((s) => s && s.slot === p.owner) || null;
    const fighter = owner ? fighters[owner.fighterId] : null;
    const item = p.kind && items ? items[p.kind] : null;
    const r = num(p.r ?? p.size, num(item && item.projectile && item.projectile.size, num(fighter && fighter.projectile && fighter.projectile.size, 6)));
    const c = worldToScreen(rect, num(p.x), num(p.y), vw, vh);
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(c.sx, c.sy, Math.max(2, r * ppu.x), Math.max(2, r * ppu.y), 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,90,78,0.25)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = UI.danger;
    ctx.stroke();
    ctx.restore();
    // Reach: a target is hit when its projectile-body centre lies inside this rect.
    const reach = screenRect(rect, projectileReach(num(p.x), num(p.y), r, bodyW, bodyH), vw, vh);
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = UI.danger;
    ctx.strokeRect(reach.x, reach.y, reach.w, reach.h);
    ctx.restore();
    label(ctx, 'PROJ', c.sx + 4, c.sy - 16, UI.danger);
  }
  for (const it of (view && view.items) || []) {
    if (!it || it.kind !== 'bomb') continue;
    // Only a live fuse can detonate, so only then is the blast radius meaningful.
    if (it.state !== 'fuse' && it.fuseTicks == null) continue;
    const radius = num(items && items.bomb && items.bomb.blastRadius, 95);
    const c = worldToScreen(rect, num(it.x), num(it.y), vw, vh);
    ctx.save();
    ctx.setLineDash([6, 4]);
    ctx.lineWidth = 2;
    ctx.strokeStyle = UI.warn;
    ctx.beginPath();
    ctx.ellipse(c.sx, c.sy, Math.max(2, radius * ppu.x), Math.max(2, radius * ppu.y), 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    const fuse = it.fuseTicks != null ? ` · fuse ${it.fuseTicks}` : '';
    label(ctx, `BOMB R${fuse}`, c.sx + 4, c.sy - 16, UI.warn);
  }
}

const ROWS = [
  { key: 'move', name: 'MOVE' },
  { key: 'jump', name: 'JUMP' },
  { key: 'attack', name: 'ATK' },
  { key: 'special', name: 'SPC' },
];

/** Input-history plate. `history` is a createInputHistory() ring. */
export function drawInputHistory(ctx, env, history, anchor) {
  const frames = history.recent(HISTORY_TICKS);
  const labelW = 40;
  const rowH = 13;
  const w = labelW + HISTORY_TICKS * TICK_W + 8;
  const h = ROWS.length * rowH + 22;
  const x = anchor.x;
  const y = anchor.y;
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = UI.plate;
  ctx.fill();
  ctx.strokeStyle = UI.line;
  ctx.lineWidth = 1;
  ctx.stroke();
  drawText(ctx, 'INPUT HISTORY  (newest →)', x + 8, y + 13, { size: 10, weight: 800, color: UI.dim, strokeWidth: 0 });
  const ox = x + labelW;
  const oy = y + 18;
  // Newest tick at the right edge.
  const start = HISTORY_TICKS - frames.length;
  for (let r = 0; r < ROWS.length; r++) {
    const row = ROWS[r];
    const ry = oy + r * rowH;
    drawText(ctx, row.name, x + 8, ry + rowH - 3, { size: 9, weight: 800, color: UI.ink, strokeWidth: 0 });
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(ox, ry + 2, HISTORY_TICKS * TICK_W, rowH - 4);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (!f) continue;
      const fx = ox + (start + i) * TICK_W;
      if (row.key === 'move') {
        const mx = f.mx || 0;
        const my = f.my || 0;
        const mid = ry + rowH / 2;
        if (mx > 0.3) ctx.fillRect(fx, mid, TICK_W - 1, rowH / 2 - 2);
        else if (mx < -0.3) ctx.fillRect(fx, ry + 2, TICK_W - 1, rowH / 2 - 2);
        if (my > 0.3) {
          ctx.fillStyle = UI.info;
          ctx.fillRect(fx, ry + 2, TICK_W - 1, 3);
          ctx.fillStyle = UI.ink;
        } else if (my < -0.3) {
          ctx.fillStyle = UI.warn;
          ctx.fillRect(fx, ry + rowH - 5, TICK_W - 1, 3);
          ctx.fillStyle = UI.ink;
        }
        continue;
      }
      const held = !!f[row.key];
      const pressed = !!f[`${row.key}Pressed`];
      if (!held && !pressed) continue;
      const top = pressed ? ry + 1 : ry + 3;
      const bh = pressed ? rowH - 2 : rowH - 6;
      ctx.fillStyle = pressed ? UI.accent : 'rgba(242,243,250,0.78)';
      ctx.fillRect(fx, top, TICK_W - 1, bh);
    }
  }
  ctx.restore();
  return { x, y, w, h };
}

export function practiceLegend(ctx, x, y) {
  drawText(ctx, 'S startup · A active · R recovery · solid = hurtbox · hatched = hitbox · dashed = blast', x, y, {
    size: 10, weight: 700, color: UI.dim, strokeWidth: 3,
  });
  drawText(ctx, 'a hit lands when the target hurtbox centre (dot) is inside the hitbox / reach rect', x, y + 13, {
    size: 10, weight: 700, color: UI.dim, strokeWidth: 3,
  });
  // Every platform is one-way (#107), so Down on the main floor is a real drop.
  drawText(ctx, 'amber in MOVE = Down: drops through ANY platform, including the main floor, and fast-falls in the air', x, y + 26, {
    size: 10, weight: 700, color: UI.warn, strokeWidth: 3,
  });
  // ...except while a down-aimed attack owns the grounded Down press (#127).
  drawText(ctx, 'Down + Attack on the ground is the down sweep and owns that press — Down drops again once the swing is over', x, y + 39, {
    size: 10, weight: 700, color: UI.warn, strokeWidth: 3,
  });
}
