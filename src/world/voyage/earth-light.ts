import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import type { Half } from '../../../sim/mirage/voyage-path.ts';
import type { EarthUniforms } from './earth-glsl.ts';
import { drillingAt, lumps, moodAt, type Mood, type MoodMix, type Triple } from './earth-plan.ts';
import type { Basis, RealmLight, RealmTools } from './realm.ts';

export interface Surround {
  readonly ahead: Triple;
  readonly beside: Triple;
  readonly behind: Triple;
  readonly narrow: readonly [ahead: number, behind: number];
}

export interface MoodLight {
  readonly sun: Triple;
  readonly sunColour: Triple;
  readonly sunIntensity: number;
  readonly environment: number;
  readonly exposure: number;
  readonly bloom: number;
  readonly dim: Triple;
  readonly lit: Triple;
  readonly litAhead: number;
  readonly air: readonly [density: number, from: number];
  readonly lamps: number;
  readonly floods: readonly [strength: number, reach: number];
  readonly haze: number;
  readonly sky: Triple;
  readonly around: Surround;
}

const NO_SKY: Triple = [0.004, 0.004, 0.005];

export const MOODS: Readonly<Record<Mood, MoodLight>> = {
  clay: {
    sun: [0.3, 0.5, -0.8], sunColour: [1, 0.93, 0.8], sunIntensity: 2.1, environment: 1, exposure: 1.15, bloom: 3,
    dim: [0.022, 0.02, 0.017], lit: [0.11, 0.1, 0.085], litAhead: 1, air: [0.03, 5], lamps: 0.05, floods: [0.75, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [0.34, 0.31, 0.27], beside: [0.05, 0.05, 0.05], behind: [0.19, 0.19, 0.2], narrow: [1.6, 1.2] },
  },
  bore: {
    sun: [0.3, 0.5, -0.8], sunColour: [1, 0.93, 0.8], sunIntensity: 2.3, environment: 1, exposure: 1.15, bloom: 3,
    dim: [0.018, 0.016, 0.014], lit: [0.12, 0.1, 0.075], litAhead: 1, air: [0.017, 5], lamps: 0.05, floods: [0.75, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [0.36, 0.32, 0.26], beside: [0.05, 0.05, 0.05], behind: [0.19, 0.19, 0.2], narrow: [1.6, 1.2] },
  },
  gallery: {
    sun: [0.34, 0.5, -0.78], sunColour: [1, 0.94, 0.82], sunIntensity: 1.6, environment: 1, exposure: 1.15, bloom: 3,
    dim: [0.012, 0.012, 0.012], lit: [0.045, 0.043, 0.036], litAhead: 1, air: [0.014, 6], lamps: 0.55, floods: [0.9, 21], haze: 0, sky: NO_SKY,
    around: { ahead: [0.1, 0.095, 0.08], beside: [0.03, 0.03, 0.03], behind: [0.17, 0.175, 0.19], narrow: [1.4, 1.2] },
  },
  crystals: {
    sun: [0.42, 0.6, -0.68], sunColour: [0.94, 0.98, 1], sunIntensity: 1.3, environment: 1, exposure: 1.15, bloom: 2.4,
    dim: [0.0075, 0.0095, 0.0105], lit: [0.04, 0.052, 0.056], litAhead: 1, air: [0.0058, 14], lamps: 0.9, floods: [1.15, 92], haze: 0.019, sky: NO_SKY,
    around: { ahead: [0.3, 0.35, 0.37], beside: [0.075, 0.086, 0.09], behind: [0.33, 0.35, 0.355], narrow: [1.4, 1.2] },
  },
  hot: {
    sun: [0.3, 0.5, -0.8], sunColour: [1, 0.86, 0.68], sunIntensity: 2, environment: 1, exposure: 1.15, bloom: 3.4,
    dim: [0.022, 0.012, 0.008], lit: [0.18, 0.062, 0.02], litAhead: 1, air: [0.02, 4], lamps: 0.05, floods: [0.6, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [0.62, 0.27, 0.1], beside: [0.08, 0.045, 0.034], behind: [0.17, 0.15, 0.14], narrow: [1.6, 1.2] },
  },
  magma: {
    sun: [0.36, 0.42, 0.83], sunColour: [1, 0.42, 0.12], sunIntensity: 0.8, environment: 1, exposure: 1.05, bloom: 1.9,
    dim: [0.013, 0.006, 0.004], lit: [0.085, 0.014, 0.0025], litAhead: 1, air: [0.0042, 26], lamps: 0.8, floods: [0.5, 34], haze: 0.0014, sky: NO_SKY,
    around: { ahead: [0.8, 0.22, 0.036], beside: [0.06, 0.02, 0.009], behind: [0.14, 0.12, 0.12], narrow: [1.8, 1] },
  },
  mantle: {
    sun: [0.24, 0.62, 0.72], sunColour: [1, 0.36, 0.1], sunIntensity: 1.9, environment: 1, exposure: 1.06, bloom: 3.4,
    dim: [0.055, 0.01, 0.003], lit: [0.4, 0.062, 0.009], litAhead: 1, air: [0.022, 4], lamps: 0.05, floods: [0.4, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [1.5, 0.3, 0.05], beside: [0.4, 0.085, 0.02], behind: [0.2, 0.13, 0.11], narrow: [1.6, 1.4] },
  },
  melt: {
    sun: [0.24, 0.62, 0.72], sunColour: [1, 0.68, 0.34], sunIntensity: 1.3, environment: 1, exposure: 1, bloom: 1.5,
    dim: [0.3, 0.1, 0.02], lit: [0.8, 0.36, 0.09], litAhead: 1, air: [0.02, 5], lamps: 0, floods: [0, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [1.4, 0.72, 0.22], beside: [0.55, 0.21, 0.05], behind: [0.13, 0.07, 0.045], narrow: [1.6, 1.4] },
  },
  core: {
    sun: [0.3, 0.44, 0.85], sunColour: [1, 0.78, 0.46], sunIntensity: 2.2, environment: 1, exposure: 0.95, bloom: 1.3,
    dim: [0.3, 0.05, 0.004], lit: [0.95, 0.4, 0.07], litAhead: 1, air: [0.0015, 40], lamps: 0, floods: [0, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [1.5, 0.84, 0.32], beside: [0.3, 0.075, 0.01], behind: [0.045, 0.014, 0.008], narrow: [2, 1] },
  },
  cooling: {
    sun: [0.34, 0.6, -0.72], sunColour: [1, 0.62, 0.28], sunIntensity: 1.5, environment: 1, exposure: 0.98, bloom: 1.3,
    dim: [0.12, 0.02, 0.003], lit: [0.6, 0.2, 0.035], litAhead: -1, air: [0.0015, 40], lamps: 0.1, floods: [0, 15], haze: 0, sky: NO_SKY,
    around: { ahead: [0.42, 0.17, 0.05], beside: [0.28, 0.07, 0.01], behind: [0.62, 0.26, 0.06], narrow: [1.4, 1.4] },
  },
  throat: {
    sun: [0.3, 0.58, -0.76], sunColour: [1, 0.42, 0.13], sunIntensity: 2.8, environment: 1, exposure: 1.12, bloom: 3.6,
    dim: [0.022, 0.018, 0.016], lit: [0.24, 0.08, 0.026], litAhead: -1, air: [0.0046, 16], lamps: 0.7, floods: [0.5, 24], haze: 0.005, sky: [0.18, 0.225, 0.236],
    around: { ahead: [0.22, 0.262, 0.272], beside: [0.2, 0.09, 0.055], behind: [2.8, 0.86, 0.17], narrow: [1.4, 1.6] },
  },
  crater: {
    sun: [0.3, 0.58, -0.76], sunColour: [1, 0.5, 0.2], sunIntensity: 2.2, environment: 1, exposure: 1.12, bloom: 3.6,
    dim: [0.09, 0.1, 0.104], lit: [0.4, 0.2, 0.1], litAhead: -1, air: [0.005, 14], lamps: 0.6, floods: [0.3, 20], haze: 0.004, sky: [0.2, 0.25, 0.262],
    around: { ahead: [0.46, 0.55, 0.575], beside: [0.3, 0.26, 0.25], behind: [2.2, 0.7, 0.16], narrow: [1, 1.6] },
  },
};

const NAMES = Object.keys(MOODS) as Mood[];
const PATCHES = { scale: 2.6, least: 0.72, most: 1.34 } as const;
const HALF_OF: Readonly<Record<Mood, Half>> = { clay: 'down', bore: 'down', gallery: 'down', crystals: 'down', hot: 'down', magma: 'down', mantle: 'down', melt: 'down', core: 'down', cooling: 'home', throat: 'home', crater: 'home' };

export function paintSurround({ ahead, beside, behind, narrow }: Surround, along: number, patch: number, into: { r: number; g: number; b: number }): void {
  const front = Math.max(along, 0) ** narrow[0], back = Math.max(-along, 0) ** narrow[1], side = 1 - Math.max(front, back);
  const uneven = lerp(PATCHES.least, PATCHES.most, patch);
  into.r = (beside[0] * side + ahead[0] * front + behind[0] * back) * uneven;
  into.g = (beside[1] * side + ahead[1] * front + behind[1] * back) * uneven;
  into.b = (beside[2] * side + ahead[2] * front + behind[2] * back) * uneven;
}

export type MoodTextures = Readonly<Record<Mood, THREE.Texture>>;

export function* paintMoods({ environment }: Pick<RealmTools, 'environment'>): Generator<void, MoodTextures> {
  const made: Partial<Record<Mood, THREE.Texture>> = {};
  for (const name of NAMES) {
    const sign = HALF_OF[name] === 'down' ? -1 : 1, { around } = MOODS[name], { scale } = PATCHES;
    made[name] = environment((way, into) => { paintSurround(around, way.y * sign, lumps(way.x * scale + 9, way.y * scale + 9, way.z * scale + 9), into); });
    yield;
  }
  const { clay, bore, gallery, crystals, hot, magma, mantle, melt, core, cooling, throat, crater } = made;
  if (!clay || !bore || !gallery || !crystals || !hot || !magma || !mantle || !melt || !core || !cooling || !throat || !crater) throw new Error('a mood of the earth has no light picture');
  return { clay, bore, gallery, crystals, hot, magma, mantle, melt, core, cooling, throat, crater };
}

export interface MoodState {
  readonly mix: MoodMix;
  floods: number;
  floodReach: number;
  lamps: number;
  drilling: number;
}

export const freshMood = (): MoodState => ({ mix: { from: 'clay', to: 'clay', share: 0 }, floods: 0, floodReach: 1, lamps: 0, drilling: 0 });

const FLICKER = { deep: 0.13, rates: [23, 37.7, 11.3] } as const;
export const flicker = (seconds: number): number => 1 + FLICKER.deep * (Math.sin(seconds * FLICKER.rates[0]) * 0.5 + Math.sin(seconds * FLICKER.rates[1] + 1) * 0.3 + Math.sin(seconds * FLICKER.rates[2] + 2) * 0.2);

const mixInto = (colour: THREE.Color, a: Triple, b: Triple, share: number): void => { colour.setRGB(lerp(a[0], b[0], share), lerp(a[1], b[1], share), lerp(a[2], b[2], share)); };

export function lightAt(v: number, seconds: number, { left, up, forward }: Basis, textures: MoodTextures, light: RealmLight, uniforms: EarthUniforms, state: MoodState): void {
  const { from, to, share } = moodAt(v, state.mix), a = MOODS[from], b = MOODS[to], pick = (read: (mood: MoodLight) => number): number => lerp(read(a), read(b), share);
  state.drilling = drillingAt(v);
  const pulse = lerp(1, flicker(seconds), state.drilling);
  light.sun.set(0, 0, 0).addScaledVector(left, lerp(a.sun[0], b.sun[0], share)).addScaledVector(up, lerp(a.sun[1], b.sun[1], share)).addScaledVector(forward, lerp(a.sun[2], b.sun[2], share)).normalize();
  mixInto(light.sunColour, a.sunColour, b.sunColour, share);
  light.sunIntensity = pick((mood) => mood.sunIntensity) * pulse;
  light.from = textures[from];
  light.to = textures[to];
  light.share = share;
  light.environment = pick((mood) => mood.environment);
  light.exposure = pick((mood) => mood.exposure);
  light.bloomCeiling = pick((mood) => mood.bloom);
  mixInto(light.background, a.sky, b.sky, share);
  mixInto(light.fog, a.dim, b.dim, share);
  mixInto(uniforms.uAirDim.value, a.dim, b.dim, share);
  mixInto(uniforms.uAirLit.value, a.lit, b.lit, share);
  uniforms.uAirWay.value.copy(forward).multiplyScalar(pick((mood) => mood.litAhead));
  uniforms.uAir.value.set(pick((mood) => mood.air[0]), pick((mood) => mood.air[1]));
  uniforms.uHaze.value = pick((mood) => mood.haze);
  state.floods = pick((mood) => mood.floods[0]);
  state.floodReach = pick((mood) => mood.floods[1]);
  state.lamps = pick((mood) => mood.lamps);
  uniforms.uRockLamps.value = clamp(state.lamps, 0, 1);
  light.lampDay = 1 - uniforms.uRockLamps.value;
}
