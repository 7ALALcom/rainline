import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { LINING, lineWall, spread, wallMask, type Mask } from './aqueduct-lining.ts';
import { OPEN, RUBBLE, SCARS } from './aqueduct-losses.ts';
import { faceAt } from './aqueduct-wear.ts';

const FACE = faceAt(12), WITHIN = 0.2;
type Front = readonly [from: number, to: number, low: number, high: number, z: number];

function wall(...blocks: readonly Front[]): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(blocks.flatMap(([from, to, low, high, z]) => [from, low, z, to, low, z, to, high, z, from, high, z])), 3));
  geometry.setIndex(blocks.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((corner) => corner + i * 4)));
  return geometry;
}
const count = ({ filled }: Mask): number => filled.reduce((sum, cell) => sum + cell, 0);
const quiet = (): Promise<void> => Promise.resolve();

test('only the front of the wall is lined, not what stands behind it or looks away', async () => {
  const cells = async (...more: readonly Front[]): Promise<number> => count(await wallMask(wall([0, 4, 10, 14, FACE], ...more), quiet)), front = await cells(), whole = (4 / LINING.cell) ** 2;
  assert.ok(Math.abs(front - whole) <= 1, `${front} of ${whole}`);
  assert.equal(await cells([6, 10, 10, 14, FACE - 1]), front);
  assert.equal(await cells([10, 6, 10, 14, FACE]), front);
});

test('a crack closes, an arch stays open', async () => {
  const crack = LINING.cell * (LINING.closed - 1), mask = spread(await wallMask(wall([0, 4, 10, 14, FACE], [4 + crack, 8, 10, 14, FACE], [12, 16, 10, 14, FACE]), quiet), LINING.closed, 1), middle = Math.round((12 - mask.fromY) / LINING.cell), at = (x: number): number | undefined => mask.filled[middle * mask.columns + Math.round((x - mask.fromX) / LINING.cell)];
  assert.equal(at(4 + crack / 2), 1);
  assert.equal(at(10), 0);
  assert.ok(count(spread(mask, LINING.closed, 0)) < count(mask));
});

test('the lining stands behind the stones and every scar, closes its sides and never reaches the edges of the wall', async () => {
  const bed = await lineWall(wall([0, 6, 9, 15, FACE]), quiet);
  assert.ok(bed.open.length > 0 && bed.open.every((open) => open === OPEN.lining));
  assert.ok(LINING.deep > Math.max(...SCARS.map(({ deep }) => deep)) + RUBBLE.bumps.most, 'no scar is cut through to it');
  assert.equal(bed.places.length, bed.open.length * 3);
  const areas = new Map<string, number>();
  for (let i = 0; i < bed.open.length; i++) {
    const [x = 0, y = 0, z = 0] = bed.places.slice(i * 3, i * 3 + 3);
    assert.ok(Math.min(x, 6 - x, y - 9, 15 - y) > WITHIN, `${x}, ${y}`);
    assert.ok(z === 0 || Math.abs(z - faceAt(y) + LINING.deep) < 1e-6, String(z));
  }
  for (let i = 0; i < bed.corners.length; i += 3) {
    const [a, b, c] = bed.corners.slice(i, i + 3).map((corner) => new THREE.Vector3(...bed.places.slice(corner * 3, corner * 3 + 3))), way = new THREE.Vector3(...bed.ways.slice((bed.corners[i] ?? 0) * 3, (bed.corners[i] ?? 0) * 3 + 3));
    assert.ok(a && b && c);
    const panel = new THREE.Triangle(a, b, c), side = way.toArray().join();
    assert.ok(panel.getNormal(new THREE.Vector3()).dot(way) > 0.9, 'every panel faces out of the wall');
    areas.set(side, (areas.get(side) ?? 0) + panel.getArea());
  }
  const long = 6 - LINING.cell * LINING.inside * 2, deep = faceAt(12) - LINING.deep, near = (side: string, wanted: number): void => assert.ok(Math.abs((areas.get(side) ?? 0) - wanted) < wanted * 0.08, `${side}: ${areas.get(side)} for ${wanted}`);
  near('0,0,1', long ** 2);
  for (const side of ['0,1,0', '0,-1,0', '1,0,0', '-1,0,0']) near(side, long * deep);
});

test('a wall without faces is refused', async () => {
  await assert.rejects(() => wallMask(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(3), 3)), quiet));
});
