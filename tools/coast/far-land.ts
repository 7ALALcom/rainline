import { readFileSync, writeFileSync } from 'node:fs';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import sharp from 'sharp';
import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { createWays } from '../../sim/mirage/sky-way.ts';
import { buildTrack, frameAlong, type Track } from '../../sim/track.ts';
import { DRESS, HOUSE_ROW, type DressNote } from '../../src/world/mirage/dress.ts';
import { FAR_LAND } from '../../src/world/mirage/far-land.ts';
import { gradientNoise, rolling } from '../../src/world/mirage/field-noise.ts';
import { landGeometry } from '../../src/world/mirage/land.ts';
import { openPack } from '../../src/world/mirage/pack.ts';
import { DUSK } from '../../src/world/mirage/sky.ts';
import { smoothed } from './settle.ts';

export const FAR_PAINT = {
  cells: 1024, floor: -26, sea: 0.5, rim: 4, octaves: 3,
  march: { forms: 7, disc: 0.03, beams: [-0.8, -0.4, 0, 0.4, 0.8], lift: 1.5, from: 9, stride: 3, growth: 0.02, reach: 1500, small: 0.35 },
  clouds: { seed: 53, along: 1000, across: 470, from: [-0.1, 0.16], left: 0.24, road: [130, 380] },
  growth: { broad: 12, vast: 40, reach: 3, seeds: [911, 937, 953], metres: [1180, 430, 150], shares: [0.95, 0.8, 0.45], base: 0.62, side: [0.83, 0.56], shaded: 0.4, valley: [26, 0.2], high: [150, 280, 0.24], between: [-0.25, 1.05] },
  crag: { smooth: 3, reach: 2, seed: 971, metres: 520, share: 0.9, cliff: 0.6, steep: [0.5, 0.95], high: [90, 250, 0.3], between: [0.15, 0.75] },
  webp: { quality: 88, effort: 6, smartSubsample: true },
} as const;

export interface HeightField {
  readonly size: number;
  readonly half: number;
  readonly heights: Float32Array;
}

export interface March {
  readonly disc: number;
  readonly beams: readonly number[];
  readonly lift: number;
  readonly from: number;
  readonly stride: number;
  readonly growth: number;
  readonly reach: number;
}

type Direction = readonly [number, number, number];

const spacing = ({ size, half }: HeightField): number => half * 2 / (size - 1);

export function heightField(positions: ArrayLike<number>, triangles: ArrayLike<number>, half: number, cells: number = FAR_PAINT.cells): HeightField {
  const size = cells + 1, step = half * 2 / cells, heights = new Float32Array(size * size).fill(-Infinity), at = (value: number): number => ((positions[value] ?? 0) + half) / step;
  for (let k = 0; k < triangles.length; k += 3) {
    const a = (triangles[k] ?? 0) * 3, b = (triangles[k + 1] ?? 0) * 3, c = (triangles[k + 2] ?? 0) * 3, ax = at(a), az = at(a + 2), bx = at(b), bz = at(b + 2), cx = at(c), cz = at(c + 2);
    const area = (bx - ax) * (cz - az) - (cx - ax) * (bz - az), ya = positions[a + 1] ?? 0, yb = positions[b + 1] ?? 0, yc = positions[c + 1] ?? 0;
    if (area === 0) continue;
    const left = clamp(Math.ceil(Math.min(ax, bx, cx)), 0, cells), right = clamp(Math.floor(Math.max(ax, bx, cx)), 0, cells), near = clamp(Math.ceil(Math.min(az, bz, cz)), 0, cells), far = clamp(Math.floor(Math.max(az, bz, cz)), 0, cells);
    for (let row = near; row <= far; row++) for (let column = left; column <= right; column++) {
      const u = ((bx - column) * (cz - row) - (cx - column) * (bz - row)) / area, v = ((cx - column) * (az - row) - (ax - column) * (cz - row)) / area, w = 1 - u - v;
      if (Math.min(u, v, w) < -1e-6) continue;
      const i = row * size + column;
      heights[i] = Math.max(heights[i] ?? 0, ya * u + yb * v + yc * w);
    }
  }
  return { size, half, heights: heights.map((height) => (height === -Infinity ? FAR_PAINT.floor : height)) };
}

export function sunlit(field: HeightField, sun: Direction, { disc, beams, lift, from, stride, growth, reach }: March = FAR_PAINT.march): Float32Array {
  const { size, heights } = field, step = spacing(field), last = size - 1.001, rise = Math.atan2(sun[1], Math.hypot(sun[0], sun[2])), turn = Math.atan2(sun[2], sun[0]), top = heights.reduce((most, height) => Math.max(most, height), -Infinity);
  const light = new Float32Array(size * size), chords = beams.map((share) => Math.sqrt(1 - share * share)), whole = chords.reduce((sum, chord) => sum + chord, 0);
  const heightAt = (x: number, z: number): number => {
    const column = Math.floor(x), row = Math.floor(z), u = x - column, v = z - row, i = row * size + column;
    return ((heights[i] ?? 0) * (1 - u) + (heights[i + 1] ?? 0) * u) * (1 - v) + ((heights[i + size] ?? 0) * (1 - u) + (heights[i + size + 1] ?? 0) * u) * v;
  };
  beams.forEach((share, beam) => {
    const way = turn + share * disc / Math.cos(rise), chord = (chords[beam] ?? 0) * disc, towardX = Math.cos(way) / step, towardZ = Math.sin(way) / step, lowest = Math.tan(rise - chord);
    for (let row = 0; row < size; row++) for (let column = 0; column < size; column++) {
      const i = row * size + column, eye = (heights[i] ?? 0) + lift;
      let steepest = -Infinity;
      for (let along = from; along < reach; along += Math.max(stride, along * growth)) {
        const x = column + towardX * along, z = row + towardZ * along;
        if (x < 0 || z < 0 || x >= last || z >= last || eye + lowest * along > top) break;
        steepest = Math.max(steepest, (heightAt(x, z) - eye) / along);
      }
      light[i] = (light[i] ?? 0) + clamp((rise + chord - Math.atan(steepest)) / (chord * 2), 0, 1) * (chords[beam] ?? 0) / whole;
    }
  });
  return light;
}

export function awayFrom(field: HeightField, ways: readonly Track[], homes: readonly (readonly [number, number])[] = []): Float32Array {
  const { size, half } = field, step = spacing(field), away = new Float32Array(size * size).fill(half * 4), diagonal = Math.SQRT2 * step, spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const stand = (x: number, z: number): void => {
    const column = Math.round((x + half) / step), row = Math.round((z + half) / step);
    if (column >= 0 && row >= 0 && column < size && row < size) away[row * size + column] = 0;
  };
  for (const way of ways) for (let station = 0; station < way.length; station += step / 2) {
    const { x, z } = frameAlong(way, station, spot);
    stand(x, z);
  }
  for (const [x, z] of homes) stand(x, z);
  const relax = (i: number, column: number, row: number, back: number): void => {
    for (const [dx, dz, far] of [[back, 0, step], [0, back, step], [back, back, diagonal], [-back, back, diagonal]] as const) {
      if (column + dx < 0 || column + dx >= size || row + dz < 0 || row + dz >= size) continue;
      away[i] = Math.min(away[i] ?? 0, (away[i + dx + dz * size] ?? 0) + far);
    }
  };
  for (let i = 0; i < away.length; i++) relax(i, i % size, Math.floor(i / size), -1);
  for (let i = away.length - 1; i >= 0; i--) relax(i, i % size, Math.floor(i / size), 1);
  return away;
}

export interface FarLand {
  readonly sun: Float32Array;
  readonly growth: Float32Array;
  readonly rock: Float32Array;
}

export function paintFar(field: HeightField, sun: Direction, away: Float32Array, paint = FAR_PAINT): FarLand {
  const { size, half, heights } = field, step = spacing(field), { rim, octaves, march, clouds, growth: grow, crag } = paint, flat = Math.hypot(sun[0], sun[2]), towardX = sun[0] / flat, towardZ = sun[2] / flat, lean = flat / sun[1];
  const forms = sunlit({ size, half, heights: smoothed(heights, size, march.forms) }, sun), fine = sunlit(field, sun), broad = smoothed(heights, size, grow.broad), vast = smoothed(heights, size, grow.vast), mid = smoothed(heights, size, crag.smooth);
  const sky = rolling(gradientNoise(clouds.seed), octaves), patches = grow.seeds.map((seed) => rolling(gradientNoise(seed), octaves)), stones = rolling(gradientNoise(crag.seed), octaves);
  const light = new Float32Array(size * size), growth = new Float32Array(size * size), rock = new Float32Array(size * size);
  const slope = (values: Float32Array, i: number, reach: number): readonly [number, number] => [((values[i + reach] ?? 0) - (values[i - reach] ?? 0)) / (2 * reach * step), ((values[i + reach * size] ?? 0) - (values[i - reach * size] ?? 0)) / (2 * reach * step)];
  for (let row = rim; row < size - rim; row++) for (let column = rim; column < size - rim; column++) {
    const i = row * size + column, x = column * step - half, z = row * step - half, y = heights[i] ?? 0;
    const fallenX = x - towardX * lean * y, fallenZ = z - towardZ * lean * y, along = fallenX * towardX + fallenZ * towardZ, across = fallenZ * towardX - fallenX * towardZ;
    const cloud = smoothstep(...clouds.from, sky(along / clouds.along, across / clouds.across)), remote = smoothstep(...clouds.road, away[i] ?? 0);
    light[i] = (forms[i] ?? 0) * lerp(1, fine[i] ?? 0, march.small) * lerp(1, lerp(clouds.left, 1, cloud), remote);
    if (y < FAR_PAINT.sea) continue;
    const [bx, bz] = slope(broad, i, grow.reach), [mx, mz] = slope(mid, i, crag.reach), steep = Math.hypot(mx, mz), gentle = Math.hypot(bx, bz), shaded = (bx * grow.side[0] + bz * grow.side[1]) / Math.hypot(1, gentle);
    const rolls = patches.reduce((sum, patch, k) => sum + patch(x / (grow.metres[k] ?? 1), z / (grow.metres[k] ?? 1)) * (grow.shares[k] ?? 0), 0);
    growth[i] = smoothstep(...grow.between, grow.base + rolls + shaded * grow.shaded + clamp(((vast[i] ?? 0) - (broad[i] ?? 0)) / grow.valley[0], -1, 1) * grow.valley[1] - smoothstep(grow.high[0], grow.high[1], y) * grow.high[2]);
    rock[i] = smoothstep(...crag.between, smoothstep(...crag.steep, steep) * crag.cliff + stones(x / crag.metres, z / crag.metres) * crag.share + smoothstep(crag.high[0], crag.high[1], y) * crag.high[2]);
  }
  return { sun: light, growth, rock };
}

export async function packed({ sun, growth, rock }: FarLand, size: number, across: number): Promise<Uint8Array> {
  const pixels = new Uint8Array(across * across * 3), share = (size - 1) / across, middle = (values: Float32Array, i: number): number => ((values[i] ?? 0) + (values[i + 1] ?? 0) + (values[i + size] ?? 0) + (values[i + size + 1] ?? 0)) / 4;
  for (let row = 0; row < across; row++) for (let column = 0; column < across; column++) {
    const i = Math.round((row + 0.5) * share - 0.5) * size + Math.round((column + 0.5) * share - 0.5);
    pixels.set([sun, growth, rock].map((values) => Math.round(clamp(middle(values, i), 0, 1) * 255)), (row * across + column) * 3);
  }
  return sharp(pixels, { raw: { width: across, height: across, channels: 3 } }).webp(FAR_PAINT.webp).toBuffer();
}

export function coastField(bytes: Uint8Array): HeightField {
  const { geometry, note } = landGeometry(new Uint8Array(bytes).buffer), triangles = geometry.getIndex();
  if (!triangles) throw new Error('The land has no triangles');
  return heightField(geometry.getAttribute('position').array, triangles.array, note.half);
}

export function homesIn(bytes: Uint8Array): [number, number][] {
  const houses = new Float32Array(openPack<DressNote>(new Uint8Array(bytes).buffer, MeshoptDecoder).part('houses')), wide = Object.keys(HOUSE_ROW).length;
  return Array.from({ length: houses.length / wide }, (_, i) => [houses[i * wide + HOUSE_ROW.x] ?? 0, houses[i * wide + HOUSE_ROW.z] ?? 0]);
}

const [, script] = process.argv;
if (script?.endsWith('far-land.ts')) {
  await MeshoptDecoder.ready;
  const field = coastField(readFileSync('public/mirage/coast/land.bin')), track = buildTrack(MIRAGE_COAST), away = awayFrom(field, [track, createWays(track).sky.track], homesIn(readFileSync(`public/${DRESS.file}`))), file = await packed(paintFar(field, DUSK.sun, away), field.size, FAR_LAND.size);
  writeFileSync(`public/${FAR_LAND.file}`, file);
  console.log(JSON.stringify({ file: FAR_LAND.file, bytes: file.length }));
}
