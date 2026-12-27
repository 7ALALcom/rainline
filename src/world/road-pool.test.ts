import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { layPool, poolShape, ROAD_POOL, type RoadAhead } from './road-pool.ts';

const LONG = 24, WIDE = 7.6;

function laid(from: number, stretch: number, ahead: RoadAhead): { readonly z: number; readonly y: number; readonly x: number }[] {
  const pool = new THREE.Mesh(poolShape([WIDE, LONG]));
  pool.scale.z = stretch;
  pool.position.z = from + LONG * stretch / 2;
  layPool(pool, ahead);
  const places = pool.geometry.getAttribute('position');
  return Array.from({ length: places.count }, (_, i) => ({ x: places.getX(i), y: places.getY(i), z: pool.position.z + places.getZ(i) * stretch }));
}

test('a pool of light lies on a road that rises, dips or bends away, along its whole length and also when a wall cuts it short', () => {
  for (const road of [(z: number) => 0.001 * z * z, (z: number) => -0.02 * z, () => 0]) for (const stretch of [1, 0.4]) {
    const spots = laid(2.25, stretch, road);
    assert.equal(spots.length, (ROAD_POOL.rows + 1) * 2);
    for (const { y, z } of spots) assert.ok(Math.abs(y - road(z)) < 1e-6, `${y} at ${z}`);
    const reach = spots.map(({ z }) => z);
    assert.ok(Math.abs(Math.min(...reach) - 2.25) < 1e-6 && Math.abs(Math.max(...reach) - 2.25 - LONG * stretch) < 1e-6);
  }
});

test('on a road that climbs and turns away each edge of a pool takes the height of the road under it', () => {
  const road = (z: number, x: number): number => 0.014 * (z - 0.1 * x) ** 2, spots = laid(2.25, 1, road);
  for (const { x, y, z } of spots) assert.ok(Math.abs(y - road(z, x)) < 1e-6, `${y} at ${x} ${z}`);
  const far = spots.filter(({ z }) => z > LONG).map(({ y }) => y);
  assert.ok(far.length > 1 && Math.max(...far) - Math.min(...far) > 0.2, 'one height for both would sink one edge below the road');
});

test('both edges of a pool are level on a road that is level from side to side', () => {
  const spots = laid(2.25, 1, (z) => Math.sin(z));
  for (let i = 0; i < spots.length; i += 2) assert.ok(spots[i]?.y === spots[i + 1]?.y && spots[i]?.x === -(spots[i + 1]?.x ?? 0));
});
