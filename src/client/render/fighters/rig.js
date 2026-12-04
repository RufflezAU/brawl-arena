// Articulated fighter rig: joint tree, shared geometry, pose application and the
// small amount of live state that makes motion read (run phase, tumble, trailing
// chains, landing squash, blink).
import * as THREE from 'three';
import { merge, shared } from './geo.js';
import { createFighterMaterial, setLightFacing } from './shading.js';
import { samplePose, mixPose, ease, sampleRelease, RELEASE_SECONDS } from './poses.js';
import { artSize } from './timing.js';

const _a = new THREE.Vector3();

export class Rig {
  constructor(def) {
    this.def = def;
    this.material = createFighterMaterial();
    this.root = new THREE.Group();
    this.root.name = 'fighter:' + def.id;
    // pivot: facing + squash about the feet. spinNode/inner: tumble about the body
    // centre so a launched fighter rotates around its middle, not its ankles.
    this.pivot = new THREE.Group();
    this.spinNode = new THREE.Group();
    this.inner = new THREE.Group();
    this.root.add(this.pivot);
    this.pivot.add(this.spinNode);
    this.spinNode.add(this.inner);
    this.j = {};
    this.meshes = [];
    this.chains = [];
    this.eyes = null;
    this.itemNodes = null;
    this.facing = 1;
    this.time = def.phase || 0;
    this.runPhase = 0;
    this.spin = 0;
    this.vel = new THREE.Vector3();
    this.last = new THREE.Vector3();
    this.hasLast = false;
    this.landT = 9;
    this.riseT = 9;
    this.wasGround = true;
    this.blinkAt = 2 + (def.phase || 0);
    this.blinkT = 0;
    this.overlay = null;
    this.prevCharge = 0;
    this.pose = 'idle';
    this.t = 0;
    this.extras = {};
    this.current = null;
    this.from = null;
    this.blendT = 1;
    this.blendDur = 0;
    this._lastDt = 1 / 60;
    this._updated = false;
    this.buildSkeleton(def.dims);
    def.build(this);
    this.buildHeldItems();
    this.scaleToBody();
    this.applyPose(0);
  }

  // ---- construction -------------------------------------------------------

  joint(name, parent, x, y, z) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x, y, z);
    parent.add(g);
    this.j[name] = g;
    return g;
  }

  buildSkeleton(d) {
    const j = (n, p, x, y, z) => this.joint(n, p, x, y, z);
    j('hips', this.inner, 0, d.thigh + d.shin + d.footH, 0);
    j('torso', this.j.hips, 0, 0, 0).rotation.order = 'YZX';
    j('head', this.j.torso, 0, d.torsoH, 0).rotation.order = 'YZX';
    for (const s of ['F', 'B']) {
      const z = s === 'F' ? d.shoulderZ : -d.shoulderZ;
      j('arm' + s, this.j.torso, d.shoulderX, d.shoulderY, z);
      j('fore' + s, this.j['arm' + s], 0, -d.armLen, 0);
      j('hand' + s, this.j['fore' + s], 0, -d.foreLen, 0);
      const lz = s === 'F' ? d.legZ : -d.legZ;
      j('leg' + s, this.j.hips, d.hipX, 0, lz);
      j('shin' + s, this.j['leg' + s], 0, -d.thigh, 0);
      j('foot' + s, this.j['shin' + s], 0, -d.shin, 0);
    }
    this.spinNode.position.y = d.centreY;
    this.inner.position.y = -d.centreY;
  }

  /** Attach one rigid part to a joint. Geometry is built once per fighter and shared. */
  part(jointName, key, build) {
    const geo = shared(this.def.id + ':' + key, () => merge(build()));
    const m = new THREE.Mesh(geo, this.material);
    m.name = key;
    this.j[jointName].add(m);
    this.meshes.push(m);
    return m;
  }

  /** Same, but parented to an arbitrary node (accessories, chains, props). */
  mesh(parent, key, build) {
    const geo = shared(this.def.id + ':' + key, () => merge(build()));
    const m = new THREE.Mesh(geo, this.material);
    m.name = key;
    parent.add(m);
    this.meshes.push(m);
    return m;
  }

  /**
   * A trailing chain (scarf, headband tails): segments follow the anchor with
   * verlet integration, so it streams behind motion and settles when idle.
   */
  chain(opts) {
    const { joint, offset, count, segLen, build } = opts;
    const holder = new THREE.Group();
    this.pivot.add(holder);
    const nodes = [];
    const meshes = [];
    for (let i = 0; i < count; i++) {
      nodes.push({ x: -i * segLen, y: 0, px: -i * segLen, py: 0 });
      meshes.push(this.mesh(holder, opts.key + i, () => build(i, count)));
      meshes[i].userData.chain = true;
    }
    const c = { joint, offset, segLen, count, nodes, meshes, holder, init: false };
    this.chains.push(c);
    return c;
  }

  buildHeldItems() {
    const g = new THREE.Group();
    g.name = 'heldItem';
    this.j.handF.add(g);
    const add = (name, build) => {
      const geo = shared('item:' + name, () => merge(build()));
      const m = new THREE.Mesh(geo, this.material);
      m.name = name;
      m.visible = false;
      g.add(m);
      this.meshes.push(m);
      return m;
    };
    this.itemNodes = {
      bat: add('bat', () => this.def.items.bat()),
      hammer: add('hammer', () => this.def.items.hammer()),
      blaster: add('blaster', () => this.def.items.blaster()),
      bomb: add('bomb', () => this.def.items.bomb()),
    };
    this.itemHolder = g;
  }

  /**
   * Scale the whole rig so its drawn silhouette — identity feature included — is
   * `FIGHTERS[id].art.h` tall with the feet on the origin.
   */
  scaleToBody() {
    const art = artSize(this.def.id);
    this.apply(this.def.poses.idle);
    this.root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const m of this.meshes) {
      if (!m.visible || m.userData.chain) continue;
      box.expandByObject(m);
    }
    const h = box.max.y - Math.min(0, box.min.y);
    const s = h > 0 ? art.h / h : 1;
    this.root.scale.setScalar(s);
    this.scale = s;
    this.measured = { h, w: box.max.x - box.min.x };
  }

  // ---- public controls ----------------------------------------------------

  setTint(hex) {
    this.material.uniforms.uTint.value.set(hex);
  }

  setPose(pose, t, opts) {
    const o = opts || {};
    if (pose !== this.pose) {
      this.from = this.current;
      this.blendDur = o.blend != null ? o.blend : this.def.blendFor(pose, this.pose);
      this.blendT = 0;
      this.pose = pose;
      if (pose !== 'launch') this.spin = 0;
    }
    this.t = t || 0;
    this.extras = o;
    const dt = this._updated ? this._lastDt : 1 / 60;
    this._updated = false;
    this.applyPose(dt);
  }

  update(dt) {
    if (!(dt > 0)) return;
    const step = Math.min(dt, 1 / 20);
    this.time += step;
    this._lastDt = step;
    this._updated = true;
    // velocity from the rig's own motion in the world
    const p = this.root.position;
    if (this.hasLast) {
      this.vel.set((p.x - this.last.x) / step, (p.y - this.last.y) / step, 0);
      const v = this.vel;
      if (!(Math.abs(v.x) < 4000)) v.x = 0;
      if (!(Math.abs(v.y) < 4000)) v.y = 0;
    }
    this.last.copy(p);
    this.hasLast = true;
    const speed = Math.abs(this.vel.x);
    if (this.pose === 'run') this.runPhase += (speed * step * this.def.runRate) / this.scale;
    if (this.pose === 'launch') {
      const sp = Math.hypot(this.vel.x, this.vel.y);
      const dir = -Math.sign(this.vel.x * this.facing) || 1;
      this.spin += dir * Math.min(1, sp / 12) * 15 * step;
    }
    // blink
    this.blinkT -= step;
    if (this.blinkT <= 0) {
      if (this.blinkAt <= 0) {
        this.blinkT = 0.09;
        this.blinkAt = 2.2 + ((this.time * 7.3) % 3.1);
      } else {
        this.blinkAt -= step;
        this.blinkT = 0;
      }
    }
    this.applyPose(step);
    this.updateChains(step);
    const u = this.material.uniforms;
    u.uTime.value = this.time;
    u.uFlash.value = Math.max(0, Math.min(1, this.extras.flash || 0));
    u.uGhost.value = this.extras.invuln ? 1 : 0;
    if (this.def.dynamics) this.def.dynamics(this, step, this.time);
  }

  dispose() {
    if (this.root.parent) this.root.parent.remove(this.root);
    this.material.dispose();
    this.meshes.length = 0;
    this.chains.length = 0;
    this.itemNodes = null;
  }

  // ---- internals ----------------------------------------------------------

  applyPose(dt) {
    const x = this.extras;
    this.facing = x.facing < 0 ? -1 : 1;
    setLightFacing(this.material, this.facing);
    let c = samplePose(this.def, this, this.pose, this.t, x);
    if (this.from && this.blendT < this.blendDur) {
      this.blendT += dt;
      const k = ease.out(Math.max(0, Math.min(1, this.blendT / this.blendDur)));
      c = mixPose(this.from, c, k);
    } else {
      this.from = null;
    }
    // Special throw: the sim gives the release no frames of its own, so the rig
    // plays it from its own clock, triggered by the action or by the charge ending.
    const charge = x.charge01 || 0;
    if ((this.pose === 'special_release' && !this.overlay) || (this.prevCharge > 0 && charge <= 0)) {
      this.overlay = { t: 0 };
    }
    this.prevCharge = charge;
    if (this.overlay) {
      this.overlay.t += dt;
      const u = this.overlay.t / RELEASE_SECONDS;
      if (u >= 1) {
        this.overlay = null;
      } else {
        const w = u < 0.5 ? 1 : 1 - (u - 0.5) / 0.5;
        c = mixPose(c, sampleRelease(this.def, this.overlay.t), w);
      }
    }
    // landing squash and launch stretch, from the ground flag rather than a pose
    const ground = x.onGround !== false;
    if (ground && !this.wasGround) this.landT = 0;
    if (!ground && this.wasGround) this.riseT = 0;
    this.wasGround = ground;
    this.landT += dt;
    this.riseT += dt;
    if (this.landT < 0.16 && this.pose !== 'out') {
      const k = 1 - this.landT / 0.16;
      c = { ...c, sq: c.sq * (1 - 0.16 * k * k) };
    }
    if (this.riseT < 0.12) {
      const k = 1 - this.riseT / 0.12;
      c = { ...c, sq: c.sq * (1 + 0.12 * k * k) };
    }
    this.current = c;
    this.apply(c);
    // props and visibility
    const item = x.item || x.attackKind || x.heldItem || null;
    for (const k in this.itemNodes) this.itemNodes[k].visible = k === item;
    if (this.itemHolder) this.itemHolder.visible = !!item;
    if (this.eyes) {
      const open = this.blinkT > 0 ? 0.14 : 1;
      this.eyes.scale.y = open;
    }
    this.root.visible = this.pose !== 'out' && x.hidden !== true;
  }

  apply(c) {
    const d = this.def.dims;
    const j = this.j;
    // Mirror with a negative x scale rather than a half turn: the face is authored
    // yawed toward the camera, and a half turn would put it on the far side.
    // three.js flips the front-face winding for negative determinants, so culling
    // and normals stay correct.
    this.pivot.scale.set(this.facing * (1 + (1 - c.sq) * 0.6), c.sq, 1);
    this.spinNode.rotation.z = c.spin;
    // hips ride on whichever foot is lower, so planted stances cannot float
    const extF = d.thigh * Math.cos(c.lF) + d.shin * Math.cos(c.lF - c.kF);
    const extB = d.thigh * Math.cos(c.lB) + d.shin * Math.cos(c.lB - c.kB);
    const free = d.thigh + d.shin + d.footH;
    const planted = Math.max(extF, extB) + d.footH;
    j.hips.position.set(c.x, free + (planted - free) * c.plant + c.y, 0);
    j.torso.rotation.set(0, -c.twist, -c.lean);
    j.head.rotation.set(0, -c.headTwist, c.head);
    j.armF.rotation.z = c.aF;
    j.foreF.rotation.z = c.eF;
    j.armB.rotation.z = c.aB;
    j.foreB.rotation.z = c.eB;
    j.legF.rotation.z = c.lF;
    j.shinF.rotation.z = -c.kF;
    j.footF.rotation.z = -(c.lF - c.kF) + c.fF;
    j.legB.rotation.z = c.lB;
    j.shinB.rotation.z = -c.kB;
    j.footB.rotation.z = -(c.lB - c.kB) + c.fB;
    if (this.itemHolder) this.itemHolder.rotation.z = c.item;
  }

  updateChains(dt) {
    if (!this.chains.length) return;
    this.root.updateMatrixWorld(true);
    const damp = Math.pow(0.84, dt * 60);
    for (const c of this.chains) {
      const anchor = c.joint;
      anchor.getWorldPosition(_a);
      this.pivot.worldToLocal(_a);
      const ax = _a.x + c.offset[0];
      const ay = _a.y + c.offset[1];
      const nodes = c.nodes;
      if (!c.init) {
        for (let i = 0; i < nodes.length; i++) {
          nodes[i].x = nodes[i].px = ax - i * c.segLen * 0.9;
          nodes[i].y = nodes[i].py = ay - i * c.segLen * 0.35;
        }
        c.init = true;
      }
      nodes[0].x = ax;
      nodes[0].y = ay;
      // rest pull: back and down, so an idle scarf still reads as trailing cloth
      const restX = -70 * dt * dt * 60;
      const restY = -55 * dt * dt * 60;
      for (let i = 1; i < nodes.length; i++) {
        const n = nodes[i];
        const vx = (n.x - n.px) * damp;
        const vy = (n.y - n.py) * damp;
        n.px = n.x;
        n.py = n.y;
        n.x += vx + restX;
        n.y += vy + restY;
        const p = nodes[i - 1];
        let dx = n.x - p.x;
        let dy = n.y - p.y;
        const len = Math.hypot(dx, dy) || 1e-4;
        dx /= len;
        dy /= len;
        n.x = p.x + dx * c.segLen;
        n.y = p.y + dy * c.segLen;
      }
      for (let i = 0; i < c.meshes.length; i++) {
        const m = c.meshes[i];
        const p = nodes[i];
        const q = nodes[i + 1] || nodes[i];
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        m.position.set((p.x + q.x) / 2, (p.y + q.y) / 2, c.offset[2]);
        m.rotation.z = Math.atan2(dy, dx);
        m.scale.x = Math.max(0.3, Math.hypot(dx, dy) / c.segLen);
      }
    }
  }
}

/** Shared helper for the fighter definitions: a blinkable eye pair. */
export function eyePart(rig, headR, yaw, opts = {}) {
  const { y = 1, spread = 0.42, size = 1, pupil = 0x1b1530, white = 0xffffff } = opts;
  const m = rig.mesh(rig.j.head, 'eyes', () => {
    const parts = [];
    for (const s of [-1, 1]) {
      const a = yaw + s * spread;
      const ex = Math.cos(a) * headR * 0.86;
      const ez = Math.sin(a) * headR * 0.86;
      parts.push(eyeBall(ex, 0, ez, size, white, 0, 1));
      parts.push(eyeBall(ex + Math.cos(a) * 1.1 * size, -0.3 * size, ez + Math.sin(a) * 1.1 * size, size, pupil, 1, 0.5));
    }
    return parts;
  });
  // the mesh sits at eye height so a blink squashes about the eye, not the neck
  m.position.y = y;
  rig.eyes = m;
  return m;
}

function eyeBall(x, y, z, s, color, flat, k) {
  const g = new THREE.SphereGeometry(1, 10, 8);
  g.scale(1.9 * s * k, 2.9 * s * k, 1.5 * s * k);
  g.deleteAttribute('uv');
  const n = g.attributes.position.count;
  const c = new THREE.Color(color);
  const col = new Float32Array(n * 3);
  const zero = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
  }
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aTint', new THREE.BufferAttribute(zero, 1));
  g.setAttribute('aBand', new THREE.BufferAttribute(new Float32Array(n).fill(-1), 1));
  g.setAttribute('aFlat', new THREE.BufferAttribute(new Float32Array(n).fill(flat), 1));
  g.setAttribute('aEmit', new THREE.BufferAttribute(new Float32Array(n).fill(0), 1));
  g.translate(x, y, z);
  return g;
}
