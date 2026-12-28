import { smoothstep } from '../../../sim/math.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { MARK } from '../../../sim/mirage/voyage.ts';
import { voyageAlong } from '../../../sim/mirage/voyage-path.ts';
import type { Route } from '../../road-route.ts';
import type { GradeLook } from '../../render/world-grade.ts';
import { glslNumber as n, glslVector as vec } from './glsl.ts';

export const AFTERGLOW = {
  runout: { reverse: 32, hold: 62, margin: 4 },
  dayTint: [1.08, 0.94, 1.04],
  probeTint: [0.74, 0.96, 0.98],
  fog: [0.39, 0.318, 0.334],
  sun: 0xffb49d,
  moon: 'voyage/space/moon.webp',
  near: { way: [-0.305, 0.328, -0.894], radius: 0.093, tint: [0.71, 1, 0.91] },
  far: { east: 0.173, drop: 0.051, radius: 0.042, tint: [1.32, 0.56, 0.26] },
  mint: [0.59, 1.19, 1.11],
  copper: [1.39, 0.89, 0.783],
  sky: { horizon: [0.01, 0.28], veil: [0.006, 0.13], cloud: [0.14, 0.43], neutral: 0.43 },
  lunar: { cone: 0.98, glow: 0.053, fall: 2.8, rim: 0.997, terminator: [-0.08, 0.22], gain: 0.86, floor: 0.015 },
  look: { shadows: [0.87, 1.055, 1.09], lights: [1.075, 0.98, 0.99], contrast: 1.14, saturation: 1.07, vibrance: 0.24, bright: [1.36, 0, 0.06], pale: 0.18, yellow: 0.45, leaves: 1 } satisfies GradeLook,
} as const;

export function afterglowAt(route?: Pick<Route, 'way' | 'along' | 'touchdown'>): number {
  if (route?.way === 'voyage') return smoothstep(MARK.wings - AFTERGLOW.runout.reverse, MARK.wings, voyageAlong(route.along));
  if (route?.way !== 'sky' || route.touchdown === undefined) return 0;
  const { along, touchdown } = route, { reverse, hold, margin } = AFTERGLOW.runout;
  return smoothstep(touchdown - reverse, touchdown, along) * (1 - smoothstep(touchdown + hold, SKY.merges - margin, along));
}

const { near, far, mint, copper, lunar, sky } = AFTERGLOW;
const span = (edges: readonly [number, number]): string => edges.map(n).join(', ');

export const AFTERGLOW_GLSL = `uniform float uAfterglow;
uniform sampler2D tMoon;
vec3 moonlight(vec3 dir, vec3 axis, float radius, vec3 tint){
  if (dot(dir, axis) < ${n(lunar.cone)} || textureSize(tMoon, 0).x <= 1) return vec3(0.0);
  vec3 side = normalize(cross(axis, vec3(0.0, 1.0, 0.0))), high = cross(side, axis);
  vec2 at = vec2(dot(dir, side), dot(dir, high)) / radius;
  float radial = length(at), pixel = skyPixel / radius;
  float disc = 1.0 - smoothstep(1.0 - pixel, 1.0 + pixel, radial);
  float veil = ${n(lunar.glow)} * exp(-${n(lunar.fall)} * abs(radial - 1.0));
  if (disc <= 0.0) return tint * veil;
  float face = textureLod(tMoon, clamp(at, -${n(lunar.rim)}, ${n(lunar.rim)}) * 0.5 + 0.5, max(0.0, log2(0.5 * pixel * float(textureSize(tMoon, 0).x)))).r;
  vec3 normal = side * at.x + high * at.y - axis * sqrt(max(1.0 - dot(at, at), 0.0));
  float lit = smoothstep(${span(lunar.terminator)}, dot(normal, uDuskSun));
  return tint * (veil + disc * (face * face * ${n(lunar.gain)} + ${n(lunar.floor)}) * lit);
}
vec3 afterglow(vec3 dir, vec3 photo){
  float luma = skyLuma(photo), toward = max(dot(dir, uDuskSun), 0.0);
  float rose = max(1.0 - smoothstep(${span(sky.horizon)}, dir.y), toward * toward);
  vec3 tint = mix(${vec(mint)}, ${vec(copper)}, rose);
  vec3 sky = mix(photo, vec3(luma), ${n(sky.neutral)}) * tint;
  float clear = smoothstep(${span(sky.veil)}, dir.y) * (1.0 - smoothstep(${span(sky.cloud)}, luma));
  vec3 axis = normalize(${vec(near.way)}), east = normalize(cross(axis, vec3(0.0, 1.0, 0.0)));
  vec3 companion = normalize(axis + ${n(far.east)} * east - vec3(0.0, ${n(far.drop)}, 0.0));
  vec3 twins = moonlight(dir, axis, ${n(near.radius)}, ${vec(near.tint)});
  twins += moonlight(dir, companion, ${n(far.radius)}, ${vec(far.tint)});
  return sky + twins * clear;
}`;
