// verify-sim: data fidelity probe. Parses the reference STG/TY tables out of
// Brawl_Arena_Online.html and compares them with src/sim/data/**.
// Run: node scratch/verify-sim/probe-data.mjs
import { readFileSync } from 'node:fs';
import { FIGHTERS } from '../../src/sim/data/fighters.js';
import { STAGES, STAGE_IDS } from '../../src/sim/data/stages.js';
import { ITEMS } from '../../src/sim/data/items.js';

const html = readFileSync(new URL('../../Brawl_Arena_Online.html', import.meta.url), 'utf8');
const stgSrc = html.slice(html.indexOf('const STG=['), html.indexOf('STG.forEach'));
const STG = new Function(`${stgSrc}; return STG;`)();
const tySrc = html.slice(html.indexOf('const TY=['), html.indexOf('const PAL='));
const TY = new Function(`${tySrc}; return TY;`)();

const REF_TO_ID = ['plains', 'towers', 'isles', 'citadel', 'neon', 'crystal', 'forge'];
let problems = 0;
const bad = (m) => { problems++; console.log('MISMATCH ' + m); };

// ---------- stage layout ----------
for (let si = 0; si < STG.length; si++) {
  const ref = STG[si];
  const id = REF_TO_ID[si];
  const st = STAGES[id];
  if (!st) { bad(`${id}: missing`); continue; }
  if (st.platforms.length !== ref.p.length) bad(`${id}: platform count ${st.platforms.length} vs ref ${ref.p.length}`);
  ref.p.forEach((p, i) => {
    const d = st.platforms[i];
    if (!d) return;
    const top = d.y + d.h;
    if (d.x !== p[0]) bad(`${id} p${i}: x ${d.x} vs ref ${p[0]}`);
    if (d.w !== p[2]) bad(`${id} p${i}: w ${d.w} vs ref ${p[2]}`);
    if (Math.abs(top - -p[1]) > 1e-9) bad(`${id} p${i}: top ${top} vs ref ${-p[1]}`);
    const refSolid = i === 0 || p[3] === 1;
    // The reference has no solid collision at all (`ground()` only lands from above), so a
    // solid flag is always a deviation from it; report the choice without failing on it.
    if (d.oneWay === refSolid) console.log(`NOTE ${id} p${i}: oneWay=${d.oneWay} (reference draws this as a ground body and has no solid collision)`);
  });
  const bz = ref.bz || [-150, -260, 1110, 720];
  const exp = { left: bz[0], right: bz[2], top: -bz[1], bottom: -bz[3] };
  for (const k of Object.keys(exp)) if (st.blast[k] !== exp[k]) bad(`${id}: blast.${k} ${st.blast[k]} vs ref ${exp[k]}`);
  const sp = ref.sp || [260, 700, 40];
  st.spawns.forEach((s, i) => {
    if (s.x < sp[0] || s.x > sp[1]) bad(`${id} spawn${i}: x ${s.x} outside ref region [${sp[0]},${sp[1]}]`);
    if (s.y !== -sp[2]) bad(`${id} spawn${i}: y ${s.y} vs ref ${-sp[2]}`);
  });
  const v = ref.view || [0, 0, 960, 540];
  const ev = { minX: v[0], maxX: v[2], minY: -v[3], maxY: -v[1] };
  for (const k of Object.keys(ev)) if (st.view[k] !== ev[k]) bad(`${id}: view.${k} ${st.view[k]} vs ref ${ev[k]}`);
}

// ---------- solid bodies vs bodies standing on platforms beneath them ----------
// data marks ref-flagged "ground bodies" as solid (oneWay:false). A fighter standing on any
// platform whose top is under a solid rect, with x overlapping, needs 76px of clearance
// (ref hurt volume height) or it is embedded in the solid.
const BODY_H = 76, FOOT = 8;
for (const id of STAGE_IDS) {
  const st = STAGES[id];
  const solids = st.platforms.filter((p) => !p.oneWay);
  for (const under of st.platforms) {
    const top = under.y + under.h;
    for (const s of solids) {
      if (s === under) continue;
      const xo = Math.min(under.x + under.w + FOOT, s.x + s.w) - Math.max(under.x - FOOT, s.x);
      if (xo <= 0) continue;
      const sBottom = s.y, sTop = s.y + s.h;
      // the standing body occupies [top, top + BODY_H]; does the solid rect intersect it?
      if (sBottom >= top + BODY_H) continue;      // solid clears the head
      if (sTop <= top) continue;                  // solid is entirely below the surface
      const clearance = sBottom - top;
      console.log(`EMBED ${id}: standing on ${under.id} (top ${top}) x-overlap ${xo.toFixed(0)}px with solid ${s.id} [y ${sBottom}..${sTop}] -> body ${BODY_H}px vs clearance ${clearance.toFixed(0)}px`);
      problems++;
    }
  }
}

// ---------- fighter stats ----------
const REF_F = { blaze: 0, bruno: 1, zip: 2, mystic: 3 };
for (const [id, ti] of Object.entries(REF_F)) {
  const t = TY[ti], f = FIGHTERS[id];
  const exp = {
    maxRun: t.sp * 2.2, jumpVel: t.jp, doubleJumpVel: t.jp * 0.9, weight: t.w, damageScale: t.d,
    runAccel: 0.8, airAccel: 0.35, groundFriction: 0.8, airFriction: 0.97,
    gravity: 0.5, maxFallSpeed: 13, fastFallAccel: 0.35, chargeMoveScale: 0.45,
  };
  for (const [k, v] of Object.entries(exp)) {
    if (Math.abs(f.stats[k] - v) > 1e-9) bad(`${id}.stats.${k} ${f.stats[k]} vs ref ${v}`);
  }
  if (f.stats.groundFriction === undefined) bad(`${id}.stats.groundFriction missing (simcore #29 reads it; ref ground friction is 0.97)`);
  if (f.stats.airFriction === undefined) bad(`${id}.stats.airFriction missing (simcore #29 reads it; ref air friction is 0.8)`);
  for (const m of ['forward', 'up', 'down']) {
    const mv = f.moves[m];
    const span = mv.hitboxes.reduce((a, h) => a + (h.to - h.from), 0);
    if (span !== mv.active) bad(`${id}.${m}: hitbox window ${mv.hitboxes[0].from}..${mv.hitboxes[0].to} spans ${span} ticks but active=${mv.active}`);
    if (mv.hitboxes[0].from !== mv.startup) bad(`${id}.${m}: hitbox window starts at ${mv.hitboxes[0].from} but startup=${mv.startup} (coordinator #45 requires [startup, startup+active))`);
    const total = mv.startup + mv.active + mv.recovery;
    // coordinator #45: Blaze and Mystic keep the reference 4/6/6 (at = 16); Bruno and Zip
    // are an intentional documented deviation, so only their invariant is checked.
    if ((id === 'blaze' || id === 'mystic') && total !== 16) bad(`${id}.${m}: startup+active+recovery=${total}, reference at=16`);
    if (id === 'bruno' || id === 'zip') console.log(`TUNED ${id}.${m}: ${mv.startup}/${mv.active}/${mv.recovery} = ${total} ticks (reference 4/6/6 = 16)`);
  }
}

console.log(problems ? `\n${problems} problem(s)` : '\nno problems');
