import { lerp, smoothstep } from '../math.ts';
import { FOLD } from './fold.ts';
import { foldAt, foldLength } from './fold-ride.ts';

const middle = foldLength(FOLD.exit[1]) / 2;

export const BLOCKS = {
  middle, width: 45, side: 30, rows: [21, 39],
  crossings: [middle - 38, middle, middle + 38],
  houses: [12, 26, 50, 64, 84, 104, 124],
  land: 84, walk: 0.16,
  narrow: 12.68, pavement: 15, rise: [9, 17], seaRise: [18, 22], landRise: [42, 54],
  lamp: { offset: 14.15, outer: 26.53, height: 5.7, reach: 1.6, stones: [11, 29, 49, 69, 89, 109, 129] },
} as const;

export function foldWidth(side: number, y: number): number {
  const [from, to] = side > 0 ? BLOCKS.landRise : BLOCKS.seaRise;
  const walk = lerp(BLOCKS.narrow, BLOCKS.pavement, smoothstep(...BLOCKS.rise, y));
  return lerp(walk, BLOCKS.width, smoothstep(from, to, y));
}

export interface FoldSite {
  readonly station: number;
  readonly across: number;
  readonly facing: number;
  readonly plot?: readonly [number, number];
}

export function foldLots(): FoldSite[] {
  const sites: FoldSite[] = [];
  for (const row of BLOCKS.rows) for (const side of [-1, 1]) {
    const turns = BLOCKS.houses.filter((p) => side < 0 || p <= BLOCKS.land);
    const places = [...turns.map((p) => middle - p).reverse(), ...turns.map((p) => middle + p)];
    places.forEach((at, i) => {
      const previous = places[i - 1] ?? 0, next = places[i + 1] ?? middle * 2;
      const plot = [(previous + at) / 2, (at + next) / 2] as const;
      sites.push({ station: foldAt(at), across: row * side, facing: side, plot });
    });
  }
  return sites;
}

export function foldLamps(): FoldSite[] {
  const sites: FoldSite[] = [];
  for (const side of [-1, 1]) for (const end of [-1, 1]) for (const step of BLOCKS.lamp.stones) {
    const station = foldAt(middle + end * step);
    sites.push({ station, across: side * BLOCKS.lamp.offset, facing: side });
    if (step <= BLOCKS.land || side < 0 && step < BLOCKS.lamp.stones[6]) sites.push({ station, across: side * BLOCKS.lamp.outer, facing: -side });
  }
  return sites;
}
