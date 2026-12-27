import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as n } from '../mirage/glsl.ts';
import { EMBER_GLSL, GRAIN_GLSL, type EarthUniforms } from './earth-glsl.ts';
import { LAKE } from './earth-plan.ts';

export const BURST = {
  grows: [LAKE - 6, LAKE + 6],
  opens: [LAKE + 13, LAKE + 30],
  order: 880,
  distance: 1.5,
  sunk: 0.22,
  flow: 0.05,
  streak: [5, 0.16, 0.7],
  fine: [13, 0.22, 1.3],
  clod: [9, 0.5, 1.1],
  body: [0.62, 0.5],
  front: { reach: 3.4, starts: 0.9, soft: [0.5, 0.2], ragged: 1.3, shuts: 0.86 },
  hole: { reach: 3.6, starts: 0.55, soft: 0.9, ragged: 1.5 },
  heat: { middle: 0.76, edge: 0.44, wide: 1.35, uneven: 0.72, least: 0.08, most: 1 },
  dark: { edge: [0.5, 0.66], from: [0.12, 0.5], left: 0.1 },
  gain: 2.3,
} as const;

export const growsAt = (at: number): number => smoothstep(...BURST.grows, at);
export const opensAt = (at: number): number => smoothstep(...BURST.opens, at);

const { streak, fine, clod, body, front, hole, heat, dark } = BURST;

const VERTEX = `varying vec2 vPlace;
void main(){
  vec4 clip = projectionMatrix * vec4(0.0, 0.0, -${n(BURST.distance)}, 1.0);
  vPlace = vec2(position.x * projectionMatrix[1][1] / max(projectionMatrix[0][0], 0.001), position.y + ${n(BURST.sunk)});
  gl_Position = vec4(position.xy * clip.w, clip.z, clip.w);
}`;

const rays = ([around, along, speed]: readonly [number, number, number], shift: number, level: number): string => `textureLod(tGrain, vec2(turn * ${n(around)} + ${n(shift)}, rush * ${n(along)} - run * ${n(speed)}), ${n(level)})`;

const FRAGMENT = `uniform float uMetres;
uniform vec2 uBurst;
varying vec2 vPlace;
${GRAIN_GLSL}
${EMBER_GLSL}
void main(){
  float far = length(vPlace), rush = log(max(far, 0.03)), turn = atan(vPlace.y, vPlace.x) * ${n(0.5 / Math.PI)}, run = uMetres * ${n(BURST.flow)};
  float body = ${rays(streak, 0.13, 1)}.r * ${n(body[0])} + ${rays(fine, 0.3, 0.5)}.g * ${n(body[1])};
  float edge = uBurst.x * ${n(front.reach)} - ${n(front.starts)}, gap = uBurst.y * ${n(hole.reach)} - ${n(hole.starts)};
  float cover = max(1.0 - smoothstep(edge - ${n(front.soft[0])}, edge + ${n(front.soft[1])}, far + (0.5 - body) * ${n(front.ragged)}), smoothstep(${n(front.shuts)}, 1.0, uBurst.x));
  if (uBurst.y > 0.0) cover *= smoothstep(gap, gap + ${n(hole.soft)}, far + (body - 0.5) * ${n(hole.ragged)} * smoothstep(0.0, 0.3, uBurst.y) + ${n(hole.soft)} * (1.0 - smoothstep(0.0, 0.2, uBurst.y)));
  float heated = mix(${n(heat.middle)}, ${n(heat.edge)}, smoothstep(0.0, ${n(heat.wide)}, far)) + (body - 0.55) * ${n(heat.uneven)};
  float clods = smoothstep(${dark.edge.map(n).join(', ')}, ${rays(clod, 0.6, 0.5)}.r) * smoothstep(${dark.from.map(n).join(', ')}, far);
  vec3 colour = ember(clamp(heated, ${n(heat.least)}, ${n(heat.most)})) * ${n(BURST.gain)} * mix(1.0, ${n(dark.left)}, clods);
  gl_FragColor = vec4(colour * cover, cover);
}`;

export interface Burst {
  readonly mesh: THREE.Mesh;
  update(v: number): void;
}

export function createBurst(uniforms: EarthUniforms): Burst {
  const told = { value: new THREE.Vector2() }, material = new THREE.ShaderMaterial({ uniforms: { uBurst: told, uMetres: uniforms.uMetres, tGrain: uniforms.tGrain }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false, toneMapped: false, ...HOLDS_VEIL }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.name = 'Burst of lava';
  mesh.frustumCulled = false;
  mesh.renderOrder = BURST.order;
  mesh.visible = false;
  return {
    mesh,
    update(v) {
      told.value.set(growsAt(v), opensAt(v));
      mesh.visible = told.value.x > 0 && told.value.y < 1;
    },
  };
}
