import assert from 'node:assert/strict';
import { test } from 'node:test';
import sharp from 'sharp';
import { SEA_TEXTURES } from '../src/fx/sea-textures.ts';
import { WAKE } from '../src/fx/wake.ts';
import { DUSK } from '../src/world/mirage/sky.ts';
import { CHURN_PICTURE, churnPlanes, smeared, sunlit, wrappedSlopes } from './churn-picture.ts';

const SIZE = 96, mean = (values: ArrayLike<number>): number => Array.from(values).reduce((sum, value) => sum + value, 0) / values.length;

test('the churned water repeats without a seam', () => {
  const field = wrappedSlopes(3, 6, 14);
  for (const place of [0.03, 0.31, 0.77]) {
    assert.ok(Math.abs(field(place, 0) - field(place, 1)) < 1e-4);
    assert.ok(Math.abs(field(0, place) - field(1, place)) < 1e-4);
  }
  assert.notEqual(field(0.12, 0.4), field(0.52, 0.4));
});

test('a smear runs along the way of the boat only, round the edge, and loses nothing', () => {
  const spot = new Float32Array(SIZE * SIZE), rows = 8, column = 30;
  spot[column] = 1;
  const drawn = smeared(spot, SIZE, rows), lit = [...drawn.keys()].filter((i) => (drawn[i] ?? 0) > 1e-6);
  assert.equal(lit.length, rows + 1);
  assert.ok(lit.every((i) => i % SIZE === column) && lit.some((i) => i > SIZE * (SIZE - 5)));
  assert.ok(Math.abs(mean(drawn) - mean(spot)) < 1e-6);
});

test('the low sun stands behind the boat: slopes that climb ahead are bright, and what lies beyond a crest is in its shadow', () => {
  const ridge = Float32Array.from({ length: SIZE * SIZE }, (_, i) => Math.max(0, 0.6 - Math.abs(Math.floor(i / SIZE) - 40) * 0.05)), lit = sunlit(ridge, SIZE, CHURN_PICTURE.metres), at = (row: number): number => lit[row * SIZE + 20] ?? 0;
  assert.ok(at(34) > at(10) * 2 && at(46) < at(10) && at(54) < at(10) && Math.abs(at(90) - at(10)) < 0.02, [at(10), at(34), at(46), at(54), at(90)].join(' '));
  const { up, along } = CHURN_PICTURE.sun, high = DUSK.sun[1] / Math.hypot(...DUSK.sun);
  assert.ok(Math.abs(up ** 2 + along ** 2 - 1) < 1e-3 && Math.abs(up - high) < 0.02, String(high));
});

test('the cover keeps its share at every cut, the edges meet and the light has both shade and crests', () => {
  const { lit, order, height } = churnPlanes(SIZE);
  for (const cut of [0.2, 0.5, 0.8]) {
    const share = order.filter((value) => value > cut).length / order.length;
    assert.ok(Math.abs(share - (1 - cut)) < 0.03, `${cut}: ${share}`);
  }
  for (const plane of [lit, order, height]) for (const [step, next] of [[SIZE, 1], [1, SIZE]] as const) {
    let seam = 0, inside = 0;
    for (let i = 0; i < SIZE; i++) {
      seam += Math.abs((plane[i * step] ?? 0) - (plane[i * step + (SIZE - 1) * next] ?? 0));
      inside += Math.abs((plane[i * step + 40 * next] ?? 0) - (plane[i * step + 41 * next] ?? 0));
    }
    assert.ok(seam < inside * 2 + SIZE * 0.05, `${seam} against ${inside}`);
  }
  assert.ok(Math.min(...lit) >= 0 && Math.max(...lit) <= 1 && Math.max(...lit) > mean(lit) * 1.8);
});

test('the picture in the game is the one the shader counts on: its size in metres and the middle of its light', async () => {
  assert.deepEqual(CHURN_PICTURE.metres, SEA_TEXTURES.churn);
  const file = `public/${SEA_TEXTURES.pictures.churn}`, { width, height, channels } = await sharp(file).metadata(), { channels: planes } = await sharp(file).stats();
  assert.deepEqual([width, height, channels], [CHURN_PICTURE.size, CHURN_PICTURE.size, 3]);
  const [light, cover, high] = planes.map(({ mean: middle }) => middle / 255);
  assert.ok(Math.abs((light ?? 0) - WAKE.churn.mean) < 0.02, String(light));
  for (const middle of [cover, high]) assert.ok(Math.abs((middle ?? 0) - 0.5) < 0.01, String(middle));
});
