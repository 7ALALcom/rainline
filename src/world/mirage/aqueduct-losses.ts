import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { faceAt, swell } from './aqueduct-wear.ts';

export type Block = readonly [from: number, to: number, low: number, high: number];
export type Relaid = readonly [from: number, to: number, low: number, high: number, tone: number, back: number];

export interface Scar {
  readonly deep: number;
  readonly blocks: readonly Block[];
}

export const RELAID: readonly Relaid[] = [
  [32.49, 33.87, -13.39, -12.8, 0.38, 0.017], [32.7, 33.88, -10.74, -10.1, 0.64, 0.013], [32.66, 33.82, -8.79, -8.22, 0.55, 0.026], [15.35, 16.48, -2.07, -1.4, 0.15, 0.03],
  [-20.56, -20.3, 6.26, 6.55, 0.67, 0.151], [-17.36, -17.1, 6.22, 6.51, 0.4, 0.009], [-14.29, -14.03, 6.17, 6.46, 0.73, 0.024], [17.31, 17.57, 6.15, 6.44, 0.48, 0.022],
  [-18.33, -17.29, 8.18, 8.87, 0.9, 0.012], [14.94, 15.97, 8.15, 8.84, 0.81, 0.023], [-20.25, -19.99, 9.46, 9.75, 0.35, 0.137], [-14.92, -14.66, 9.36, 9.64, 0.67, 0.014],
  [14.59, 14.85, 9.4, 9.69, 0.56, 0.01], [14.85, 16.1, 9.38, 9.99, 0.63, 0.027], [13.23, 14.56, 12.43, 13.09, 0.56, 0.013], [-37.58, -37.32, 13.7, 14, 0.39, 0.007],
  [-34.63, -34.37, 13.72, 14.02, 0.49, 0.164], [-31.96, -31.7, 13.79, 14.08, 0.56, 0.014], [-26.53, -26.27, 13.77, 14.06, 0.43, 0.019], [-20.24, -19.98, 13.77, 14.06, 0.61, 0.029],
  [-17.24, -16.98, 13.72, 14.01, 0.56, 0.142], [-19.98, -18.56, 13.77, 14.49, 0.54, 0.049], [-18.56, -17.24, 13.75, 14.46, 0.7, 0.023], [11.25, 11.51, 13.76, 14.05, 0.35, 0.034],
  [14.45, 14.71, 13.74, 14.03, 0.64, 0.018], [-17.51, -16.37, 15.09, 15.66, 0.15, 0.04], [-16.37, -15.17, 15.09, 15.66, 0.73, 0.036], [-15.17, -13.69, 15.06, 15.62, 0.82, 0.024],
  [-39.5, -37.76, 15.66, 16.34, 0.68, 0.037], [-36.56, -35.56, 15.64, 16.32, 0.58, 0.031], [-35.56, -34.26, 15.68, 16.36, 0.79, 0.053], [-23.5, -22.22, 15.73, 16.4, 0.5, 0.04],
  [-17.59, -16.08, 15.66, 16.35, 0.17, 0.042], [-16.08, -15.07, 15.65, 16.33, 0.64, 0.055], [-15.07, -13.99, 15.62, 16.3, 0.78, 0.023], [-49.61, -49.35, 16.37, 16.66, 0.6, 0.017],
  [-46.41, -46.15, 16.33, 16.62, 0.51, 0.131], [-40.53, -40.27, 16.34, 16.63, 0.35, 0.01], [-37.93, -37.67, 16.34, 16.62, 0.65, 0.007], [-35.25, -34.99, 16.36, 16.65, 0.41, 0.009],
  [-32.27, -32.01, 16.41, 16.7, 0.69, 0.15], [-23.11, -22.85, 16.4, 16.69, 0.5, 0.007], [-20.49, -20.23, 16.41, 16.71, 0.7, 0.021], [-17.84, -17.58, 16.35, 16.65, 0.69, 0.03],
  [-14.92, -14.66, 16.3, 16.59, 0.49, 0.144], [-11.75, -11.49, 16.33, 16.62, 0.7, 0.016], [-8.59, -8.33, 16.38, 16.67, 0.37, 0.034], [-38.95, -37.93, 16.34, 16.91, 0.26, 0.02],
  [-34.99, -33.95, 16.37, 16.93, 0.31, 0.032], [14.44, 14.7, 16.35, 16.64, 0.42, 0.023], [10.97, 12.43, 16.37, 16.93, 0.12, 0.029], [8.52, 9.99, 16.94, 17.57, 0.42, 0.035],
  [-51.37, -50.26, 18.78, 19.33, 0.58, 0.168], [-38.8, -37.63, 18.7, 19.24, 0.41, 0.154], [-36.03, -35.02, 18.73, 19.27, 0.47, 0.041], [-23.1, -21.74, 18.77, 19.33, 0.56, 0.186],
  [-17.19, -16.04, 18.72, 19.26, 0.55, 0.19], [-14.46, -13.03, 18.69, 19.24, 0.36, 0.11], [1.17, 2.79, 18.82, 19.36, 0.24, 0.157], [5.38, 6.48, 18.75, 19.3, 0.22, 0.043], [6.48, 7.79, 18.75, 19.3, 0.28, 0.062],
];

export const SCARS: readonly Scar[] = [
  { deep: 0.3, blocks: [[15.97, 17.68, 8.12, 8.82], [14.33, 16.28, 8.84, 9.38], [16.28, 18.08, 8.82, 9.37], [17.21, 17.47, 9.37, 9.66], [16.1, 17.21, 9.37, 9.98]] },
  { deep: 0.24, blocks: [[9.27, 10.97, 16.38, 16.94], [9.99, 11.27, 16.93, 17.56]] },
  { deep: 0.26, blocks: [[-37.76, -36.56, 15.65, 16.32], [-37.67, -36.31, 16.32, 16.88], [-36.31, -35.25, 16.33, 16.9], [-36.89, -35.91, 16.88, 17.53]] },
];

export const RUBBLE = {
  cell: 0.07,
  margin: 0.13,
  seam: 0.02,
  rim: 0.035,
  outside: 0.07,
  reach: 0.4,
  shade: 0.6,
  ragged: { metres: 0.85, most: 0.3, turn: 13 },
  bumps: { most: 0.05, metres: 0.62, turn: 5 },
  near: { from: 0.95, to: 0.05 },
} as const;

export const OPEN = { lining: 0, least: 0.1, panel: 0.5 } as const;
export const FAR_SCAR = { tone: 0.06, back: 0.1 } as const;
export const REJOINED = { past: 0.05, back: 0.1, skin: 0.2 } as const;

const outside = (x: number, y: number, [from, to, low, high]: Block): number => Math.hypot(Math.max(from - x, x - to, 0), Math.max(low - y, y - high, 0));

export function decayed(x: number, y: number): number {
  let away = Infinity;
  for (const { blocks } of SCARS) for (const block of blocks) away = Math.min(away, outside(x, y, block));
  return smoothstep(RUBBLE.near.from, RUBBLE.near.to, away);
}

export const rejoined = (x: number, y: number): boolean => RELAID.some(([from, to, low, high, , back]) => back < REJOINED.back && x > from - REJOINED.past && x < to + REJOINED.past && y > low - REJOINED.past && y < high + REJOINED.past);

export interface Bed {
  readonly places: number[];
  readonly ways: number[];
  readonly open: number[];
  readonly corners: number[];
}

export function rubbleBed({ deep, blocks }: Scar, turn: number): Bed {
  const { cell, margin, seam, rim, outside: hidden, reach, ragged, bumps } = RUBBLE, bed: Bed = { places: [], ways: [], open: [], corners: [] };
  const box: Block = [Math.min(...blocks.map(([from]) => from)) - margin, Math.max(...blocks.map(([, to]) => to)) + margin, Math.min(...blocks.map(([, , low]) => low)) - margin, Math.max(...blocks.map(([, , , high]) => high)) + margin];
  const columns = Math.ceil((box[1] - box[0]) / cell) + 1, rows = Math.ceil((box[3] - box[2]) / cell) + 1, spots = Array.from({ length: columns * rows }, (_, at) => {
    const x = box[0] + at % columns * cell, y = box[2] + Math.floor(at / columns) * cell;
    return { x, y, away: Math.min(...blocks.map((block) => outside(x, y, block))) };
  });
  const solid = spots.filter(({ away }) => away > seam), wave = Math.PI * 2 / ragged.metres, lump = Math.PI * 2 / bumps.metres;
  const ground = spots.map(({ x, y, away }) => {
    if (away > seam) return rim + hidden;
    const inside = Math.sqrt(solid.reduce((least, spot) => Math.min(least, (spot.x - x) ** 2 + (spot.y - y) ** 2), Infinity)), torn = ragged.most * clamp(0.5 + swell(x * wave, y * wave, 0, ragged.turn + turn), 0, 1);
    return Math.max(rim, lerp(rim, deep, smoothstep(0, reach, inside - torn)) + bumps.most * swell(x * lump, y * lump, 0, bumps.turn + turn));
  });
  const backAt = (column: number, row: number): number => ground[clamp(row, 0, rows - 1) * columns + clamp(column, 0, columns - 1)] ?? 0;
  spots.forEach(({ x, y }, at) => {
    const column = at % columns, row = Math.floor(at / columns), back = ground[at] ?? 0, leanX = (backAt(column + 1, row) - backAt(column - 1, row)) / (cell * 2), leanY = (backAt(column, row + 1) - backAt(column, row - 1)) / (cell * 2), long = Math.hypot(leanX, leanY, 1);
    bed.places.push(x, y, faceAt(y) - back);
    bed.ways.push(leanX / long, leanY / long, 1 / long);
    bed.open.push(clamp(1 - back / RUBBLE.shade, OPEN.least, 1));
    if (column === columns - 1 || row === rows - 1) return;
    const cornersOf = [at, at + 1, at + columns + 1, at + columns];
    if (cornersOf.some((corner) => (spots[corner]?.away ?? Infinity) < margin)) bed.corners.push(at, at + 1, at + columns + 1, at, at + columns + 1, at + columns);
  });
  return bed;
}

export function fillSheet(core: THREE.BufferGeometry, beds: readonly Bed[] = SCARS.map(rubbleBed)): THREE.BufferGeometry {
  const bare = core.getAttribute('position').count, count = beds.reduce((sum, bed) => sum + bed.open.length, bare), made = new THREE.BufferGeometry(), places = new Float32Array(count * 3), ways = new Float32Array(count * 3), open = new Float32Array(count).fill(OPEN.panel), corners = [...core.getIndex()?.array ?? []];
  places.set(core.getAttribute('position').array);
  ways.set(core.getAttribute('normal').array);
  let from = bare;
  for (const bed of beds) {
    places.set(bed.places, from * 3);
    ways.set(bed.ways, from * 3);
    open.set(bed.open, from);
    for (const corner of bed.corners) corners.push(corner + from);
    from += bed.open.length;
  }
  made.setAttribute('position', new THREE.BufferAttribute(places, 3));
  made.setAttribute('normal', new THREE.BufferAttribute(ways, 3));
  made.setAttribute('aOpen', new THREE.BufferAttribute(open, 1));
  made.setIndex(corners);
  return made;
}
