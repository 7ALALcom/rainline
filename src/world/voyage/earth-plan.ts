import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { MARK, VOYAGE } from '../../../sim/mirage/voyage.ts';

export type Triple = readonly [number, number, number];
export type RoomName = 'well' | 'gallery' | 'crystals' | 'magma' | 'core';
export type RockName = 'basalt' | 'limestone' | 'cracked' | 'iron' | 'sandstone';
export type Mood = 'clay' | 'bore' | 'gallery' | 'crystals' | 'hot' | 'magma' | 'mantle' | 'melt' | 'core' | 'cooling' | 'throat' | 'crater';

export const BORE = { wide: 7.8, reach: DRILL.tip, starts: 636, uneven: 0.42, ledge: { share: 0.3, deep: [0.35, 1.25], wide: 3.4, long: 5.2 } } as const;

export interface Room {
  readonly name: RoomName;
  readonly from: number;
  readonly to: number;
  readonly wide: number;
  readonly roof: number;
  readonly floor: number;
}

export const ROOMS: Readonly<Record<Exclude<RoomName, 'core'>, Room>> = {
  well: { name: 'well', from: 789, to: 813, wide: 11.5, roof: 5, floor: 4 },
  gallery: { name: 'gallery', from: 846, to: 898, wide: 17, roof: 9, floor: 7 },
  crystals: { name: 'crystals', from: MARK.crystals[0], to: MARK.crystals[1], wide: 24, roof: 24, floor: 17 },
  magma: { name: 'magma', from: MARK.lava[0], to: 1692, wide: 84, roof: 58, floor: 1 },
};

export const CORE = { wide: MARK.core[1] - VOYAGE.centre } as const;
export const THROAT = { from: MARK.core[1], to: MARK.bursts + 6, wide: 14.5, swell: 2.6, mouth: [34, 16], flare: 5, opens: 26, crater: 44 } as const;
export const LAKE = ROOMS.magma.to;

export interface Run {
  readonly from: number;
  readonly to: number;
}

export const RUNS: readonly Run[] = [
  { from: BORE.starts, to: ROOMS.well.from },
  { from: ROOMS.well.to, to: ROOMS.gallery.from },
  { from: ROOMS.gallery.to, to: ROOMS.crystals.from },
  { from: ROOMS.crystals.to, to: ROOMS.magma.from },
  { from: LAKE, to: MARK.core[0] },
];

export interface FaceState {
  at: number;
  open: number;
  drilling: number;
  rest: number;
  shown: boolean;
}

export const FACE = { opens: [-7, 1.2], clears: { by: 0.2, past: 1 }, bites: [-0.6, 5], rests: [-0.3, 3.2], bursts: [-0.4, 1.6, 5, 24] } as const;

export function faceAt(run: Run, v: number, into: FaceState): FaceState {
  const ahead = v + BORE.reach, before = RUNS[RUNS.indexOf(run) - 1];
  into.at = clamp(ahead, run.from, run.to);
  into.open = smoothstep(run.to + FACE.opens[0], run.to + FACE.opens[1], ahead);
  into.drilling = smoothstep(run.from + FACE.bites[0], run.from + FACE.bites[1], ahead) * (1 - into.open);
  into.rest = 1 - smoothstep(run.from + FACE.rests[0], run.from + FACE.rests[1], ahead);
  into.shown = into.open < 1 && ahead > (before ? before.to + FACE.opens[0] : 0);
  return into;
}

export const freshFace = (): FaceState => ({ at: 0, open: 0, drilling: 0, rest: 0, shown: false });
const scratch = freshFace();

export function cutAt(v: number): number {
  for (const run of RUNS) {
    const { at, open, shown } = faceAt(run, v, scratch);
    if (shown) return lerp(at, run.to + FACE.clears.past, smoothstep(0, FACE.clears.by, open));
  }
  return VOYAGE.metres;
}

export function drillingAt(v: number): number {
  let most = 0;
  for (const run of RUNS) most = Math.max(most, faceAt(run, v, scratch).drilling);
  return most;
}

export function biteAt(v: number): number {
  const [starts, full, eases, ends] = FACE.bursts, ahead = v + BORE.reach;
  let most = 0;
  for (const { from } of RUNS) if (from > BORE.starts) most = Math.max(most, smoothstep(from + starts, from + full, ahead) * (1 - smoothstep(from + eases, from + ends, ahead)));
  return most;
}

const dome = (share: number): number => Math.sqrt(Math.max(0, 1 - (1 - clamp(share, 0, 1)) ** 2));

export const CHASE = { far: 52, near: 18, from: 2200, to: 2530, shown: 2198 } as const;
export const chaseAt = (v: number): number => v - lerp(CHASE.far, CHASE.near, smoothstep(CHASE.from, CHASE.to, v));

export const roomRadius = ({ from, to, wide, roof, floor }: Room, v: number): number => (v <= from || v >= to ? BORE.wide : BORE.wide + (wide - BORE.wide) * dome((v - from) / roof) * dome((to - v) / floor));

export const boreRadius = (v: number): number => Math.max(roomRadius(ROOMS.well, v), roomRadius(ROOMS.gallery, v));

export function throatRadius(v: number): number {
  const { from, to, wide, swell, mouth, flare, opens, crater } = THROAT, rim = smoothstep(to - opens, to, v);
  return wide + swell * Math.sin(v / 23) * Math.sin(v / 61 + 1) + smoothstep(from + mouth[0], from, v) * mouth[1] + Math.max(0, from - v) * flare + (crater - wide) * rim * rim;
}

export function sowing(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = state + 0x6d2b79f5 >>> 0;
    let word = Math.imul(state ^ state >>> 15, 1 | state);
    word = word + Math.imul(word ^ word >>> 7, 61 | word) ^ word;
    return ((word ^ word >>> 14) >>> 0) / 4294967296;
  };
}

const spot = (x: number, y: number, z: number): number => {
  let word = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) | 0;
  word = Math.imul(word ^ word >>> 13, 1274126177);
  return ((word ^ word >>> 16) >>> 0) / 4294967296;
};

export function lumps(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), w = b * b * (3 - 2 * b), t = c * c * (3 - 2 * c);
  const near = lerp(lerp(spot(i, j, k), spot(i + 1, j, k), u), lerp(spot(i, j + 1, k), spot(i + 1, j + 1, k), u), w);
  const far = lerp(lerp(spot(i, j, k + 1), spot(i + 1, j, k + 1), u), lerp(spot(i, j + 1, k + 1), spot(i + 1, j + 1, k + 1), u), w);
  return lerp(near, far, t);
}

export const ROOM_WALL = { scale: 0.13, deep: 0.22, fine: 4.1, fineShare: 0.35, sized: 17 } as const;

export function roomWall(room: Room, v: number, angle: number): number {
  const { scale, deep, fine, fineShare, sized } = ROOM_WALL, wide = room.name === 'well' || room.name === 'gallery' ? boreRadius(v) : roomRadius(room, v), size = scale * sized / room.wide, c = Math.cos(angle) * wide * size, s = Math.sin(angle) * wide * size, z = v * size;
  const big = lumps(c + 200, s + 200, z) - 0.5, small = lumps(c * fine + 300, s * fine + 300, z * fine) - 0.5;
  return wide + (wide - BORE.wide) * deep * 2 * (big + small * fineShare);
}

export interface Ledge {
  deep: number;
  edge: number;
}

export function ledgeAt(arc: number, v: number, around: number, seed: number, into: Ledge): Ledge {
  const { share, deep, wide, long } = BORE.ledge, columns = Math.max(1, Math.round(around / wide)), x = arc / around * columns, y = v / long, i = Math.floor(x), j = Math.floor(y);
  let first = Number.POSITIVE_INFINITY, second = Number.POSITIVE_INFINITY, who = 0;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const column = ((i + di) % columns + columns) % columns, row = j + dj, px = i + di + spot(column, row, seed), py = row + spot(column, row, seed + 1), away = Math.hypot(px - x, py - y);
      if (away < first) {
        second = first;
        first = away;
        who = spot(column, row, seed + 2);
      } else if (away < second) second = away;
    }
  }
  into.edge = second - first;
  into.deep = who < share ? lerp(deep[0], deep[1], who / share) * smoothstep(0.02, 0.2, into.edge) : 0;
  return into;
}

export interface Layer {
  readonly name: string;
  readonly at: number;
  readonly rock: RockName;
  readonly tile: readonly [around: number, along: number];
  readonly dark: Triple;
  readonly light: Triple;
  readonly rough: number;
  readonly relief: number;
  readonly bands: number;
  readonly gleam: number;
}

export const LAYERS: readonly [Layer, ...Layer[]] = [
  { name: 'clay', at: 0, rock: 'iron', tile: [8, 6.4], dark: [0.035, 0.045, 0.05], light: [0.2, 0.235, 0.235], rough: 0.42, relief: 0.8, bands: 0.5, gleam: 0 },
  { name: 'sandstone', at: 726, rock: 'sandstone', tile: [7, 8], dark: [0.2, 0.062, 0.01], light: [0.72, 0.33, 0.07], rough: 0.72, relief: 1.35, bands: 0.9, gleam: 0 },
  { name: 'coal', at: 762, rock: 'basalt', tile: [9, 4.6], dark: [0.004, 0.004, 0.005], light: [0.05, 0.05, 0.056], rough: 0.2, relief: 2, bands: 0.3, gleam: 0 },
  { name: 'ironstone', at: 777, rock: 'iron', tile: [7, 7], dark: [0.06, 0.008, 0.004], light: [0.5, 0.105, 0.032], rough: 0.5, relief: 1.7, bands: 0.8, gleam: 0 },
  { name: 'limestone', at: 836, rock: 'limestone', tile: [6, 7.6], dark: [0.07, 0.056, 0.042], light: [0.55, 0.53, 0.47], rough: 0.56, relief: 1.3, bands: 0.45, gleam: 0 },
  { name: 'serpentine', at: 908, rock: 'cracked', tile: [6, 8], dark: [0.12, 0.19, 0.13], light: [0.05, 0.1, 0.065], rough: 0.24, relief: 1.4, bands: 0.6, gleam: 0 },
  { name: 'basalt', at: 946, rock: 'basalt', tile: [6, 7.6], dark: [0.007, 0.009, 0.012], light: [0.085, 0.092, 0.105], rough: 0.42, relief: 1.8, bands: 0.25, gleam: 0 },
  { name: 'gold', at: 974, rock: 'cracked', tile: [4, 11.5], dark: [1, 0.62, 0.19], light: [0.02, 0.022, 0.026], rough: 0.4, relief: 1.5, bands: 0.2, gleam: 1 },
  { name: 'cavern', at: 1008, rock: 'iron', tile: [3, 12.6], dark: [0.011, 0.011, 0.0115], light: [0.17, 0.158, 0.142], rough: 0.42, relief: 2.1, bands: 0.35, gleam: 0 },
  { name: 'scorched', at: 1253, rock: 'cracked', tile: [5, 8.4], dark: [0.012, 0.007, 0.006], light: [0.075, 0.048, 0.04], rough: 0.5, relief: 1.7, bands: 0.3, gleam: 0 },
  { name: 'blackened', at: 1396, rock: 'basalt', tile: [4, 9.4], dark: [0.008, 0.008, 0.009], light: [0.06, 0.056, 0.055], rough: 0.46, relief: 1.6, bands: 0.2, gleam: 0 },
];

export const CAVE_LEAN = 0.35;

export const layerAt = (v: number): Layer => LAYERS.reduce((found, layer) => (v >= layer.at ? layer : found), LAYERS[0]);

export const HEAT: Readonly<Record<'cracks' | 'chamber' | 'mantle', readonly [number, number]>> = { cracks: [1250, 1376], chamber: [1396, 1414], mantle: [1692, 1860] };

export interface Stay {
  readonly mood: Mood;
  readonly from: number;
  readonly to: number;
}

export const STAYS: readonly [Stay, ...Stay[]] = [
  { mood: 'clay', from: 0, to: 716 },
  { mood: 'bore', from: 734, to: 838 },
  { mood: 'gallery', from: 850, to: 886 },
  { mood: 'bore', from: 902, to: 995 },
  { mood: 'crystals', from: 1012, to: 1214 },
  { mood: 'hot', from: 1238, to: 1386 },
  { mood: 'magma', from: 1404, to: 1680 },
  { mood: 'mantle', from: 1702, to: 1718 },
  { mood: 'melt', from: 1822, to: 1848 },
  { mood: 'core', from: 1872, to: VOYAGE.centre - 0.1 },
  { mood: 'cooling', from: VOYAGE.centre + 0.1, to: 2136 },
  { mood: 'throat', from: 2206, to: 2492 },
  { mood: 'crater', from: 2540, to: VOYAGE.metres },
];

export interface MoodMix {
  from: Mood;
  to: Mood;
  share: number;
}

export function moodAt(v: number, into: MoodMix): MoodMix {
  let i = 0;
  while (i < STAYS.length - 1 && v >= (STAYS[i + 1]?.from ?? Number.POSITIVE_INFINITY)) i++;
  const here = STAYS[i] ?? STAYS[0], next = STAYS[i + 1] ?? here;
  into.from = here.mood;
  into.to = next.mood;
  into.share = next === here ? 0 : smoothstep(here.to, next.from, v);
  return into;
}
