import { BLOCKS, type FoldSite } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt } from '../../../sim/mirage/fold-ride.ts';
import { seededRandom } from '../random.ts';
import { FOLD_LOT } from './fold-layout.ts';

type Triple = readonly [number, number, number];
type Range = readonly [number, number];

export const YARDS = ['lawn', 'orchard', 'court', 'pool', 'cafe'] as const;
export type Yard = (typeof YARDS)[number];

export const GARDENS = {
  seed: 9127,
  bands: [{ middle: 21.1, half: 4.6 }, { middle: 39.2, half: 4.9 }],
  apron: 0.95,
  crossing: 3.9,
  reach: { sea: 129, land: 90 },
  least: 1.2,
  yards: { from: 69, first: 74, every: 20, count: 3 },
  kinds: [
    ['lawn', 'cafe', 'orchard'], ['orchard', 'court', 'lawn'],
    ['pool', 'lawn', 'court'], ['lawn', 'pool', 'orchard'],
    ['court', 'orchard', 'lawn'], ['lawn', 'cafe', 'court'],
    ['orchard', 'pool', 'lawn'], ['pool', 'court', 'orchard'],
  ],
  pool: { half: [1.45, 2.7], rim: 0.5 },
  street: { lateral: 14.35, from: 4.75, every: 9.5, until: { sea: 124, land: 90 }, clear: 1.6, scale: [0.58, 0.72], tall: [0.86, 1.04] },
  planter: [1.24, 0.52, 1.24],
  wall: { tall: 0.86, thick: 0.28, sunk: 0.34, gate: 1.7 },
  hedge: { tall: 1.3, thick: 0.85, sunk: 0.3 },
  rim: { lateral: 44.7, every: 9.8, tall: 0.92, thick: 0.3 },
  parasol: { tall: 2.35, radius: 1.35, pole: 0.06, table: [0.8, 0.05, 0.8], chair: [0.42, 0.78, 0.42] },
  stone: [[0.4, 0.35, 0.28], [0.46, 0.4, 0.32], [0.33, 0.3, 0.26]],
  cloths: [[0.72, 0.66, 0.54], [0.44, 0.15, 0.09], [0.1, 0.2, 0.15], [0.68, 0.5, 0.2]],
} as const satisfies { readonly kinds: readonly (readonly Yard[])[] } & Record<string, unknown>;

export const PIECE = { stone: 0, glass: 1, cells: 2, planted: 3, wood: 4, metal: 5 } as const;
export type PieceKind = (typeof PIECE)[keyof typeof PIECE];

export interface GardenPlot {
  readonly side: 1 | -1;
  readonly row: 0 | 1;
  readonly from: number;
  readonly to: number;
  readonly yard: Yard | null;
}

export interface GardenTree {
  readonly anchor: number;
  readonly species: 'olive-a' | 'olive-b' | 'cypress-b';
  readonly at: Triple;
  readonly scale: Triple;
  readonly turn: number;
  readonly lot: number;
}

export interface GardenPiece {
  readonly anchor: number;
  readonly at: Triple;
  readonly size: Triple;
  readonly turn: number;
  readonly colour: Triple;
  readonly kind: PieceKind;
}

export interface GardenPlan {
  readonly anchors: readonly FoldSite[];
  readonly spans: readonly number[];
  readonly trees: readonly GardenTree[];
  readonly pieces: readonly GardenPiece[];
  readonly hedges: readonly GardenPiece[];
  readonly parasols: readonly GardenPiece[];
}

const HOME = FOLD_LOT.halfWidth + GARDENS.apron;
const homes = (side: number): readonly number[] => BLOCKS.houses.filter((p) => side < 0 || p <= BLOCKS.land);
const rows = [0, 1] as const, sides = [-1, 1] as const;

export const yardIndex = (side: number, row: number, along: number): number =>
  (side > 0 ? 4 : 0) + row * 2 + (along > 0 ? 1 : 0);

export function yardAt(side: number, row: number, along: number): Yard | null {
  const { from, first, every, count } = GARDENS.yards, away = Math.abs(along), nth = Math.round((away - first) / every);
  return away < from || nth < 0 || nth >= count ? null : GARDENS.kinds[yardIndex(side, row, along)]?.[nth] ?? null;
}

export function gardenPlots(): GardenPlot[] {
  const plots: GardenPlot[] = [], { reach, crossing, least } = GARDENS;
  for (const row of rows) for (const side of sides) {
    const end = side > 0 ? reach.land : reach.sea;
    const taken: Range[] = [
      ...homes(side).flatMap((p) => [-p, p]).map((p): Range => [p - HOME, p + HOME]),
      ...BLOCKS.crossings.map((at): Range => [at - BLOCKS.middle - crossing, at - BLOCKS.middle + crossing]),
    ].sort((one, other) => one[0] - other[0]);
    let from: number = -end;
    for (const [start, until] of [...taken, [end, end] as const]) {
      const to = Math.min(start, end);
      if (to - from > least) plots.push({ side, row, from, to, yard: yardAt(side, row, (from + to) / 2) });
      from = Math.max(from, until);
    }
  }
  return plots;
}

export function streetTreePlaces(side: 1 | -1): number[] {
  const { from, every, until, clear } = GARDENS.street, end = side > 0 ? until.land : until.sea, places: number[] = [];
  for (let p: number = from; p <= end; p += every) {
    const pastLamps = BLOCKS.lamp.stones.every((stone) => Math.abs(stone - p) >= clear), pastCrossings = BLOCKS.crossings.every((at) => Math.abs(Math.abs(at - BLOCKS.middle) - p) >= GARDENS.crossing);
    if (pastLamps && pastCrossings) places.push(-p, p);
  }
  return places;
}

export function planGardens(): GardenPlan {
  const { seed, bands, street, planter, wall, hedge, rim, parasol, stone, cloths, reach, pool } = GARDENS;
  const random = seededRandom(seed), pick = ([low, high]: Range): number => low + (high - low) * random();
  const one = <T>(of: readonly [T, ...T[]] | readonly T[]): T => of[Math.min(Math.floor(random() * of.length), of.length - 1)] as T;
  const anchors: FoldSite[] = [], spans: number[] = [], trees: GardenTree[] = [], pieces: GardenPiece[] = [], hedges: GardenPiece[] = [], parasols: GardenPiece[] = [];
  const anchorAt = (side: 1 | -1, along: number, lateral: number, span: number): number => {
    spans.push(span);
    return anchors.push({ station: foldAt(BLOCKS.middle + along), across: side * lateral, facing: side }) - 1;
  };
  const onGround = (side: number, along: number, out: number, up: number): Triple => [side * along, up, -out];
  const grow = (anchor: number, side: number, along: number, out: number, species: GardenTree['species'], wide: number, tall: number, up = -0.05): void => {
    trees.push({ anchor, species, at: onGround(side, along, out, up), scale: [wide, tall, wide], turn: random() * Math.PI * 2, lot: random() });
  };
  const olive = (): GardenTree['species'] => (random() < 0.5 ? 'olive-a' : 'olive-b');
  const lay = (into: GardenPiece[], anchor: number, side: number, along: number, out: number, up: number, size: Triple, colour: Triple, kind: PieceKind, turn = 0): void => {
    into.push({ anchor, at: onGround(side, along, out, up + size[1] / 2), size, turn, colour, kind });
  };
  const shade = (anchor: number, side: number, along: number, out: number): void => {
    lay(parasols, anchor, side, along, out, parasol.tall, [parasol.radius * 2, 0.42, parasol.radius * 2], one(cloths), PIECE.stone, random());
    lay(pieces, anchor, side, along, out, -0.1, [parasol.pole, parasol.tall + 0.2, parasol.pole], [0.5, 0.47, 0.42], PIECE.metal);
  };
  const seat = (anchor: number, side: number, along: number, out: number): void => {
    shade(anchor, side, along, out);
    lay(pieces, anchor, side, along, out, 0.7, parasol.table, [0.42, 0.36, 0.28], PIECE.wood);
    for (const [u, v] of [[-0.75, 0.1], [0.75, -0.1]] as const) lay(pieces, anchor, side, along + u, out + v, 0, parasol.chair, [0.24, 0.17, 0.11], PIECE.wood);
  };
  for (const side of sides) for (const along of streetTreePlaces(side)) {
    const anchor = anchorAt(side, along, street.lateral, planter[0]), wide = pick(street.scale);
    lay(pieces, anchor, side, 0, 0, -0.06, planter, one(stone), PIECE.planted);
    grow(anchor, side, 0, 0, olive(), wide, pick(street.tall), planter[1] - 0.16);
  }
  for (const { side, row, from, to, yard } of gardenPlots()) {
    const { middle, half } = bands[row], long = to - from, mid = (from + to) / 2, anchor = anchorAt(side, mid, middle, long / 2), edge = long / 2;
    const fence = (into: 'wall' | 'hedge', along: number, out: number, wide: number, deep: number): void => {
      const { tall, thick, sunk } = into === 'wall' ? wall : hedge, high = tall * (0.92 + 0.16 * random()) + sunk, size: Triple = [wide || thick, high, deep || thick];
      if (into === 'wall') lay(pieces, anchor, side, along, out, -sunk, size, one(stone), PIECE.stone);
      else lay(hedges, anchor, side, along, out, -sunk, size, [0.9 + 0.2 * random(), 1, 0.9 + 0.2 * random()], PIECE.planted);
    };
    if (!yard) {
      const cypresses = random() < 0.55, count = cypresses ? 4 : 2;
      for (let i = 0; i < count; i++) {
        const out = (i + 0.5) / count * 2 * half - half + (random() - 0.5) * 0.5;
        if (cypresses) grow(anchor, side, (random() - 0.5) * 0.3, out, 'cypress-b', 0.62 + 0.2 * random(), 0.6 + 0.28 * random());
        else grow(anchor, side, 0, out, olive(), 0.5 + 0.12 * random(), 0.62 + 0.2 * random());
      }
      if (!cypresses) fence('hedge', 0, 0, 0, half * 1.7);
      continue;
    }
    const inner = edge - wall.thick / 2, outer = half - wall.thick / 2, leaf = edge - hedge.thick / 2, back = half - hedge.thick / 2, closed = yard === 'pool' || yard === 'lawn';
    if (yard !== 'cafe') {
      const post = (long - wall.gate) / 2;
      for (const end of [-1, 1]) {
        if (closed) fence('hedge', end * (edge - post / 2), row === 0 ? -back : back, post, 0);
        else fence('wall', end * (edge - post / 2), row === 0 ? -outer : outer, post, 0);
        if (yard === 'pool') fence('hedge', end * leaf, 0, 0, half * 2);
        else fence('wall', end * inner, 0, 0, half * 2);
      }
      fence(closed ? 'hedge' : 'wall', 0, row === 0 ? (closed ? back : outer) : closed ? -back : -outer, long, 0);
    }
    if (yard === 'lawn') {
      grow(anchor, side, -edge * 0.3, 0.6, olive(), pick([1.15, 1.45]), pick([1.4, 1.75]));
      grow(anchor, side, edge * 0.62, -half * 0.55, 'cypress-b', 0.8 + 0.25 * random(), 0.85 + 0.3 * random());
      grow(anchor, side, edge * 0.6, half * 0.55, 'cypress-b', 0.7 + 0.25 * random(), 0.7 + 0.3 * random());
      lay(pieces, anchor, side, edge * 0.25, -half * 0.2, 0.32, [1.7, 0.1, 0.5], [0.3, 0.2, 0.12], PIECE.wood, 0.3);
    } else if (yard === 'orchard') {
      for (const u of [-0.48, 0.48]) for (const v of [-0.62, 0, 0.62]) grow(anchor, side, u * edge + (random() - 0.5) * 0.3, v * half + (random() - 0.5) * 0.4, olive(), 0.52 + 0.16 * random(), 0.62 + 0.2 * random());
    } else if (yard === 'court') {
      for (const u of [-0.7, 0.7]) for (const v of [-0.74, 0, 0.74]) grow(anchor, side, u * edge, v * half, 'cypress-b', 0.72 + 0.2 * random(), 0.78 + 0.34 * random());
      lay(pieces, anchor, side, 0, 0, -0.1, [1.7, 0.62, 1.7], one(stone), PIECE.planted);
      grow(anchor, side, 0, 0, olive(), 0.6, 0.7, 0.4);
    } else if (yard === 'pool') {
      const beside = pool.half[0] + 1.05;
      for (const v of [-0.42, 0.42]) {
        lay(pieces, anchor, side, beside, v * half, 0.02, [0.7, 0.32, 1.9], [0.66, 0.62, 0.54], PIECE.stone);
        shade(anchor, side, -beside, v * half);
      }
      grow(anchor, side, -edge * 0.72, half * 0.72, 'cypress-b', 0.8, 0.95);
      grow(anchor, side, edge * 0.72, -half * 0.72, 'cypress-b', 0.75, 0.88);
    } else {
      for (const u of [-0.52, 0.42]) for (const v of [-0.62, 0.02, 0.64]) seat(anchor, side, u * edge + (random() - 0.5) * 0.3, v * half + (random() - 0.5) * 0.3);
      for (const u of [-1, 1]) for (const v of [-1, 1]) {
        lay(pieces, anchor, side, u * (edge - 0.5), v * (half - 0.5), -0.1, [0.8, 0.62, 0.8], one(stone), PIECE.planted);
        lay(hedges, anchor, side, u * (edge - 0.5), v * (half - 0.5), 0.4, [0.8, 0.85, 0.8], [1, 1, 1], PIECE.planted);
      }
    }
  }
  for (const side of sides) {
    const end = side > 0 ? reach.land : reach.sea, count = Math.floor(end / rim.every);
    for (let i = -count; i < count; i++) {
      const anchor = anchorAt(side, (i + 0.5) * rim.every, rim.lateral, rim.every / 2);
      for (const half of [-1, 1]) lay(pieces, anchor, side, half * rim.every / 4, 0, -wall.sunk, [rim.every / 2 + 0.02, rim.tall + wall.sunk, rim.thick], one(stone), PIECE.stone);
    }
  }
  return { anchors, spans, trees, pieces, hedges, parasols };
}
