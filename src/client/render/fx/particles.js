// One pooled, instanced quad layer. All short-lived fx particles, ribbons, rings and blob
// shadows are drawn through these layers, so the whole effect set costs one draw call per
// blend mode and allocates nothing after construction.
//
// Two kinds of instance share a layer:
//   - simulated particles: emit(...) then update(dt) integrates and writes them;
//   - immediate instances: resetImmediate() / immediate(...) / commit() for things that
//     are recomputed every frame (trail ribbons, blob shadows).
import * as THREE from 'three';

export const SHAPE = {
  SOFT: 0,     // soft-edged disc (glow, dust, blob shadow)
  RING: 1,     // thin ring
  STREAK: 2,   // tapered line, used for sparks in flight, ribbons and beams
  HARD: 3,     // crisp disc (debris, shards)
  DIAMOND: 4,  // four-point glint / hit transient
  CHEVRON: 5,  // arrow head pointing along +x
  RECT: 6,     // crisp rectangle (item icons, light columns)
};

const VERT = /* glsl */`
attribute vec3 iPos;
attribute vec4 iColor;
attribute vec4 iParams;
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  vUv = uv;
  vColor = iColor;
  vShape = iParams.w;
  vec2 p = position.xy * iParams.xy;
  float c = cos(iParams.z);
  float s = sin(iParams.z);
  p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(iPos + vec3(p, 0.0), 1.0);
}`;

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
varying vec4 vColor;
varying float vShape;
void main() {
  vec2 q = vUv * 2.0 - 1.0;
  float d = length(q);
  float a;
  if (vShape < 0.5) {
    a = smoothstep(1.0, 0.35, d);
  } else if (vShape < 1.5) {
    a = smoothstep(0.16, 0.0, abs(d - 0.84));
  } else if (vShape < 2.5) {
    a = smoothstep(1.0, 0.0, abs(q.y)) * smoothstep(1.0, 0.15, abs(q.x));
  } else if (vShape < 3.5) {
    a = 1.0 - smoothstep(0.82, 1.0, d);
  } else if (vShape < 4.5) {
    a = smoothstep(1.0, 0.1, abs(q.x) + abs(q.y));
  } else if (vShape < 5.5) {
    float k = abs(q.y);
    a = smoothstep(0.24, 0.0, abs(q.x + k * 0.7 - 0.3)) * (1.0 - smoothstep(0.75, 1.0, k));
  } else {
    a = 1.0 - smoothstep(0.9, 1.0, max(abs(q.x), abs(q.y)));
  }
  a *= vColor.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vColor.rgb * a, a);
}`;

/**
 * @param {object} o
 * @param {number} o.max         pool capacity (instances)
 * @param {boolean} o.additive   additive premultiplied blend instead of alpha-over
 * @param {number} o.renderOrder draw order inside the transparent pass
 * @param {number} o.z           local z of the layer
 */
export function createParticleLayer({ max = 512, additive = false, renderOrder = 20, z = 0, name = 'fx-layer' } = {}) {
  const cap = Math.max(1, max | 0);
  const f = () => new Float32Array(cap);

  // Structure-of-arrays pool; `n` alive particles occupy [0, n).
  const px = f(), py = f(), vx = f(), vy = f();
  const life = f(), maxLife = f();
  const w = f(), h = f(), rot = f(), vrot = f();
  const cr = f(), cg = f(), cb = f(), ca = f();
  const shape = f(), grav = f(), drag = f(), grow = f(), fade = f(), stretch = f();
  let n = 0;

  const geo = new THREE.InstancedBufferGeometry();
  const base = new THREE.PlaneGeometry(1, 1);
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  const iPos = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
  const iColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  const iParams = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  iPos.setUsage(THREE.DynamicDrawUsage);
  iColor.setUsage(THREE.DynamicDrawUsage);
  iParams.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('iPos', iPos);
  geo.setAttribute('iColor', iColor);
  geo.setAttribute('iParams', iParams);
  geo.instanceCount = 0;

  const mat = new THREE.ShaderMaterial({
    name: additive ? 'fx-additive' : 'fx-alpha',
    vertexShader: VERT,
    fragmentShader: FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.AddEquation,
    blendSrc: THREE.OneFactor,
    blendDst: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.OneFactor,
    blendDstAlpha: additive ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.renderOrder = renderOrder;
  mesh.position.z = z;
  mesh.matrixAutoUpdate = false;
  mesh.updateMatrix();

  const P = iPos.array;
  const C = iColor.array;
  const S = iParams.array;
  let imm = 0;

  function store(i, x, y, vx_, vy_, lifeS, w_, h_, rot_, r, g, b, a, sh, gr, dr, grow_, fadePow, stretchK) {
    px[i] = x; py[i] = y; vx[i] = vx_; vy[i] = vy_;
    life[i] = lifeS; maxLife[i] = lifeS;
    w[i] = w_; h[i] = h_; rot[i] = rot_; vrot[i] = 0;
    cr[i] = r; cg[i] = g; cb[i] = b; ca[i] = a;
    shape[i] = sh; grav[i] = gr; drag[i] = dr; grow[i] = grow_; fade[i] = fadePow; stretch[i] = stretchK;
  }

  /**
   * Spawn one particle. When the pool is full the particle closest to death is replaced,
   * so a fresh impact is never dropped behind stale dust.
   */
  function emit(x, y, vx_, vy_, lifeS, w_, h_, rot_, r, g, b, a, sh, gr = 0, dr = 0, grow_ = 0, fadePow = 1, stretchK = 0) {
    let i;
    if (n < cap) {
      i = n++;
    } else {
      i = 0;
      let best = life[0];
      for (let k = 1; k < cap; k++) {
        if (life[k] < best) { best = life[k]; i = k; }
      }
    }
    store(i, x, y, vx_, vy_, lifeS, w_, h_, rot_, r, g, b, a, sh, gr, dr, grow_, fadePow, stretchK);
    return i;
  }

  /** Integrate the pool and write its instances into the GPU buffers. */
  function update(dt) {
    if (dt > 0) {
      for (let i = 0; i < n;) {
        life[i] -= dt;
        if (life[i] <= 0) {
          const last = --n;
          if (i !== last) {
            px[i] = px[last]; py[i] = py[last]; vx[i] = vx[last]; vy[i] = vy[last];
            life[i] = life[last]; maxLife[i] = maxLife[last];
            w[i] = w[last]; h[i] = h[last]; rot[i] = rot[last]; vrot[i] = vrot[last];
            cr[i] = cr[last]; cg[i] = cg[last]; cb[i] = cb[last]; ca[i] = ca[last];
            shape[i] = shape[last]; grav[i] = grav[last]; drag[i] = drag[last];
            grow[i] = grow[last]; fade[i] = fade[last]; stretch[i] = stretch[last];
          }
          continue;
        }
        const k = drag[i] > 0 ? Math.max(0, 1 - drag[i] * dt) : 1;
        vx[i] *= k;
        vy[i] = vy[i] * k - grav[i] * dt;
        px[i] += vx[i] * dt;
        py[i] += vy[i] * dt;
        rot[i] += vrot[i] * dt;
        i++;
      }
    }
    for (let i = 0; i < n; i++) {
      const age = 1 - life[i] / maxLife[i];
      const fp = fade[i];
      const a = ca[i] * (fp === 1 ? 1 - age : Math.pow(1 - age, fp));
      const g = grow[i] * age * maxLife[i];
      let ww = w[i] + g;
      let hh = h[i] + g;
      let rr = rot[i];
      if (stretch[i] > 0) {
        const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]);
        if (sp > 1) {
          rr = Math.atan2(vy[i], vx[i]);
          const len = sp * stretch[i];
          if (len > ww) ww = len;
        }
      }
      const o3 = i * 3;
      const o4 = i * 4;
      P[o3] = px[i]; P[o3 + 1] = py[i]; P[o3 + 2] = 0;
      C[o4] = cr[i]; C[o4 + 1] = cg[i]; C[o4 + 2] = cb[i]; C[o4 + 3] = a;
      S[o4] = ww; S[o4 + 1] = hh; S[o4 + 2] = rr; S[o4 + 3] = shape[i];
    }
    imm = n;
  }

  /** Drop any immediate instances queued since the last commit. */
  function resetImmediate() {
    imm = n;
  }

  /** Queue an instance for this frame only (no simulation). */
  function immediate(x, y, w_, h_, rot_, r, g, b, a, sh) {
    if (imm >= cap) return;
    const i = imm++;
    const o3 = i * 3;
    const o4 = i * 4;
    P[o3] = x; P[o3 + 1] = y; P[o3 + 2] = 0;
    C[o4] = r; C[o4 + 1] = g; C[o4 + 2] = b; C[o4 + 3] = a;
    S[o4] = w_; S[o4 + 1] = h_; S[o4 + 2] = rot_; S[o4 + 3] = sh;
  }

  /** Publish simulated + immediate instances. */
  function commit() {
    geo.instanceCount = imm;
    iPos.needsUpdate = true;
    iColor.needsUpdate = true;
    iParams.needsUpdate = true;
    mesh.visible = imm > 0;
  }

  function clear() {
    n = 0;
    imm = 0;
    geo.instanceCount = 0;
    mesh.visible = false;
  }

  function dispose() {
    geo.dispose();
    base.dispose();
    mat.dispose();
  }

  return {
    mesh,
    emit,
    update,
    resetImmediate,
    immediate,
    commit,
    clear,
    dispose,
    get count() { return n; },
    get drawn() { return imm; },
    get capacity() { return cap; },
  };
}
