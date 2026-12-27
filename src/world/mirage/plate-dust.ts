import { clamp } from '../../../sim/math.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { STATION } from '../../../sim/mirage/course.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import type { DustPuff, RisePlan } from './rise-plan.ts';
import type { Tile } from './tiles.ts';

export const PLATE_DUST = {
  seed: 5231,
  pace: 52,
  every: 2,
  after: 20,
  low: { late: [0.04, 0.2], above: [0, 0.4], out: [-2.4, 2.4], on: [-1.6, 0.6], up: [0.3, 1.5], life: [1, 1.9], drag: [1.5, 2.6], rise: [-0.4, 0.3], size: [0.9, 1.7], grown: [2.6, 5], wide: [1.2, 2], grow: [1.6, 2.8], spin: [-3, 3], density: [0.34, 0.68], thin: [0, 0.45] },
  wind: 0.4,
  lit: 0.42,
} as const;

const { trigger, from, rate, flipMetres, until } = PLATE_WAVE, metresPerSecond = rate * PLATE_DUST.pace, LONG = STATION.plateTo - from + flipMetres + PLATE_DUST.after;
export const PLATE_TAKES = LONG / metresPerSecond;
export const PLATE_FLIP = flipMetres / metresPerSecond;
export const platesGone = (station: number): number => (station >= until ? 0 : clamp((station - trigger) * rate / LONG, 0, 1));
export const breaksAt = (late: number): number => Math.max(0, late - from) / metresPerSecond;

type Range = readonly [number, number];
const pick = (random: Random, [low, high]: Range): number => between(random, low, high);

export function planPlateDust(track: Track, plates: readonly Tile[]): RisePlan {
  const { low, wind, lit, every, seed } = PLATE_DUST, random = seededRandom(seed), puffs: DustPuff[] = [], frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  plates.forEach(({ x, y, z, station, delay, size }, at) => {
    const { nx, nz, tx, tz } = frameAlong(track, station, frame), breaks = breaksAt(station + delay), way = (out: number, on: number, up: number): readonly [number, number, number] => [nx * out + tx * on, up, nz * out + tz * on];
    if (at % every === seed % every) {
      const side = (random() - 0.5) * size[0];
      puffs.push({
        from: [x + nx * side, y + pick(random, low.above), z + nz * side], way: way(pick(random, low.out), pick(random, low.on), pick(random, low.up)), born: breaks + PLATE_FLIP * pick(random, low.late), life: pick(random, low.life), drag: pick(random, low.drag), rise: pick(random, low.rise),
        size: [pick(random, low.size), pick(random, low.grown)], wide: pick(random, low.wide), lead: 0, grow: pick(random, low.grow), spin: pick(random, low.spin), density: pick(random, low.density), thin: pick(random, low.thin), lit, falls: 0, wind,
      });
    }
  });
  return { clouds: [], puffs, curtains: [], clods: [], slabs: [] };
}
