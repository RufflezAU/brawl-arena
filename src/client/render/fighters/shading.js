// Fighter shading.
//
// One shader for every fighter part. The light is a fixed key in *view* space that
// follows the fighter's facing, so the terminator sits in the same authored place on
// the body whichever way the fighter faces and whatever the stage lighting does —
// the boundaries are placed, not whatever a scene light happens to produce.
//
//   base      authored colour, optionally multiplied by the player tint
//   two-tone  hard terminator at `aBand` (per-surface offset = intentionally placed
//             boundary) with a second, wider half-tone step underneath it
//   rim       local highlight on grazing normals on the lit side only
//   outline   grazing-normal darkening: a cheap silhouette edge that keeps the
//             profile legible at the farthest zoom without a second draw call
//   emit      unlit accents (flame crest, casting orb) that ignore all of the above
import * as THREE from 'three';

const VERT = /* glsl */ `
attribute vec3 aColor;
attribute float aTint;
attribute float aBand;
attribute float aFlat;
attribute float aEmit;
varying vec3 vColor;
varying vec3 vN;
varying vec4 vA;
void main() {
  vColor = aColor;
  vA = vec4(aTint, aBand, aFlat, aEmit);
  vN = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
uniform vec3 uTint;
uniform vec3 uShade;
uniform vec3 uRim;
uniform vec3 uOutline;
uniform vec3 uLight;
uniform float uFlash;
uniform float uGhost;
uniform float uTime;
varying vec3 vColor;
varying vec3 vN;
varying vec4 vA;
void main() {
  vec3 n = normalize(vN);
  float ndl = dot(n, uLight);
  float band = vA.y;
  float lit = smoothstep(band - 0.02, band + 0.02, ndl);
  float halfTone = smoothstep(band - 0.30, band - 0.27, ndl);
  vec3 base = mix(vColor, vColor * uTint, vA.x);
  vec3 dark = base * uShade * 0.72;
  vec3 mid = base * mix(uShade, vec3(1.0), 0.5);
  vec3 col = mix(dark, mid, halfTone);
  col = mix(col, base, lit);
  float grazing = 1.0 - abs(n.z);
  float smooth_ = 1.0 - vA.z;
  float rim = smoothstep(0.60, 0.68, grazing) * smooth_ * (0.3 + 0.7 * lit);
  col += uRim * rim * 0.32;
  col = mix(col, vColor * 1.12, vA.w);
  // dark where the surface turns away from the camera: the silhouette edge.
  // (Keep edge0 < edge1: a reversed smoothstep is undefined in GLSL.)
  float edge = smoothstep(0.20, 0.30, grazing) * smooth_ * (1.0 - vA.w);
  col = mix(col, uOutline, edge * 0.85);
  col = mix(col, vec3(1.0), uFlash);
  float g = clamp(uGhost * (0.5 + 0.5 * sin(uTime * 13.0)), 0.0, 1.0);
  col = mix(col, vec3(0.86, 0.95, 1.0), g * 0.5);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Key from the fighter's own front-top, turned slightly toward the camera so the
// face and chest carry the lit side and the terminator falls across the back.
const KEY = new THREE.Vector3(0.42, 0.58, 0.70).normalize();

/** One material instance per fighter rig; all instances share a single program. */
export function createFighterMaterial() {
  return new THREE.ShaderMaterial({
    name: 'fighter-toon',
    vertexShader: VERT,
    fragmentShader: FRAG,
    uniforms: {
      uTint: { value: new THREE.Color(0xffffff) },
      uShade: { value: new THREE.Color(0.36, 0.33, 0.66) },
      uRim: { value: new THREE.Color(0.9, 0.95, 1.0) },
      uOutline: { value: new THREE.Color(0x161029) },
      uLight: { value: KEY.clone() },
      uFlash: { value: 0 },
      uGhost: { value: 0 },
      uTime: { value: 0 },
    },
  });
}

/** Mirror the key with the facing so both facings are lit from the front. */
export function setLightFacing(material, facing) {
  const u = material.uniforms.uLight.value;
  u.set(KEY.x * (facing < 0 ? -1 : 1), KEY.y, KEY.z);
}
