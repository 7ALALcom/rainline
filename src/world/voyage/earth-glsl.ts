import * as THREE from 'three';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { GLOWS, type VoyageUniforms } from './voyage-light.ts';

export const AIR_LOOK = { toward: 2.6, drift: 0.55, curl: [0.011, 0.017], stir: 0.021, core: 6 } as const;

export const EMBER = {
  dull: [0.5, 0.022, 0.002],
  red: [1, 0.13, 0.008],
  gold: [1, 0.36, 0.045],
  white: [1, 0.76, 0.42],
  steps: [[0.08, 0.42], [0.36, 0.74], [0.68, 1.1]],
  curve: 2.6,
} as const;

export interface EarthUniforms extends VoyageUniforms {
  readonly tGrain: THREE.IUniform<THREE.Texture>;
  readonly uAirDim: THREE.IUniform<THREE.Color>;
  readonly uAirLit: THREE.IUniform<THREE.Color>;
  readonly uAirWay: THREE.IUniform<THREE.Vector3>;
  readonly uAir: THREE.IUniform<THREE.Vector2>;
  readonly uHaze: THREE.IUniform<number>;
  readonly uCut: THREE.IUniform<number>;
  readonly uDrill: THREE.IUniform<THREE.Vector3>;
  readonly uStrike: THREE.IUniform<THREE.Vector3>;
  readonly uHere: THREE.IUniform<THREE.Vector3>;
  readonly uLeft: THREE.IUniform<THREE.Vector3>;
  readonly uUp: THREE.IUniform<THREE.Vector3>;
  readonly uForward: THREE.IUniform<THREE.Vector3>;
  readonly uRockLamps: THREE.IUniform<number>;
}

export const createEarthUniforms = (shared: VoyageUniforms, grain: THREE.Texture): EarthUniforms => ({
  ...shared,
  tGrain: { value: grain },
  uAirDim: { value: new THREE.Color(0, 0, 0) },
  uAirLit: { value: new THREE.Color(0, 0, 0) },
  uAirWay: { value: new THREE.Vector3(0, -1, 0) },
  uAir: { value: new THREE.Vector2(0, 0) },
  uHaze: { value: 0 },
  uCut: { value: 0 },
  uDrill: { value: new THREE.Vector3() },
  uStrike: { value: new THREE.Vector3() },
  uHere: { value: new THREE.Vector3() },
  uLeft: { value: new THREE.Vector3(1, 0, 0) },
  uUp: { value: new THREE.Vector3(0, 1, 0) },
  uForward: { value: new THREE.Vector3(0, 0, 1) },
  uRockLamps: { value: 1 },
});

export const GRAIN_GLSL = `uniform sampler2D tGrain;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
vec3 grainAt(vec2 at){ return texture2D(tGrain, at).rgb; }
float speck(vec2 at){ return fract(sin(dot(at, vec2(127.1, 311.7))) * 43758.5453); }
vec2 speck2(vec2 at){ return vec2(speck(at), speck(at + 19.19)); }`;

export const AIR_GLSL = `uniform vec3 uAirDim, uAirLit, uAirWay;
uniform vec2 uAir;
uniform float uHaze;
float airShare(vec3 place, float metres){
  float stir = texture2D(tGrain, place.xz * ${n(AIR_LOOK.curl[0])} + place.y * ${n(AIR_LOOK.curl[1])} + uVoyageTime * ${n(AIR_LOOK.stir)}).r;
  return 1.0 - exp(-uAir.x * max(metres - uAir.y, 0.0) * mix(1.0, stir * 2.0, ${n(AIR_LOOK.drift)}));
}
vec3 airColour(vec3 way){ return mix(uAirDim, uAirLit, pow(max(dot(way, uAirWay) * 0.5 + 0.5, 0.0), ${n(AIR_LOOK.toward)})); }
vec3 airGlow(vec3 way, float metres){
  vec3 sum = vec3(0.0);
  for (int i = 3; i < ${GLOWS}; i++) {
    vec3 to = uGlowAt[i].xyz - cameraPosition;
    float near = dot(to, way), off = sqrt(max(dot(to, to) - near * near, 0.0) + ${n(AIR_LOOK.core ** 2)});
    sum += uGlowColour[i] * (atan((metres - near) / off) + atan(near / off)) / off;
  }
  return sum * uHaze;
}
vec3 throughAir(vec3 colour, vec3 place){
  vec3 ray = place - cameraPosition;
  float metres = max(length(ray), 0.01);
  ray /= metres;
  return mix(colour, airColour(ray), airShare(place, metres)) + airGlow(ray, metres);
}`;

export const EMBER_GLSL = `vec3 ember(float heat){
  vec3 tone = mix(${v(EMBER.dull)}, ${v(EMBER.red)}, smoothstep(${EMBER.steps[0].map(n).join(', ')}, heat));
  tone = mix(tone, ${v(EMBER.gold)}, smoothstep(${EMBER.steps[1].map(n).join(', ')}, heat));
  tone = mix(tone, ${v(EMBER.white)}, smoothstep(${EMBER.steps[2].map(n).join(', ')}, heat));
  return tone * pow(max(heat, 0.0), ${n(EMBER.curve)});
}`;

export const FRAME_GLSL = `mat3 surfaceFrame(vec3 eye, vec3 facing, vec2 at){
  vec3 q0 = dFdx(eye), q1 = dFdy(eye);
  vec2 s0 = dFdx(at), s1 = dFdy(at);
  vec3 a = cross(q1, facing), b = cross(facing, q0), t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y;
  float size = max(dot(t, t), dot(u, u)), even = size > 0.0 ? inversesqrt(size) : 0.0;
  return mat3(t * even, u * even, facing);
}`;

export const COMMON_GLSL = `${GRAIN_GLSL}\n${AIR_GLSL}\n${EMBER_GLSL}\n${FRAME_GLSL}`;
export const THROUGH_AIR = 'gl_FragColor.rgb = throughAir(gl_FragColor.rgb, vVoyage);';
