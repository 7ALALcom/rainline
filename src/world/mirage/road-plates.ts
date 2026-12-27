import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { between, seededRandom } from '../random.ts';
import { LAMPS, ROAD_SUN } from './finish.ts';
import { glslNumber as n, glslVector as v } from './glsl.ts';
import type { Tile } from './tiles.ts';

export const ROAD_PLATES = {
  luma: [0.2126, 0.7152, 0.0722],
  seed: 4127,
  sides: 4,
  corner: [0.02, 0.74],
  side: [0.02, 0.46],
  knots: [1 / 3, 2 / 3],
  least: 0.05,
  shut: 0.85,
  sun: { from: 0.11, by: 4 },
  opens: 0.12,
  freed: 0.45,
  kept: 0.6,
} as const;

export const RIM_LANES = ['aRimU', 'aRimV', 'aRimA', 'aRimB'] as const;
export type Rims = Readonly<Record<typeof RIM_LANES[number], Float32Array>>;

export function planRims(count: number): Rims {
  const { seed, sides, corner, side } = ROAD_PLATES, random = seededRandom(seed), lane = ([low, high]: readonly [number, number]): Float32Array => Float32Array.from({ length: count * sides }, () => between(random, low, high));
  return { aRimU: lane(corner), aRimV: lane(corner), aRimA: lane(side), aRimB: lane(side) };
}

export function rimPlates(geometry: THREE.BufferGeometry, rims: Rims): void {
  for (const name of RIM_LANES) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(rims[name], ROAD_PLATES.sides));
}

const BEFORE_ALL = -PLATE_WAVE.until;
export const waveFront = (station: number): number => (station < PLATE_WAVE.trigger || station >= PLATE_WAVE.until ? BEFORE_ALL : PLATE_WAVE.from + (station - PLATE_WAVE.trigger) * PLATE_WAVE.rate);
export const platePhase = (front: number, { station, delay }: Pick<Tile, 'station' | 'delay'>): number => clamp((front - station - delay) / PLATE_WAVE.flipMetres, 0, 1);

export const RIM_DECLARE = `attribute vec2 aStation; ${RIM_LANES.map((name) => `attribute vec4 ${name};`).join(' ')}`;
export const PHASE_GLSL = `clamp((uPlateFront - aStation.y) / ${n(PLATE_WAVE.flipMetres)}, 0.0, 1.0)`;

export const RIM_VERTEX = {
  declare: `${RIM_DECLARE} uniform float uPlateFront; varying vec4 vRimU; varying vec4 vRimV; varying vec4 vRimA; varying vec4 vRimB; varying vec4 vRimAt; varying float vRimOpen; varying float vRimHeld;`,
  body: `vRimU = aRimU; vRimV = aRimV; vRimA = aRimA; vRimB = aRimB; vRimAt = vec4(vec2(position.x + 0.5, 0.5 - position.z) * aPlace.zw, aPlace.zw);
float rimPhase = ${PHASE_GLSL};
vRimOpen = ${n(ROAD_PLATES.shut)} * (1.0 - smoothstep(0.0, ${n(ROAD_PLATES.opens)}, rimPhase));
vRimHeld = 1.0 - smoothstep(0.0, ${n(ROAD_PLATES.freed)}, rimPhase);`,
} as const;

export const RIM_FRAGMENT = `varying vec4 vRimU; varying vec4 vRimV; varying vec4 vRimA; varying vec4 vRimB; varying vec4 vRimAt; varying float vRimOpen; varying float vRimHeld;
float rimLine(float at, float from, float along, float to, vec4 rim){
  vec4 spots = vec4(from, along * ${n(ROAD_PLATES.knots[0])}, along * ${n(ROAD_PLATES.knots[1])}, along - to);
  vec3 share = clamp((vec3(at) - spots.xyz) / max(spots.yzw - spots.xyz, vec3(${n(ROAD_PLATES.least)})), 0.0, 1.0);
  return rim.x + dot(share, rim.yzw - rim.xyz);
}`;

export const RIM_CUT = `float rimStart = vRimAt.y - rimLine(vRimAt.x, vRimU.x, vRimAt.z, vRimU.y, vec4(vRimV.x, vRimA.x, vRimB.x, vRimV.y));
float rimRight = vRimAt.z - vRimAt.x - rimLine(vRimAt.y, vRimV.y, vRimAt.w, vRimV.z, vec4(vRimU.y, vRimA.y, vRimB.y, vRimU.z));
float rimEnd = vRimAt.w - vRimAt.y - rimLine(vRimAt.x, vRimU.w, vRimAt.z, vRimU.z, vec4(vRimV.w, vRimB.z, vRimA.z, vRimV.z));
float rimLeft = vRimAt.x - rimLine(vRimAt.y, vRimV.x, vRimAt.w, vRimV.w, vec4(vRimU.x, vRimB.w, vRimA.w, vRimU.w));
if (min(min(rimStart, rimRight), min(rimEnd, rimLeft)) < -vRimOpen) discard;`;

export const PLATE_HELD = `mix(${n(ROAD_PLATES.kept)}, 1.0, vRimHeld)`;

const { sheen } = LAMPS, { sun } = ROAD_PLATES, LUMA = v(ROAD_PLATES.luma);
export const PLATE_LIT = `reflectedLight.directDiffuse *= mix(${n(ROAD_SUN.day)}, 1.0, max(uTurn, uDusk));
reflectedLight.directDiffuse *= mix(1.0 / (1.0 + max(dot(reflectedLight.directDiffuse, ${LUMA}) - ${n(sun.from)}, 0.0) * ${n(sun.by)}), 1.0, vRimHeld);
reflectedLight.directSpecular *= mix(${v(sheen.cool)}, vec3(1.0), uTurn);
float plateSheen = max(reflectedLight.directSpecular.r, max(reflectedLight.directSpecular.g, reflectedLight.directSpecular.b));
reflectedLight.directSpecular *= mirageShine.x / (1.0 + max(plateSheen - mix(${sheen.from.map(n).join(', ')}, uTurn), 0.0) * mix(${sheen.soft.map(n).join(', ')}, uTurn));
radiance = mix(vec3(dot(radiance, ${LUMA})), radiance, mix(${n(sheen.skyHue)}, 1.0, uTurn));
radiance *= mix(vec3(1.0), ${v(sheen.night)}, uTurn) * mirageShine.y;`;
