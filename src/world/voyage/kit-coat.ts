import * as THREE from 'three';
import { fadeReflections } from '../../render/vehicle-probe.ts';
import { coat, type CoatUniforms, type Dressing } from '../car-coat.ts';
import { glslNumber as n, glslVector } from '../mirage/glsl.ts';
import { KIT_FINISHES, type KitFinish } from './kit-plan.ts';

interface Surface {
  readonly tone: readonly [number, number, number];
  readonly rough: number;
  readonly metal: number;
  readonly worn: number;
}

export const KIT_SURFACES: Readonly<Record<KitFinish, Surface>> = {
  steel: { tone: [0.36, 0.345, 0.325], rough: 0.4, metal: 1, worn: 0.6 },
  dark: { tone: [0.05, 0.052, 0.056], rough: 0.52, metal: 0.55, worn: 1 },
  bronze: { tone: [0.86, 0.47, 0.17], rough: 0.26, metal: 1, worn: 0.35 },
  yellow: { tone: [0.86, 0.47, 0.02], rough: 0.44, metal: 0.05, worn: 1 },
  carbide: { tone: [0.17, 0.165, 0.16], rough: 0.36, metal: 1, worn: 0.5 },
  chrome: { tone: [0.74, 0.75, 0.76], rough: 0.13, metal: 1, worn: 0.12 },
  copper: { tone: [0.88, 0.5, 0.33], rough: 0.32, metal: 1, worn: 0.4 },
  bell: { tone: [0.4, 0.35, 0.31], rough: 0.36, metal: 1, worn: 0.35 },
  paint: { tone: [0.8, 0.3, 0.05], rough: 0.4, metal: 0, worn: 0.5 },
  ember: { tone: [0.09, 0.075, 0.065], rough: 0.62, metal: 0.4, worn: 0.3 },
};

export const KIT_COAT = {
  bare: { tone: [0.46, 0.44, 0.41], rough: 0.36, metal: 1 },
  grime: { tone: [0.05, 0.043, 0.035], share: 0.42, scale: 2.3, rough: 0.24 },
  scratch: { scale: 5.1, across: 60, share: 0.5, from: 0.72 },
  edge: { bend: [14, 70], seen: [0.6, 1.4], share: 0.85 },
  stripe: { wide: 0.075, soft: 0.004, dark: [0.02, 0.02, 0.022] },
  hot: { dull: [0.9, 0.05, 0.006], bright: [1, 0.33, 0.055], strength: 3.4, uneven: 0.45 },
  ember: { lip: [1, 0.31, 0.05], throat: [1, 0.66, 0.3], strength: 1.1, deep: 1.7 },
  flood: { at: [0.76, 0.92, 2.2], colour: [1, 0.9, 0.74], strength: 0.42, soft: 0.8, polish: 26, shine: 0.5 },
} as const;

export interface KitUniforms {
  readonly uKitHot: THREE.IUniform<number>;
  readonly uKitTime: THREE.IUniform<number>;
  readonly uKitFlood: THREE.IUniform<number>;
  readonly uKitBurn: THREE.IUniform<number>;
}

export const createKitUniforms = (): KitUniforms => ({ uKitHot: { value: 0 }, uKitTime: { value: 0 }, uKitFlood: { value: 0 }, uKitBurn: { value: 0 } });

const { bare, grime, scratch, edge, stripe, hot, flood, ember } = KIT_COAT, SURFACES = KIT_FINISHES.map((finish) => KIT_SURFACES[finish]), COUNT = KIT_FINISHES.length;
const is = (finish: KitFinish): string => `kitKind == ${KIT_FINISHES.indexOf(finish)}`;

const VERTEX = {
  declare: 'attribute vec4 aCraft;\nvarying float vKit;\nvarying vec3 vKitAt, vKitWay, vKitEye;',
  body: `vKit = aCraft.w;
vKitAt = position;
vKitWay = normal;
vKitEye = transpose(mat3(modelMatrix)) * (cameraPosition - modelMatrix[3].xyz);
#ifdef USE_SKINNING
  vKitAt = (boneMatX * vec4(position, 1.0)).xyz;
  vKitWay = mat3(boneMatX) * vec3(normal.xyz);
  vec3 kitEye = (cameraPosition - (modelMatrix * vec4((boneMatX * vec4(position, 1.0)).xyz, 1.0)).xyz) * mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz)) * mat3(boneMatX);
  vRestNormal = vec3(normal.xyz);
  vRestView = kitEye;
#endif`,
} as const;

const DECLARE = `varying float vKit;
varying vec3 vKitAt, vKitWay, vKitEye;
uniform float uKitHot, uKitTime, uKitFlood, uKitBurn;
const vec3 KIT_TONE[${COUNT}] = vec3[${COUNT}](${SURFACES.map(({ tone }) => glslVector(tone)).join(', ')});
const vec3 KIT_FORM[${COUNT}] = vec3[${COUNT}](${SURFACES.map(({ rough, metal, worn }) => glslVector([rough, metal, worn])).join(', ')});
float kitHash(vec3 p){
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.x + p.y) * p.z);
}
float kitNoise(vec3 p){
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(kitHash(i), kitHash(i + vec3(1.0, 0.0, 0.0)), f.x), mix(kitHash(i + vec3(0.0, 1.0, 0.0)), kitHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(kitHash(i + vec3(0.0, 0.0, 1.0)), kitHash(i + vec3(1.0, 0.0, 1.0)), f.x), mix(kitHash(i + vec3(0.0, 1.0, 1.0)), kitHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
}`;

const SURFACE = `
int kitKind = int(vKit + 0.5);
vec3 kitTone = KIT_TONE[kitKind], kitForm = KIT_FORM[kitKind], kitTurnX = dFdx(nonPerturbedNormal), kitTurnY = dFdy(nonPerturbedNormal);
float kitPixel = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition))), kitTurn = max(length(kitTurnX), length(kitTurnY));
float kitCloud = kitNoise(vRest * ${n(grime.scale * 3)}) * 0.6 + kitNoise(vRest * ${n(grime.scale * 9)}) * 0.4;
float kitFine = kitNoise(vRest * 90.0), kitNear = 1.0 - smoothstep(0.004, 0.02, kitPixel);
vec3 kitRun = vRest * vec3(${n(scratch.scale)}, ${n(scratch.across)}, ${n(scratch.scale)}) + vRest.zxy * vec3(${n(scratch.across)}, 3.0, 7.0);
float kitScratch = smoothstep(${n(scratch.from)}, 0.95, kitNoise(kitRun)) * ${n(scratch.share)} * kitNear;
float kitEdge = smoothstep(${n(edge.bend[0])}, ${n(edge.bend[1])}, kitTurn / max(kitPixel, 0.0001)) * (1.0 - smoothstep(${n(edge.seen[0])}, ${n(edge.seen[1])}, kitTurn));
if (${is('yellow')}) {
  float kitBand = abs(fract((vRest.x + vRest.y + vRest.z) / ${n(stripe.wide * 2)}) - 0.5) * ${n(stripe.wide * 2)}, kitSoft = max(kitPixel, ${n(stripe.soft)});
  kitTone = mix(kitTone, ${glslVector(stripe.dark)}, smoothstep(${n(stripe.wide / 2)} - kitSoft, ${n(stripe.wide / 2)} + kitSoft, kitBand));
}
float kitCoated = 1.0 - step(0.9, kitForm.y), kitWorn = clamp(kitEdge * smoothstep(0.25, 0.6, kitCloud + kitFine * 0.2) * ${n(edge.share)} + kitScratch + smoothstep(0.66, 0.74, kitCloud + kitFine * 0.08) * 0.7, 0.0, 1.0) * kitForm.z;
diffuseColor.rgb = mix(kitTone, ${glslVector(bare.tone)}, kitWorn * kitCoated);
roughnessFactor = mix(kitForm.x, ${n(bare.rough)}, kitWorn * kitCoated) + (kitFine - 0.5) * 0.12 * kitNear + kitWorn * 0.06;
metalnessFactor = mix(kitForm.y, ${n(bare.metal)}, kitWorn * kitCoated);
float kitDirt = ${n(grime.share)} * smoothstep(0.35, 0.8, kitCloud) * kitForm.z + (1.0 - vShade) * 0.45 * step(0.01, kitForm.z);
diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVector(grime.tone)}, clamp(kitDirt, 0.0, 0.8));
roughnessFactor = clamp(roughnessFactor + kitDirt * ${n(grime.rough)}, 0.05, 1.0);
metalnessFactor *= 1.0 - clamp(kitDirt, 0.0, 0.8) * 0.7;
normal = normalize(nonPerturbedNormal);
if (uKitFlood > 0.001) {
  vec3 kitWay = normalize(vKitWay), kitLook = normalize(vKitEye - vKitAt), kitLit = vec3(0.0);
  for (int side = 0; side < 2; side++) {
    vec3 kitLamp = vec3(${n(flood.at[0])} * (float(side) * 2.0 - 1.0), ${n(flood.at[1])}, ${n(flood.at[2])}) - vKitAt;
    float kitFar = max(dot(kitLamp, kitLamp), 0.01);
    kitLamp /= sqrt(kitFar);
    float kitFace = max(dot(kitWay, kitLamp), 0.0), kitGlint = pow(max(dot(kitWay, normalize(kitLamp + kitLook)), 0.0), ${n(flood.polish)});
    kitLit += diffuseColor.rgb * (kitFace + kitGlint * kitFace * ${n(flood.shine)} * ${n(flood.polish / 4)} * metalnessFactor) / (kitFar + ${n(flood.soft)});
  }
  totalEmissiveRadiance += kitLit * ${glslVector(flood.colour)} * uKitFlood * ${n(flood.strength)} * vShade;
}
if (${is('carbide')}) {
  float kitHeat = uKitHot * (1.0 - ${n(hot.uneven)} * kitNoise(vRest * 11.0 + uKitTime * 2.0));
  totalEmissiveRadiance += mix(${glslVector(hot.dull)}, ${glslVector(hot.bright)}, kitHeat) * kitHeat * kitHeat * ${n(hot.strength)};
} else if (${is('ember')}) {
  float kitDeep = 1.0 - vShade;
  totalEmissiveRadiance += mix(${glslVector(ember.lip)}, ${glslVector(ember.throat)}, kitDeep) * (0.25 + kitDeep * ${n(ember.deep)}) * uKitBurn * ${n(ember.strength)};
}`;

export function machineCoat(coats: CoatUniforms, uniforms: KitUniforms): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.4, name: 'VoyageMachine' });
  const dressing: Dressing = { key: 'voyage-machine', declare: DECLARE, surface: SURFACE, uniforms: { ...uniforms }, spill: false, vertex: VERTEX };
  fadeReflections(material);
  coat(material, coats, dressing);
  return material;
}
