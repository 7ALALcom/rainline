import assert from 'node:assert/strict';
import { test } from 'node:test';
import { houseNeighbours, type Spot } from './house-neighbours.ts';

function allPairs(places: readonly Spot[], reach: number): ReturnType<typeof houseNeighbours> {
  return places.map(([x, z], row) => places.flatMap(([px, pz], other) => {
    const away = Math.hypot(px - x, pz - z);
    return other !== row && away < reach ? [{ row: other, away }] : [];
  }));
}

test('house neighbours keep the original row order across cell edges and exclude the exact radius', () => {
  const places: Spot[] = [[9, 9], [-10, 0], [10, 10], [0, 0], [-1, 1], [0, 0], [6, -8], [0, -9], [-11, -3], [10, -1], [-0.01, 0.01]];
  assert.deepEqual(houseNeighbours(places, 10), allPairs(places, 10));
  assert.deepEqual(houseNeighbours([], 10), []);
});

test('a scattered town finds the same distances as comparing every house to every other house', () => {
  const places = Array.from({ length: 250 }, (_, row): Spot => [(row * 43) % 227 - 114, (row * 37) % 149 - 75]);
  for (const reach of [1, 21, 26]) assert.deepEqual(houseNeighbours(places, reach), allPairs(places, reach));
});
