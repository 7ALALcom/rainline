import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { finiteRgb } from '../../render/lens-pass.ts';
import type { PlanarReflection } from '../../render/reflection.ts';
import { mirrorBorder, WET_MIRROR } from '../road-material.ts';
import { townSky } from './fold-asphalt.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import { ROAD_WEAR } from './road-wear.ts';

export const FOLD_WATER = {
  tone: { damp: [0.85, 0.87, 0.88], soaked: [0.35, 0.37, 0.38] },
  lies: [0.8, 0.99],
  rills: { cells: [0.021, 0.087], shift: 0.31, blur: 2.2, ragged: 0.42 },
  soaked: { rough: 0.2, flat: 0.75, paint: 0.62 },
  mirror: { gain: 4.6, film: [0.2, 0.7], keep: 0.78, turns: 0.05, high: [0.03, 0.5], through: [0.15, 0.85], least: 0.01, bend: 0.03, probes: 8 },
  sky: { keep: [0.34, 0.3], shown: 0.75 },
  under: 0.4,
} as const;

const { tone, lies, rills, soaked, mirror, sky, under } = FOLD_WATER;

type Spot = Readonly<Record<'x' | 'y' | 'z', number>>;

export const waterLies = (level: number): number => smoothstep(...lies, level);
export const waterMirrors = (high: number): number => 1 - smoothstep(...mirror.high, high);

export function mirrorSeesThrough(up: Spot, spot: Spot, eye: Spot): number {
  const x = spot.x - eye.x, y = spot.y + eye.y, z = spot.z - eye.z;
  return smoothstep(...mirror.through, (up.x * x + up.y * y + up.z * z) / Math.max(y, mirror.least));
}

export const WATER_PARS = `uniform sampler2D tReflection;
uniform mat4 uReflectionMatrix;
uniform float uMirror;
uniform float uMirrorGain;
${WET_MIRROR}`;

export const WATER_LIES = `float deckLevel = dot(nonPerturbedNormal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
float deckRills = texture2D(roughnessMap, vDeck * ${v(rills.cells)} + ${n(rills.shift)}, ${n(rills.blur)}).r - ${n(ROAD_WEAR.broad.middle)};
float deckSoaked = smoothstep(${lies.map(n).join(', ')}, deckLevel + deckRills * ${n(rills.ragged)}) * uTurn;
diffuseColor.rgb *= mix(vec3(1.0), mix(${v(tone.damp)}, ${v(tone.soaked)}, deckSoaked), uTurn);`;

export const waterShines = (paint: string): string => `roughnessFactor = mix(roughnessFactor, ${n(soaked.rough)}, deckSoaked * (1.0 - ${paint}));
normal = normalize(mix(normal, nonPerturbedNormal, deckSoaked * ${n(soaked.flat)}));
diffuseColor.rgb *= 1.0 - deckSoaked * ${paint} * ${n(1 - soaked.paint)};
vec3 deckUp = inverseTransformDirection(nonPerturbedNormal, viewMatrix), deckUnder = vec3(vMirage.x - cameraPosition.x, vMirage.y + cameraPosition.y, vMirage.z - cameraPosition.z);
float deckShown = deckSoaked * (1.0 - smoothstep(${mirror.high.map(n).join(', ')}, vMirage.y)) * smoothstep(${mirror.through.map(n).join(', ')}, dot(deckUp, deckUnder) / max(deckUnder.y, ${n(mirror.least)})) * uMirror;
if (deckShown > 0.0) {
  vec4 deckAt = uReflectionMatrix * vec4(vMirage, 1.0);
  vec3 deckEye = cameraPosition - vMirage;
  vec2 deckUv = deckAt.xy / max(deckAt.w, 0.0001) + (normal.xy - nonPerturbedNormal.xy) * ${n(mirror.bend)};
  float deckFilm = mix(${mirror.film.map(n).join(', ')}, smoothstep(${n(-mirror.turns)}, ${n(mirror.turns)}, deckRills));
  ${mirrorBorder('deckBorder', 'deckUv')}
  deckShown *= step(0.0001, deckAt.w) * deckBorder.x * deckBorder.y;
  vec3 deckSeen = wetMirror(deckUv, deckEye, deckAt.w, deckFilm, 0.0);
  totalEmissiveRadiance += ${finiteRgb('deckSeen')} * wetShare(deckEye, deckFilm) * deckShown * ${n(mirror.keep)} * (1.0 - ${n(soaked.paint)} * ${paint});
}`;

export const WATER_SKY = townSky(`mix(${sky.keep.map(n).join(', ')}, deckSoaked) * (1.0 - ${n(sky.shown)} * deckShown)`);

export const CLEAR_OF_MIRROR = `if (max(cameraPosition.y, vMirage.y - ${n(under)}) < 0.0) discard;`;

export const waterUniforms = ({ target, textureMatrix, strength }: PlanarReflection, probes: number): Record<string, THREE.IUniform> => ({
  tReflection: { value: target.texture }, uReflectionMatrix: { value: textureMatrix }, uMirror: strength,
  uMirrorGain: { value: mirror.gain }, uMirrorStretch: { value: Math.max(1, Math.min(mirror.probes, probes)) },
});
