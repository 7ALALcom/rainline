import type * as THREE from 'three';
import { OPEN, type Bed } from './aqueduct-losses.ts';
import { breath, type Rest } from './aqueduct-stones.ts';
import { faceAt } from './aqueduct-wear.ts';

export const LINING = {
  slice: 5000,
  cell: 0.2,
  closed: 3,
  inside: 2,
  deep: 0.42,
  facing: 0.9,
  near: 0.35,
} as const;

export interface Mask {
  readonly fromX: number;
  readonly fromY: number;
  readonly columns: number;
  readonly rows: number;
  readonly filled: Uint8Array;
}

export async function wallMask(geometry: THREE.BufferGeometry, rest: Rest = breath): Promise<Mask> {
  const { slice, cell, closed, facing, near } = LINING, { array: places } = geometry.getAttribute('position'), index = geometry.getIndex()?.array;
  if (!index) throw new Error('The wall has no faces to line');
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox ?? { min: { x: 0, y: 0 }, max: { x: 0, y: 0 } }, edge = closed + 1;
  const fromX = min.x - edge * cell, fromY = min.y - edge * cell, columns = Math.ceil((max.x - fromX) / cell) + edge, rows = Math.ceil((max.y - fromY) / cell) + edge, filled = new Uint8Array(columns * rows);
  for (let i = 0; i < index.length; i += 3) {
    if (i % (slice * 3) === 0) await rest();
    const a = (index[i] ?? 0) * 3, b = (index[i + 1] ?? 0) * 3, c = (index[i + 2] ?? 0) * 3, ax = places[a] ?? 0, ay = places[a + 1] ?? 0, az = places[a + 2] ?? 0, bx = places[b] ?? 0, by = places[b + 1] ?? 0, bz = places[b + 2] ?? 0, cx = places[c] ?? 0, cy = places[c + 1] ?? 0, cz = places[c + 2] ?? 0;
    const outZ = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax), outX = (by - ay) * (cz - az) - (bz - az) * (cy - ay), outY = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    if (outZ <= facing * Math.sqrt(outX * outX + outY * outY + outZ * outZ) || (az + bz + cz) / 3 < faceAt((ay + by + cy) / 3) - near) continue;
    const left = Math.round((Math.min(ax, bx, cx) - fromX) / cell), right = Math.round((Math.max(ax, bx, cx) - fromX) / cell), low = Math.round((Math.min(ay, by, cy) - fromY) / cell), high = Math.round((Math.max(ay, by, cy) - fromY) / cell);
    for (let row = low; row < high; row++) filled.fill(1, row * columns + left, row * columns + right);
  }
  return { fromX, fromY, columns, rows, filled };
}

export function spread({ filled, columns, rows, ...place }: Mask, cells: number, wanted: 0 | 1): Mask {
  const pass = (from: Uint8Array, step: number, along: number, lines: number, next: number): Uint8Array => {
    const made = from.slice();
    for (let line = 0; line < lines; line++) for (let at = 0, last = -Infinity; at < along; at++) {
      const spot = line * next + at * step;
      if (from[spot] === wanted) {
        last = at;
        for (let back = 1; back <= Math.min(cells, at); back++) made[spot - back * step] = wanted;
      } else if (at - last <= cells) made[spot] = wanted;
    }
    return made;
  };
  return { ...place, columns, rows, filled: pass(pass(filled, 1, columns, rows, columns), columns, rows, columns, 1) };
}

type Corner = readonly [number, number, number];

export async function lineWall(geometry: THREE.BufferGeometry, rest: Rest = breath): Promise<Bed> {
  const { cell, closed, inside, deep } = LINING, mask = await wallMask(geometry, rest);
  await rest();
  const whole = spread(mask, closed, 1);
  await rest();
  const { filled, columns, rows, fromX, fromY } = spread(whole, closed + inside, 0), bed: Bed = { places: [], ways: [], open: [], corners: [] };
  const held = (column: number, row: number): boolean => filled[row * columns + column] === 1, x = (column: number): number => fromX + column * cell, y = (row: number): number => fromY + row * cell, back = (row: number): number => faceAt(y(row)) - deep;
  const panel = (way: Corner, corners: readonly [Corner, Corner, Corner, Corner]): void => {
    const from = bed.places.length / 3;
    for (const corner of corners) {
      bed.places.push(...corner);
      bed.ways.push(...way);
      bed.open.push(OPEN.lining);
    }
    bed.corners.push(from, from + 1, from + 2, from, from + 2, from + 3);
  };
  const runs = (count: number, open: (at: number) => boolean, each: (from: number, to: number) => void): void => {
    for (let at = 0, from = -1; at <= count; at++) {
      const now = at < count && open(at);
      if (now && from < 0) from = at;
      if (now || from < 0) continue;
      each(from, at);
      from = -1;
    }
  };
  const begun = new Map<string, number>();
  await rest();
  for (let row = 0; row <= rows; row++) {
    const still = new Set<string>();
    if (row < rows) runs(columns, (column) => held(column, row), (from, to) => { still.add(`${from} ${to}`); });
    for (const [run, low] of begun) if (!still.has(run)) {
      const [from = 0, to = 0] = run.split(' ').map(Number);
      panel([0, 0, 1], [[x(from), y(low), back(low)], [x(to), y(low), back(low)], [x(to), y(row), back(row)], [x(from), y(row), back(row)]]);
      begun.delete(run);
    }
    for (const run of still) if (!begun.has(run)) begun.set(run, row);
  }
  await rest();
  for (let row = 1; row < rows; row++) for (const side of [1, -1] as const) runs(columns, (column) => held(column, side > 0 ? row - 1 : row) && !held(column, side > 0 ? row : row - 1), (from, to) => {
    const [first, last] = side > 0 ? [from, to] : [to, from];
    panel([0, side, 0], [[x(first), y(row), back(row)], [x(last), y(row), back(row)], [x(last), y(row), 0], [x(first), y(row), 0]]);
  });
  await rest();
  for (let column = 1; column < columns; column++) for (const side of [1, -1] as const) runs(rows, (row) => held(side > 0 ? column - 1 : column, row) && !held(side > 0 ? column : column - 1, row), (from, to) => {
    const [first, last] = side > 0 ? [to, from] : [from, to];
    panel([side, 0, 0], [[x(column), y(first), back(first)], [x(column), y(last), back(last)], [x(column), y(last), 0], [x(column), y(first), 0]]);
  });
  return bed;
}
