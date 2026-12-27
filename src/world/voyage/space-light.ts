import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { linearAt, smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { basisAt, freshBasis, type RealmLight, type RealmTools } from './realm.ts';
import { AIR, sunlightLeft } from './space-air.ts';
import { freshSpace, limbDip, spaceAt, type SpaceState } from './space-plan.ts';

type Rgb = readonly [number, number, number];
type Span = readonly [number, number];

export const SPACE_LIGHT = {
  sun: {
    power: [[2560, 4.6], [2760, 4.4], [2860, 3.4], [2930, 0], [3380, 0], [3440, 2.8], [3500, 4], [3580, 5], [3700, 5.2], [3790, 6.8], [3980, 6.8], [4060, 4.4], [4140, 1.9], [4330, 1.9], [4440, 3.8]],
    warms: [[-0.6, 0], [0.5, 0.12], [2.4, 0.45], [7, 0.82], [15, 1]],
    dusk: [1, 0.46, 0.17], dawn: [1, 0.42, 0.13], noon: [1, 0.965, 0.92], until: 2930, lowest: 0.02, softens: [2700, 2860], softened: 0.4, breaks: [-0.7, 1.2],
  },
  moon: { from: 2930, to: 3384, power: [[2930, 0], [2985, 4.2], [3320, 4.2], [3384, 0]], colour: [0.7, 0.84, 1], way: { up: 0.72, left: 0.5, back: 0.48 } },
  exposure: [[2560, 1], [2900, 1.12], [3100, 1.22], [3380, 1.16], [3470, 1], [4000, 1], [4440, 1]],
  environment: [[2560, 1], [2760, 1.2], [2880, 3], [3440, 3], [3560, 2.4], [3700, 2.5], [3800, 3], [3980, 3], [4080, 1.3], [4440, 1]],
  lampDay: [[2560, 0.25], [2720, 0], [3400, 0], [3500, 1], [4440, 1]],
  bloom: [[2560, 2.2], [2800, 2.2], [3340, 2.4], [3420, 9], [3520, 4.4], [3700, 2.2], [4060, 2.8], [4380, 2.6], [4440, 2]],
  background: [0, 0, 0],
  scenes: [2570, 2690, 2850, 3180, 3425, 3560, 3760, 3990, 4120, 4400],
  paint: {
    lava: [2.6, 0.62, 0.1], ash: [0.09, 0.075, 0.068], duskSky: [0.13, 0.19, 0.34], duskGlow: [2.3, 0.86, 0.26], duskSea: [0.05, 0.06, 0.085],
    space: [0.006, 0.008, 0.014], stars: [0.02, 0.024, 0.034], nightEarth: [0.06, 0.06, 0.062], cities: [0.16, 0.095, 0.045], nightRim: [0.05, 0.1, 0.11],
    dayEarth: [0.36, 0.47, 0.62], dayRim: [0.75, 0.98, 1.35], dawnRim: [2.2, 0.95, 0.34], plasma: [0.54, 0.2, 0.058], daySky: [0.36, 0.62, 1.05], clouds: [0.95, 0.98, 1.02],
  },
  bands: { erupts: [2560, 2760], dusk: [2700, 2940], dawn: [3330, 3420], dawned: [3440, 3600], heats: [4000, 4120], cools: [4330, 4430], home: [4200, 4400] },
  shapes: {
    day: [-0.5, 9], limb: [-0.6, 0.6], rim: 3.5, cities: [9, 11], faces: [0.35, 0.7], dawnRim: 6, toDawn: [0.2, 0.95], sky: [-0.05, 0.1], deepens: 0.35, glow: [-0.06, 0.02], sea: [-0.05, 0.05], ash: [-0.5, 0.3], lava: [-0.95, 0.1], home: [0.44, 0.32], wake: [-0.8, 0.2],
  },
} as const satisfies Readonly<Record<string, unknown>> & { exposure: Keys };

const RIGHT_ANGLE = Math.PI / 180;
const add = (into: THREE.Color, colour: Rgb, share: number): void => { into.setRGB(into.r + colour[0] * share, into.g + colour[1] * share, into.b + colour[2] * share); };

export function paintScene(state: SpaceState): (way: THREE.Vector3, into: THREE.Color) => void {
  const { paint, bands, shapes } = SPACE_LIGHT, { v, height, up, sun, overLimb } = state, dip = limbDip(height), flat = new THREE.Vector3(sun.x, 0, sun.z).normalize();
  const within = ([from, to]: Span): number => smoothstep(from, to, v), dusk = 1 - within(bands.dusk), erupts = 1 - within(bands.erupts), dawn = within(bands.dawn) * (1 - within(bands.dawned)), hot = within(bands.heats) * (1 - within(bands.cools)), home = within(bands.home), day = v < SPACE_LIGHT.sun.until ? 0 : smoothstep(shapes.day[0], shapes.day[1], overLimb), night = (1 - dusk) * (1 - day);
  const rises = ([from, to]: Span, at: number): number => smoothstep(from, to, at), band = (rise: number, wide: number): number => Math.exp(-(((rise - 1) / wide) ** 2));
  return (way, into) => {
    const rise = Math.asin(clamp(way.dot(up), -1, 1)) / RIGHT_ANGLE + dip, below = 1 - rises(shapes.limb, rise), rim = band(rise, shapes.rim), ahead = way.dot(flat);
    add(into, paint.space, 1 - below);
    add(into, paint.stars, (1 - below) * night);
    add(into, paint.nightEarth, below * night);
    add(into, paint.cities, below * night * (0.5 + 0.5 * Math.sin(way.x * shapes.cities[0]) * Math.sin(way.z * shapes.cities[1])));
    add(into, paint.nightRim, rim * night);
    add(into, paint.dayEarth, below * day * lerp(shapes.faces[0], 1, clamp(0.5 + shapes.faces[1] * way.dot(sun), 0, 1)));
    add(into, paint.dayRim, rim * day);
    add(into, paint.dawnRim, dawn * band(rise, shapes.dawnRim) * rises(shapes.toDawn, way.dot(sun)));
    if (dusk > 0) {
      const level = clamp(way.y, 0, 1);
      add(into, paint.duskSky, dusk * rises(shapes.sky, way.y) * (1 - shapes.deepens * level));
      add(into, paint.duskGlow, dusk * rises(shapes.glow, way.y) * (1 - level) ** 3 * clamp(ahead, 0, 1) ** 4);
      add(into, paint.duskSea, dusk * (1 - rises(shapes.sea, way.y)));
      add(into, paint.ash, erupts * (1 - rises(shapes.ash, ahead)));
      add(into, paint.lava, erupts * (1 - rises(shapes.lava, way.y)));
    }
    add(into, paint.daySky, home * (1 - below) * shapes.home[0]);
    add(into, paint.clouds, home * below * shapes.home[1]);
    add(into, paint.plasma, hot * (2 - rises(shapes.wake, ahead)));
  };
}

export async function* buildSpaceLight(tools: RealmTools, light: RealmLight): AsyncGenerator<void, (state: SpaceState) => void> {
  const { scenes } = SPACE_LIGHT, pictures: THREE.Texture[] = [], still = freshSpace(), colour = new THREE.Color(), basis = freshBasis();
  for (const v of scenes) {
    pictures.push(tools.environment(paintScene(spaceAt(v, still))));
    yield;
  }
  light.from = light.to = pictures[0] ?? null;
  return (state) => {
    const { v, height, up, sun, overLimb } = state, { sun: keys, moon } = SPACE_LIGHT;
    let i = 0;
    while (i < scenes.length - 2 && v > (scenes[i + 1] ?? v)) i++;
    const from = scenes[i] ?? 0, to = scenes[i + 1] ?? from + 1;
    light.from = pictures[i] ?? null;
    light.to = pictures[i + 1] ?? null;
    light.share = smoothstep(from, to, v);
    light.sun.copy(sun);
    light.sunIntensity = Math.max(0, smoothAt(keys.power, v));
    if (v < keys.until) {
      sunlightLeft(Math.min(height, AIR.top), Math.max(sun.dot(up), keys.lowest), AIR.sunlight.steps, colour);
      light.sunColour.setRGB(...keys.dusk).lerp(colour, smoothstep(keys.softens[0], keys.softens[1], v) * keys.softened);
    } else {
      const white = linearAt(keys.warms, overLimb), [r, g, b] = keys.dawn, [x, y, z] = keys.noon;
      light.sunColour.setRGB(lerp(r, x, white), lerp(g, y, white), lerp(b, z, white));
      light.sunIntensity *= smoothstep(keys.breaks[0], keys.breaks[1], overLimb);
    }
    if (v > moon.from && v < moon.to) {
      light.sunIntensity = Math.max(0, smoothAt(moon.power, v));
      light.sunColour.setRGB(...moon.colour);
      basisAt(tools.path, v, 'home', basis);
      light.sun.copy(basis.up).multiplyScalar(moon.way.up).addScaledVector(basis.left, moon.way.left).addScaledVector(basis.forward, -moon.way.back).normalize();
    }
    light.exposure = smoothAt(SPACE_LIGHT.exposure, v);
    light.environment = smoothAt(SPACE_LIGHT.environment, v);
    light.lampDay = clamp(linearAt(SPACE_LIGHT.lampDay, v), 0, 1);
    light.bloomCeiling = smoothAt(SPACE_LIGHT.bloom, v);
    light.background.setRGB(...SPACE_LIGHT.background);
  };
}
