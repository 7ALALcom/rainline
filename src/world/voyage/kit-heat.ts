import * as THREE from 'three';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import type { CraftKit } from '../craft-kit.ts';
import { glslNumber as n, glslVector } from '../mirage/glsl.ts';

export const HEAT = {
  wind: [0, -0.36, 0.93],
  bow: { line: [[0, 3.57], [0.5, 2.84], [1.1, 1.78], [1.3, 1.5], [1.74, 1.3]], fades: [0.34, 0.09], thins: [0.25, 0.95], until: [1.72, 1.78] },
  wing: { line: [[1.05, 0.67], [4.3, -0.29]], fades: 0.1, from: [1.05, 1.2], ahead: 0.05 },
  fin: { from: [0.86, 1], faces: [0.62, 0.95], share: 0.85 },
  belly: { faces: [0.6, 0.98], share: 0.24 },
  lee: { faces: [-0.5, 0.55], least: 0.45 },
  lift: 0.004,
  dull: [0.3, 0.012, 0.0015],
  red: [0.9, 0.1, 0.008],
  pale: [1, 0.44, 0.12],
  turns: [0.08, 0.45, 0.62, 1],
  covers: [0.05, 0.55],
  most: 0.9,
  uneven: 0.12,
  ripple: [7, 5],
  order: 2.1,
} as const;

const { bow, wing, fin, belly, lee, turns } = HEAT, run = (values: readonly number[]): string => values.map(n).join(', ');
const lineOf = ([first, ...rest]: readonly (readonly [number, number])[]): string => rest.reduce(([made, before], next) => [`mix(${made}, ${n(next[1])}, clamp((wide - ${n(before)}) / ${n(next[0] - before)}, 0.0, 1.0))`, next[0]] as const, [n(first?.[1] ?? 0), first?.[0] ?? 0] as readonly [string, number])[0];

const VERTEX = `#include <common>
#include <skinning_pars_vertex>
varying vec3 vWay, vPlace;
void main(){
  #include <beginnormal_vertex>
  #include <skinbase_vertex>
  #include <skinnormal_vertex>
  #include <begin_vertex>
  #include <skinning_vertex>
  vWay = objectNormal;
  vPlace = transformed;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed + normalize(objectNormal + vec3(0.0, 0.00001, 0.0)) * ${n(HEAT.lift)}, 1.0);
}`;

const FRAGMENT = `uniform float uHeat, uClock;
varying vec3 vWay, vPlace;
void main(){
  vec3 way = normalize(vWay);
  float wide = abs(vPlace.x), facing = dot(way, normalize(${glslVector(HEAT.wind)}));
  float bowBehind = max(${lineOf(bow.line)} - vPlace.z, 0.0), wingBehind = ${lineOf(wing.line)} - vPlace.z;
  float bowGlow = exp(-bowBehind / mix(${run(bow.fades)}, smoothstep(${run(bow.thins)}, wide))) * (1.0 - smoothstep(${run(bow.until)}, wide));
  float wingGlow = exp(-max(wingBehind, 0.0) / ${n(wing.fades)}) * smoothstep(${run(wing.from)}, wide) * smoothstep(${n(-wing.ahead)}, 0.0, wingBehind);
  float finGlow = smoothstep(${run(fin.faces)}, facing) * smoothstep(${run(fin.from)}, vPlace.y) * (1.0 - smoothstep(-0.9, -0.7, vPlace.z)) * ${n(fin.share)};
  float under = smoothstep(${run(belly.faces)}, -way.y) * ${n(belly.share)};
  float ripple = 1.0 + ${n(HEAT.uneven)} * sin(vPlace.x * ${n(HEAT.ripple[0])} + vPlace.z * 3.0 + uClock * ${n(HEAT.ripple[1])}) * sin(vPlace.z * 4.0 - uClock * 3.1);
  float warm = clamp(max(max(bowGlow, wingGlow) * mix(${n(lee.least)}, 1.0, smoothstep(${run(lee.faces)}, facing)), max(finGlow, under)) * ripple, 0.0, 1.0) * uHeat;
  vec3 tone = mix(${glslVector(HEAT.dull)}, ${glslVector(HEAT.red)}, smoothstep(${n(turns[0])}, ${n(turns[1])}, warm));
  tone = mix(tone, ${glslVector(HEAT.pale)}, smoothstep(${n(turns[2])}, ${n(turns[3])}, warm));
  float cover = smoothstep(${run(HEAT.covers)}, warm) * ${n(HEAT.most)};
  gl_FragColor = vec4(tone * cover, cover);
}`;

export interface HeatSkin {
  readonly group: THREE.Group;
  update(share: number, seconds: number): void;
  dispose(): void;
}

export function createHeatSkin({ group: craft }: CraftKit): HeatSkin {
  const uniforms = { uHeat: { value: 0 }, uClock: { value: 0 } }, group = new THREE.Group();
  const material = new THREE.ShaderMaterial({ name: 'voyage-heat', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...HOLDS_VEIL });
  group.name = 'Voyage heat';
  group.visible = false;
  for (const part of craft.children) {
    if (!(part instanceof THREE.SkinnedMesh)) continue;
    const skin = new THREE.SkinnedMesh(part.geometry, material);
    skin.name = `Voyage heat ${part.name}`;
    skin.bindMode = part.bindMode;
    skin.bind(part.skeleton, part.bindMatrix);
    skin.boundingSphere = part.boundingSphere;
    skin.renderOrder = HEAT.order;
    skin.layers.set(UNREFLECTED_LAYER);
    skin.layers.enable(WATER_LAYER);
    group.add(skin);
  }
  return {
    group,
    update(share, seconds) {
      group.visible = share > 0;
      uniforms.uHeat.value = share;
      uniforms.uClock.value = seconds;
    },
    dispose: () => material.dispose(),
  };
}
