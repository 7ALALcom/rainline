import type * as THREE from 'three';
import { smoothAt, type Key, type Keys } from '../../../sim/mirage/voyage.ts';
import { smoothstep } from '../../../sim/math.ts';
import type { RealmLight } from './realm.ts';

export type Triple = readonly [number, number, number];
type Row = readonly [at: number, tint: Triple];
type Tint = readonly [Keys, Keys, Keys];

const REFRACTS = 1.333;

export function refracted([x, y, z]: Triple): Triple {
  const size = Math.hypot(x, y, z), beside = Math.hypot(x, z), sine = beside / size / REFRACTS;
  return [x / beside * sine, Math.sqrt(1 - sine * sine), z / beside * sine];
}

export const EVENING: Triple = [0.86, 0.2, 0.32];
export const SEA_SUN: Triple = refracted(EVENING);

const channel = ([first, ...rest]: readonly [Row, ...Row[]], slot: 0 | 1 | 2): Keys => {
  const pick = ([at, tint]: Row): Key => [at, tint[slot]];
  return [pick(first), ...rest.map(pick)];
};
const tint = (...rows: [Row, ...Row[]]): Tint => [channel(rows, 0), channel(rows, 1), channel(rows, 2)];

export const SEA_LIGHT = {
  sun: tint([40, [1, 0.92, 0.76]], [130, [1, 0.93, 0.79]], [330, [1, 0.95, 0.82]], [440, [0.7, 0.88, 0.95]], [520, [0.3, 0.7, 0.95]]),
  sunPower: [[40, 3.5], [130, 3.3], [330, 3.3], [420, 2.8], [480, 1.3], [545, 0]] as Keys,
  up: tint([40, [0.1, 0.4, 0.45]], [130, [0.1, 0.42, 0.5]], [330, [0.095, 0.42, 0.5]], [440, [0.06, 0.34, 0.45]], [500, [0.014, 0.1, 0.16]], [560, [0.003, 0.018, 0.032]], [620, [0.0016, 0.006, 0.011]]),
  mid: tint([40, [0.03, 0.235, 0.29]], [130, [0.016, 0.15, 0.225]], [330, [0.012, 0.125, 0.21]], [440, [0.007, 0.08, 0.15]], [500, [0.003, 0.024, 0.05]], [560, [0.0018, 0.0075, 0.015]], [620, [0.0016, 0.0036, 0.0062]]),
  down: tint([40, [0.007, 0.075, 0.125]], [130, [0.01, 0.09, 0.14]], [330, [0.008, 0.075, 0.13]], [440, [0.002, 0.02, 0.05]], [500, [0.001, 0.005, 0.013]], [560, [0.0012, 0.0024, 0.0046]], [620, [0.0024, 0.002, 0.0022]]),
  lobe: tint([40, [0.16, 0.25, 0.21]], [130, [0.07, 0.2, 0.19]], [440, [0.02, 0.09, 0.12]], [520, [0, 0, 0]]),
  shafts: tint([40, [0.62, 0.98, 0.88]], [130, [0.4, 0.8, 0.78]], [330, [0.32, 0.7, 0.72]], [440, [0.12, 0.36, 0.45]], [510, [0, 0, 0]]),
  take: tint([40, [0.017, 0.002, 0.003]], [440, [0.018, 0.0025, 0.002]], [560, [0.02, 0.007, 0.004]]),
  thick: [[40, 0.0145], [130, 0.0155], [400, 0.0162], [470, 0.0185], [540, 0.0215], [600, 0.0225], [640, 0.0195]] as Keys,
  caustics: [[40, 1], [380, 0.95], [450, 0.6], [500, 0]] as Keys,
  mist: [[440, 0], [540, 1], [660, 1]] as Keys,
  environment: [[40, 1.1], [130, 1], [440, 0.95], [560, 1], [650, 1.1]] as Keys,
  exposure: [[40, 0.92], [130, 1.02], [400, 1.06], [500, 1.35], [580, 1.7], [660, 1.7]] as Keys,
  bloom: [[40, 2.4], [440, 2], [560, 5], [660, 6]] as Keys,
  lamps: [432, 520],
  share: [438, 575],
} as const;

export interface WaterTints {
  readonly uWaterUp: THREE.IUniform<THREE.Color>;
  readonly uWaterMid: THREE.IUniform<THREE.Color>;
  readonly uWaterDown: THREE.IUniform<THREE.Color>;
  readonly uWaterLobe: THREE.IUniform<THREE.Color>;
  readonly uWaterTake: THREE.IUniform<THREE.Color>;
  readonly uShafts: THREE.IUniform<THREE.Color>;
  readonly uWaterThick: THREE.IUniform<number>;
  readonly uCaustic: THREE.IUniform<number>;
  readonly uMist: THREE.IUniform<number>;
}

const paint = ([r, g, b]: Tint, v: number, into: THREE.Color): THREE.Color => into.setRGB(smoothAt(r, v), smoothAt(g, v), smoothAt(b, v));

export function lightTheSea(v: number, light: RealmLight, water: WaterTints): void {
  const at = SEA_LIGHT;
  light.sun.set(...SEA_SUN);
  paint(at.sun, v, light.sunColour);
  light.sunIntensity = smoothAt(at.sunPower, v);
  paint(at.up, v, water.uWaterUp.value);
  paint(at.mid, v, water.uWaterMid.value);
  paint(at.down, v, water.uWaterDown.value);
  paint(at.lobe, v, water.uWaterLobe.value);
  paint(at.shafts, v, water.uShafts.value);
  paint(at.take, v, water.uWaterTake.value);
  water.uWaterThick.value = light.fogDensity = smoothAt(at.thick, v);
  water.uCaustic.value = smoothAt(at.caustics, v);
  water.uMist.value = smoothAt(at.mist, v);
  light.fog.copy(water.uWaterMid.value);
  light.background.copy(water.uWaterMid.value);
  light.environment = smoothAt(at.environment, v);
  light.exposure = smoothAt(at.exposure, v);
  light.bloomCeiling = smoothAt(at.bloom, v);
  light.lampDay = 1 - smoothstep(at.lamps[0], at.lamps[1], v);
  light.share = smoothstep(at.share[0], at.share[1], v);
}

export const SEA_SKIES = {
  reef: { up: [0.52, 0.86, 0.92], level: [0.1, 0.27, 0.35], down: [0.2, 0.25, 0.23], sun: [1.6, 1.6, 1.3], tight: 9 },
  deep: { up: [0.07, 0.17, 0.25], level: [0.06, 0.082, 0.1], down: [0.4, 0.2, 0.085], sun: [0, 0, 0], tight: 9 },
} as const;

export function paintSky({ up, level, down, sun, tight }: { readonly up: Triple; readonly level: Triple; readonly down: Triple; readonly sun: Triple; readonly tight: number }) {
  return (way: THREE.Vector3, into: THREE.Color): void => {
    const rise = way.y > 0 ? way.y ** 0.7 : (-way.y) ** 0.6, to = way.y > 0 ? up : down, facing = Math.max(0, way.x * SEA_SUN[0] + way.y * SEA_SUN[1] + way.z * SEA_SUN[2]) ** tight;
    into.setRGB(level[0] + (to[0] - level[0]) * rise + sun[0] * facing, level[1] + (to[1] - level[1]) * rise + sun[1] * facing, level[2] + (to[2] - level[2]) * rise + sun[2] * facing);
  };
}
