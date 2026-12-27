import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import type { SpaceState } from './space-plan.ts';

export const BURST = {
  axis: [1431.491, 0, 1266.692],
  left: [-0.5736, 0, 0.8192],
  course: [-0.8192, 0, -0.5736],
  bend: { from: 185, power: 2.43, gain: 8.34e-5 },
  shows: [2540, 2738],
  starts: 94.46,
  rises: 0.7,
  rim: 380,
  crater: 78,
  pace: 126,
  lip: { low: 122, high: 149, turn: -0.42, opens: [-0.3, 0.8], bumps: [[3, 6, 1.1], [7, 3.4, 2.3], [13, 1.5, 0.4]] },
  inner: 18.6,
  flare: [5, 9],
  head: [7, 14],
  draws: { whole: 620, most: 1230 },
  glow: [[2560, 4], [2596, -5], [2630, -26], [2680, -84], [2738, -270]],
  sun: { colour: [1, 0.47, 0.17], power: 4.6 },
  sky: { above: [0.18, 0.215, 0.275], below: [0.06, 0.06, 0.066] },
  lava: [3.4, 0.78, 0.11],
  haze: { colour: [0.2, 0.165, 0.16], over: 3400 },
  flashes: [
    { at: 2606, turn: 2.5, high: 37, strong: 0.8 }, { at: 2634, turn: 3.6, high: 43, strong: 1 },
    { at: 2667, turn: 2.45, high: 50, strong: 0.9 }, { at: 2696, turn: 3.35, high: 57, strong: 1 },
  ],
  flash: { rises: 7, falls: 34, flicker: [0.46, 0.3], colour: [0.7, 0.86, 1], bright: 1.35, reach: 8, out: 14.9 },
} as const satisfies Record<string, unknown> & { glow: Keys };

export const FLASHES = BURST.flashes.length;

const { axis, left, course, bend, lip, head, inner, flare, draws } = BURST;

export const bentAt = (y: number): number => bend.gain * Math.max(y - bend.from, 0) ** bend.power;
export const ashRise = (craftY: number): number => BURST.rises * Math.max(craftY - BURST.starts, 0);
const highShare = (angle: number): number => smoothstep(lip.opens[0], lip.opens[1], -Math.cos(angle - lip.turn));
export const lipAt = (angle: number): number => lip.low + (lip.high - lip.low) * highShare(angle) + lip.bumps.reduce((sum, [waves, tall, phase]) => sum + tall * Math.sin(waves * angle + phase), 0);
export const headAt = (angle: number): number => head[0] + (head[1] - head[0]) * highShare(angle);

export function flashAt(v: number, index: number): number {
  const flash = BURST.flashes[index];
  if (!flash) return 0;
  const { rises, falls, flicker } = BURST.flash, late = v - flash.at;
  if (late <= 0 || late >= rises + falls) return 0;
  return flash.strong * smoothstep(0, rises, late) * (1 - smoothstep(rises * 0.6, rises + falls, late)) * (1 - flicker[1] * (0.5 + 0.5 * Math.sin(late * flicker[0] + index)));
}

export interface BurstUniforms {
  readonly uV: THREE.IUniform<number>;
  readonly uClock: THREE.IUniform<number>;
  readonly uCraftY: THREE.IUniform<number>;
  readonly uRise: THREE.IUniform<number>;
  readonly uCraterY: THREE.IUniform<number>;
  readonly uGlowY: THREE.IUniform<number>;
  readonly uSunWay: THREE.IUniform<THREE.Vector3>;
  readonly uFlash: THREE.IUniform<Float32Array>;
}

export const createBurstUniforms = (): BurstUniforms => ({
  uV: { value: BURST.shows[0] }, uClock: { value: 0 }, uCraftY: { value: BURST.starts }, uRise: { value: 0 }, uCraterY: { value: 0 }, uGlowY: { value: 0 }, uSunWay: { value: new THREE.Vector3(...left) }, uFlash: { value: new Float32Array(FLASHES) },
});

export function burstAt({ uV, uClock, uCraftY, uRise, uCraterY, uGlowY, uSunWay, uFlash }: BurstUniforms, { v, height, sun }: Pick<SpaceState, 'v' | 'height' | 'sun'>, craftY: number, seconds: number): void {
  uV.value = v;
  uClock.value = seconds;
  uCraftY.value = craftY;
  uRise.value = ashRise(craftY);
  uCraterY.value = craftY - (height * 1000 - BURST.rim);
  uGlowY.value = craftY + smoothAt(BURST.glow, v);
  uSunWay.value.copy(sun);
  for (let i = 0; i < FLASHES; i++) uFlash.value[i] = flashAt(v, i);
}

export const burstShown = (v: number): boolean => v > BURST.shows[0] && v < BURST.shows[1];

export function flashSpot(index: number, into: THREE.Vector3): THREE.Vector3 {
  const flash = BURST.flashes[index], turn = flash?.turn ?? 0, out = BURST.flash.out;
  return into.set(axis[0], flash?.high ?? 0, axis[2]).addScaledVector(toLeft, Math.cos(turn) * out).addScaledVector(toCourse, Math.sin(turn) * out);
}

const toLeft = new THREE.Vector3(...left), toCourse = new THREE.Vector3(...course), spot = new THREE.Vector3();
const flashPlaces = (): string => BURST.flashes.map((_, i) => vector(flashSpot(i, spot).toArray().map((n) => Number(n.toFixed(3))))).join(', ');

export const BURST_GLSL = `uniform float uV, uClock, uCraftY, uRise, uCraterY, uGlowY;
uniform vec3 uSunWay;
uniform float uFlash[${FLASHES}];
const vec3 AXIS = ${vector(axis)}, TO_LEFT = ${vector(left)}, TO_COURSE = ${vector(course)};
const vec3 FLASH_AT[${FLASHES}] = vec3[${FLASHES}](${flashPlaces()});
const vec3 SUN_TONE = ${vector(BURST.sun.colour.map((part) => part * BURST.sun.power))}, SKY_ABOVE = ${vector(BURST.sky.above)}, SKY_BELOW = ${vector(BURST.sky.below)}, LAVA_TONE = ${vector(BURST.lava)}, HAZE_TONE = ${vector(BURST.haze.colour)};
float bentAt(float y){ return ${number(bend.gain)} * pow(max(y - ${number(bend.from)}, 0.0), ${number(bend.power)}); }
float highShare(float turn){ return smoothstep(${number(lip.opens[0])}, ${number(lip.opens[1])}, -cos(turn - (${number(lip.turn)}))); }
float lipAt(float turn){ return mix(${number(lip.low)}, ${number(lip.high)}, highShare(turn)) + ${lip.bumps.map(([waves, tall, phase]) => `${number(tall)} * sin(turn * ${number(waves)} + ${number(phase)})`).join(' + ')} + uRise; }
float headAt(float turn){ return mix(${number(head[0])}, ${number(head[1])}, highShare(turn)); }
vec3 outAt(float turn){ return TO_LEFT * cos(turn) + TO_COURSE * sin(turn); }
vec3 nearer(vec3 place){
  vec3 way = place - cameraPosition;
  float metres = max(length(way), 0.01), beyond = max(metres - ${number(draws.whole)}, 0.0);
  return cameraPosition + way * ((min(metres, ${number(draws.whole)}) + ${number(draws.most - draws.whole)} * (1.0 - exp(-beyond / ${number(draws.most - draws.whole)}))) / metres);
}
vec3 hazed(vec3 colour, float metres){ return mix(HAZE_TONE, colour, exp(-metres / ${number(BURST.haze.over)})); }
vec3 flashLight(vec3 place, vec3 normal){
  float sum = 0.0;
  for (int i = 0; i < ${FLASHES}; i++) {
    if (uFlash[i] <= 0.0) continue;
    vec3 to = FLASH_AT[i] + vec3(0.0, ${number(BURST.starts)} + uRise, 0.0) - place;
    float square = dot(to, to);
    sum += uFlash[i] * (0.35 + 0.65 * max(dot(normal, to) / sqrt(max(square, 0.01)), 0.0)) / (1.0 + square / ${number(BURST.flash.reach ** 2)});
  }
  return ${vector(BURST.flash.colour)} * sum * ${number(BURST.flash.bright)};
}`;

