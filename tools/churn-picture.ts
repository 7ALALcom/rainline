import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { clamp, lerp, mod, smoothstep } from '../sim/math.ts';
import { seededRandom } from '../src/world/random.ts';
import { evened, lasting, layered, packed, sampled } from './sea-pictures.ts';

export const CHURN_PICTURE = {
  name: 'sea-churn',
  size: 1024,
  seed: 5209,
  webp: { nearLossless: true, quality: 40, effort: 6 },
  metres: [2.6, 10.4],
  bend: [[2, 5, 0.034, 0.02], [5, 12, 0.016, 0.011], [13, 30, 0.006, 0.005]],
  heaps: { cells: [[3, 8], [5, 14], [10, 27], [19, 50], [38, 98], [77, 190], [150, 360]], steep: 0.5, fall: 0.86 },
  sun: { up: 0.213, along: 0.977, deep: 0.035, through: 0.16 },
  smear: { metres: 0.36, lit: 0.84, order: 0.72, height: 0.6 },
  order: {
    swirl: { cells: [[3, 1], [8, 0.6], [19, 0.35]], steps: 4, reach: 0.0062 },
    holes: [
      { cells: [9, 9], late: [0.08, 0.5], pace: 0.58 },
      { cells: [21, 21], late: [0.05, 0.6], pace: 0.58 },
      { cells: [47, 45], late: [0.12, 0.78], pace: 0.6 },
      { cells: [98, 92], late: [0.3, 1], pace: 0.7 },
    ],
    holds: [[5, 4, 0.3], [36, 4, 0.2], [150, 2, 0.08]],
    heaped: 0.55,
  },
  threads: { cells: [170, 30, 4], sparse: 4, bright: 0.16 },
  range: [0.02, 0.98],
} as const;

type Plane = Float32Array;
type Field = (u: number, v: number) => number;

const planeOf = (size: number, value: Field): Plane => {
  const plane = new Float32Array(size * size);
  for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) plane[row * size + column] = value((column + 0.5) / size, (row + 0.5) / size);
  return plane;
};

export function wrappedSlopes(seed: number, across: number, along: number): Field {
  const random = seededRandom(seed), leans = Float32Array.from({ length: across * along }, () => random() * Math.PI * 2), xs = leans.map(Math.cos), ys = leans.map(Math.sin), eased = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const pull = (column: number, row: number, dx: number, dy: number): number => {
    const i = mod(row, along) * across + mod(column, across);
    return (xs[i] ?? 0) * dx + (ys[i] ?? 0) * dy;
  };
  return (u, v) => {
    const x = u * across, y = v * along, column = Math.floor(x), row = Math.floor(y), dx = x - column, dy = y - row, fx = eased(dx), fy = eased(dy);
    return lerp(lerp(pull(column, row, dx, dy), pull(column + 1, row, dx - 1, dy), fx), lerp(pull(column, row + 1, dx, dy - 1), pull(column + 1, row + 1, dx - 1, dy - 1), fx), fy);
  };
}

export function smeared(plane: Plane, size: number, rows: number): Plane {
  const out = new Float32Array(plane.length), half = Math.max(0, Math.round(rows / 2)), kept = half * 2 + 1;
  for (let column = 0; column < size; column++) {
    let sum = 0;
    for (let row = -half; row <= half; row++) sum += plane[mod(row, size) * size + column] ?? 0;
    for (let row = 0; row < size; row++) {
      out[row * size + column] = sum / kept;
      sum += (plane[mod(row + half + 1, size) * size + column] ?? 0) - (plane[mod(row - half, size) * size + column] ?? 0);
    }
  }
  return out;
}

const mixed = (one: Plane, two: Plane, share: number): Plane => one.map((value, i) => lerp(value, two[i] ?? 0, share));

export function sunlit(height: Plane, size: number, [wide, long]: readonly [number, number]): Plane {
  const { up, along, deep, through } = CHURN_PICTURE.sun, dx = wide / size, dy = long / size, falls = up / along * dy, out = new Float32Array(height.length), at = (column: number, row: number): number => height[mod(row, size) * size + mod(column, size)] ?? 0;
  for (let column = 0; column < size; column++) {
    let shadow = Number.NEGATIVE_INFINITY;
    for (let step = 0; step < size * 2; step++) {
      const row = step % size, here = at(column, row);
      shadow = Math.max(here, shadow - falls);
      if (step < size) continue;
      const across = (at(column + 1, row) - at(column - 1, row)) / (2 * dx), climbs = (at(column, row + 1) - at(column, row - 1)) / (2 * dy), lit = Math.max(0, (up + along * climbs) / Math.sqrt(1 + across * across + climbs * climbs));
      out[row * size + column] = lerp(lit, through, 1 - Math.exp(-(shadow - here) / deep));
    }
  }
  return out;
}

export function heaped(size: number): { readonly height: Plane; readonly us: Plane; readonly vs: Plane } {
  const { seed, bend, heaps, metres: [wide, long] } = CHURN_PICTURE, bends = bend.map(([across, along, side, far], i) => ({ aside: wrappedSlopes(seed + 200 + i * 9, across, along), ahead: wrappedSlopes(seed + 300 + i * 9, across, along), side, far }));
  const us = planeOf(size, (u, v) => u + bends.reduce((sum, { aside, side }) => sum + aside(u, v) * 2 * side, 0)), vs = planeOf(size, (u, v) => v + bends.reduce((sum, { ahead, far }) => sum + ahead(u, v) * 2 * far, 0));
  const lumps = heaps.cells.map(([across, along], i) => ({ field: wrappedSlopes(seed + 20 + i * 13, across, along), high: heaps.steep * Math.min(wide / across, long / along) * heaps.fall ** i })), height = new Float32Array(size * size);
  for (let i = 0; i < height.length; i++) {
    const u = us[i] ?? 0, v = vs[i] ?? 0;
    height[i] = lumps.reduce((sum, { field, high }) => sum + Math.abs(field(u, v)) * high, 0);
  }
  return { height, us, vs };
}

export function churnPlanes(size: number): { readonly lit: Plane; readonly order: Plane; readonly height: Plane } {
  const { seed, smear, metres, order: cover, threads, range } = CHURN_PICTURE, { height, us, vs } = heaped(size), rows = smear.metres / metres[1] * size, soft = (plane: Plane): Plane => smeared(smeared(plane, size, rows * 0.7), size, rows * 0.7);
  const lit = sunlit(height, size, metres), stood = evened(height.slice()), lace = lasting(seed + 500, size, cover), opens = evened(lace.map((value, i) => value + (stood[i] ?? 0) * cover.heaped));
  const drawn = layered(seed + 700, threads.cells[0], threads.cells[1], threads.cells[2], 0.62), fine = evened(planeOf(size, (u, v) => drawn(sampled(us, size, u, v), sampled(vs, size, u, v))));
  return {
    lit: mixed(lit, soft(lit), smear.lit).map((value, i) => clamp(value + ((fine[i] ?? 0) ** threads.sparse - 1 / (threads.sparse + 1)) * threads.bright * smoothstep(0, 0.5, stood[i] ?? 0), 0, 1)),
    order: evened(mixed(opens, soft(opens), smear.order)),
    height: evened(mixed(height, soft(height), smear.height)).map((value) => lerp(...range, value)),
  };
}

export async function drawChurn(folder: string, size: number = CHURN_PICTURE.size): Promise<string> {
  const { lit, order, height } = churnPlanes(size), file = join(folder, `${CHURN_PICTURE.name}.webp`);
  mkdirSync(folder, { recursive: true });
  await sharp(packed([lit, order, height], size), { raw: { width: size, height: size, channels: 3 } }).webp(CHURN_PICTURE.webp).toFile(file);
  return file;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(await drawChurn(process.argv[2] ?? 'public/textures'));
