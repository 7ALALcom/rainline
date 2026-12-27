import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../sim/track.ts';
import { awayFrom, FAR_PAINT, heightField, paintFar, sunlit, type HeightField } from './far-land.ts';

const RIDGE = { size: 129, half: 192, at: 48, high: 30, wide: 12 } as const, SUN = [0.98, 0.21, 0] as const;

function ridge(high: number = RIDGE.high): HeightField {
  const { size, half, at, wide } = RIDGE, step = half * 2 / (size - 1);
  return { size, half, heights: Float32Array.from({ length: size * size }, (_, i) => Math.max(0, high * (1 - Math.abs(i % size * step - half - at) / wide))) };
}

const row = (field: HeightField, values: Float32Array): ((x: number) => number) => (x) => values[Math.round((x + field.half) / (field.half * 2 / (field.size - 1))) + field.size * (field.size >> 1)] ?? -1;

test('the drawn triangles give the height of every point, and open sea lies deep', () => {
  const { heights } = heightField([-2, 0, -2, 2, 4, -2, 2, 4, 2, -2, 0, 2], [0, 1, 2, 0, 2, 3], 4, 8), at = (x: number, z: number): number => heights[(z + 4) * 9 + x + 4] ?? 0;
  assert.deepEqual([at(-2, 0), at(0, 0), at(2, 1)], [0, 2, 4]);
  assert.equal(at(4, 4), FAR_PAINT.floor);
});

test('a ridge throws its shade away from the sun as far as the low light carries it', () => {
  const field = ridge(), sun = row(field, sunlit(field, SUN)), reach = RIDGE.high * SUN[0] / SUN[1];
  assert.equal(sun(RIDGE.at + 40), 1);
  assert.equal(sun(RIDGE.at - reach * 0.3), 0);
  assert.equal(sun(RIDGE.at - reach * 0.6), 0);
  assert.equal(sun(RIDGE.at - reach * 1.3), 1);
});

test('the edge of a shade is softer the further it falls from the ridge', () => {
  const wide = (high: number): number => {
    const low = ridge(high), light = row(low, sunlit(low, SUN));
    let half = 0;
    for (let x = -RIDGE.half + 6; x < RIDGE.at - RIDGE.wide; x += 3) half += light(x) > 0.03 && light(x) < 0.97 ? 1 : 0;
    return half;
  };
  assert.ok(wide(12) > 1 && wide(30) > wide(12) * 1.5, `${wide(12)} and ${wide(30)}`);
});

test('distances are measured from the nearest road', () => {
  const field: HeightField = { size: 257, half: 900, heights: new Float32Array(257 * 257) }, track = buildTrack(MIRAGE_COAST), away = awayFrom(field, [track]), step = field.half * 2 / (field.size - 1);
  const { x, z, nx, nz } = frameAlong(track, 2300, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), at = (side: number): number => away[Math.round((z + nz * side + field.half) / step) * field.size + Math.round((x + nx * side + field.half) / step)] ?? -1;
  assert.ok(at(0) < step * 1.5);
  assert.ok(Math.abs(Math.min(at(100), at(-100)) - 100) < 20, `${at(100)} ${at(-100)}`);
});

test('clouds never shade the land beside the road, and every painted value is a share', () => {
  const field = { ...ridge(), heights: new Float32Array(RIDGE.size ** 2).fill(20) }, near = paintFar(field, SUN, new Float32Array(RIDGE.size ** 2)), far = paintFar(field, SUN, new Float32Array(RIDGE.size ** 2).fill(1000));
  const inner = (values: Float32Array): number[] => Array.from(values).filter((_, i) => i % RIDGE.size > 4 && i % RIDGE.size < RIDGE.size - 5 && i > RIDGE.size * 5 && i < RIDGE.size * (RIDGE.size - 5));
  assert.equal(Math.min(...inner(near.sun)), 1);
  assert.ok(Math.min(...inner(far.sun)) < 0.9);
  for (const values of Object.values(far)) assert.ok(values.every((value: number) => value >= 0 && value <= 1));
});
