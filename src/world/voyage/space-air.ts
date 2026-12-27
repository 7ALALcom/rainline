import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { PLANET } from './space-plan.ts';

export const AIR = {
  top: 100,
  blue: { spread: [0.0043, 0.01215, 0.0276], tall: 9.6 },
  haze: { spread: 0.0021, swallows: 0.0024, tall: 1.35, forward: 0.78 },
  ozone: { swallows: [0.00065, 0.00188, 0.000085], at: 25, wide: 15 },
  again: { share: [0.036, 0.062, 0.085], lifts: 9, leans: 0.05 },
  steps: { desktop: 12, phone: 8 },
  table: { wide: 128, tall: 48, steps: 28, edge: 0.03, sinks: [-9, 0], rows: 4 },
  sunlight: { steps: 24 },
} as const;

const { radius } = PLANET;

const heightAlong = (height: number, rise: number, along: number): number => {
  const from = radius + height;
  return (height * (2 * radius + height) + 2 * from * rise * along + along * along) / (Math.sqrt(Math.max(from * from + 2 * from * rise * along + along * along, 1)) + radius);
};

export function sunlightLeft(height: number, rise: number, steps: number, into: THREE.Color): THREE.Color {
  const { top, blue, haze, ozone, table } = AIR, from = radius + height, b = from * rise, room = b * b - (height - top) * (2 * radius + height + top);
  if (room <= 0 || (height > top && b > 0)) return into.setRGB(1, 1, 1);
  const start = Math.max(0, -b - Math.sqrt(room)), end = -b + Math.sqrt(room), step = (end - start) / steps;
  let scattered = 0, hazed = 0, absorbed = 0;
  for (let i = 0; i < steps; i++) {
    const high = Math.max(heightAlong(height, rise, start + (i + 0.5) * step), 0);
    scattered += Math.exp(-high / blue.tall) * step;
    hazed += Math.exp(-high / haze.tall) * step;
    absorbed += Math.max(0, 1 - Math.abs(high - ozone.at) / ozone.wide) * step;
  }
  const lowest = b < 0 ? heightAlong(height, rise, -b) : height, clear = smoothstep(table.sinks[0], table.sinks[1], lowest), taken = haze.swallows * hazed;
  return into.setRGB(
    clear * Math.exp(-blue.spread[0] * scattered - taken - ozone.swallows[0] * absorbed),
    clear * Math.exp(-blue.spread[1] * scattered - taken - ozone.swallows[1] * absorbed),
    clear * Math.exp(-blue.spread[2] * scattered - taken - ozone.swallows[2] * absorbed),
  );
}

const lowestRise = (height: number): number => -Math.sqrt(height * (2 * radius + height)) / (radius + height);

export function riseInTable(across: number, height: number): number {
  const low = lowestRise(height), { edge } = AIR.table;
  return Math.min(across * across * (1 - low + edge) + low - edge, 1);
}

export function* airTable(): Generator<void, THREE.DataTexture> {
  const { wide, tall, steps, rows } = AIR.table, data = new Uint16Array(wide * tall * 4), left = new THREE.Color();
  for (let row = 0; row < tall; row++) {
    const height = AIR.top * (row / (tall - 1)) ** 2;
    for (let column = 0; column < wide; column++) {
      sunlightLeft(height, riseInTable(column / (wide - 1), height), steps, left);
      data.set([left.r, left.g, left.b, 1].map((value) => THREE.DataUtils.toHalfFloat(clamp(value, 0, 1))), (row * wide + column) * 4);
    }
    if (row % rows === rows - 1) yield;
  }
  const table = new THREE.DataTexture(data, wide, tall, THREE.RGBAFormat, THREE.HalfFloatType);
  table.magFilter = table.minFilter = THREE.LinearFilter;
  table.needsUpdate = true;
  return table;
}

const { top, blue, haze, ozone, again, table } = AIR;

export const AIR_GLSL = `const float R = ${number(radius)}, TOP = ${number(top)};
uniform sampler2D tAir;
uniform vec3 uUp, uSun;
uniform float uHigh, uPower;
vec3 sunThrough(float high, float rise){
  float h = clamp(high, 0.0, TOP), low = -sqrt(h * (2.0 * R + h)) / (R + h);
  float across = sqrt(clamp((rise - low + ${number(table.edge)}) / (1.0 - low + ${number(table.edge)}), 0.0, 1.0));
  vec2 size = vec2(${number(table.wide)}, ${number(table.tall)});
  return texture2D(tAir, (vec2(across, sqrt(h / TOP)) * (size - 1.0) + 0.5) / size).rgb;
}
vec3 airAt(float high){
  float h = max(high, 0.0);
  return vec3(exp(-h / ${number(blue.tall)}), exp(-h / ${number(haze.tall)}), max(0.0, 1.0 - abs(h - ${number(ozone.at)}) / ${number(ozone.wide)}));
}
vec3 between(vec3 a, vec3 b){
  vec3 larger = max(a, b), smaller = min(a, b), gap = log((larger + 1e-9) / (smaller + 1e-9));
  return mix((larger - smaller) / max(gap, vec3(1e-4)), (a + b) * 0.5, step(gap, vec3(0.02)));
}
vec3 airGlow(vec3 way, float from, float to, float facing, out vec3 through){
  float r0 = R + uHigh, mu = dot(way, uUp), sunUp = dot(uSun, uUp), away = uHigh * (2.0 * R + uHigh), span = (to - from) / float(STEPS);
  float g = ${number(haze.forward)}, spreadBlue = 0.0596831 * (1.0 + facing * facing), spreadHaze = 0.1193662 * (1.0 - g * g) * (1.0 + facing * facing) / ((2.0 + g * g) * pow(max(1.0 + g * g - 2.0 * g * facing, 1e-3), 1.5));
  vec3 glow = vec3(0.0), kept = vec3(1.0);
  float first = (away + 2.0 * r0 * mu * from + from * from) / (sqrt(max(r0 * r0 + 2.0 * r0 * mu * from + from * from, 1.0)) + R);
  vec3 before = airAt(first);
  for (int i = 0; i < STEPS; i++) {
    float at = from + span * (float(i) + 1.0), middle = at - span * 0.5;
    float high = (away + 2.0 * r0 * mu * at + at * at) / (sqrt(max(r0 * r0 + 2.0 * r0 * mu * at + at * at, 1.0)) + R);
    float centre = (away + 2.0 * r0 * mu * middle + middle * middle) / (sqrt(max(r0 * r0 + 2.0 * r0 * mu * middle + middle * middle, 1.0)) + R);
    vec3 after = airAt(high), amount = between(before, after) * span;
    amount.z = airAt(centre).z * span;
    vec3 scattered = ${vector(blue.spread)} * amount.x;
    float hazed = ${number(haze.spread)} * amount.y;
    vec3 taken = scattered + vec3(${number(haze.swallows)} * amount.y) + ${vector(ozone.swallows)} * amount.z, left = exp(-taken);
    float rise = (r0 * sunUp + middle * facing) / (R + max(centre, 0.0));
    vec3 light = sunThrough(centre, rise) * (scattered * spreadBlue + hazed * spreadHaze);
    light += sunThrough(max(centre, 0.0) + ${number(again.lifts)}, rise + ${number(again.leans)}) * ${vector(again.share)} * (scattered + hazed);
    glow += kept * light * (1.0 - left) / max(taken, vec3(1e-6));
    kept *= left;
    before = after;
  }
  through = kept;
  return glow * uPower;
}`;
