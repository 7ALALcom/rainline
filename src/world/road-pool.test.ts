import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { FOLD } from '../../sim/mirage/fold.ts';
import { foldAt, foldContact, foldLength, foldPoint } from '../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../sim/track.ts';
import { createFoldRig } from './mirage/fold-pose.ts';
import { aimBeam, blankBeam, layPool, poolShape, ROAD_POOL, type RoadAhead } from './road-pool.ts';

const LONG = 24, WIDE = 7.6;

test('road lighting follows the car through its final placement and fades out with its lamps', () => {
  const car = new THREE.Group(), field = blankBeam(), pool = new THREE.Mesh(poolShape([WIDE, LONG]), new THREE.MeshBasicMaterial({ map: new THREE.Texture(), opacity: 0.16 }));
  assert.equal(field.uBeamFrame.value.w, 0);
  for (const stretch of [1, 0.42, 0]) {
    pool.scale.z = stretch;
    pool.position.z = 2.25 + LONG * stretch / 2;
    aimBeam(field, car, pool);
    const frame = field.uBeamFrame.value;
    assert.equal(frame.x, 1 / WIDE);
    assert.equal(frame.y, stretch ? 1 / (stretch * LONG) : 0);
    assert.equal(frame.z, 2.25);
    assert.equal(frame.w, stretch ? pool.material.opacity : 0);
    assert.equal(field.tBeam.value, pool.material.map);
    assert.ok(field.uBeamRoad.value.every((edge) => edge.length() === 0));
  }
  pool.material.opacity = 0;
  pool.scale.z = 1;
  aimBeam(field, car, pool);
  assert.equal(field.uBeamFrame.value.w, 0);
});

test('the light follows the actual climb, inversion and descent without crossing onto the street below', () => {
  const track = buildTrack(MIRAGE_COAST), rig = createFoldRig(), field = blankBeam(), root = new THREE.Group();
  const pool = new THREE.Mesh(poolShape([WIDE, LONG]), new THREE.MeshBasicMaterial()), start = 2.25;
  pool.position.z = start + LONG / 2;
  const roof = (FOLD.entry[1] + FOLD.exit[0]) / 2;
  for (const at of [FOLD.from - 8, FOLD.from, FOLD.from + 33, FOLD.entry[1] - 8, roof, FOLD.exit[0], FOLD.to - 33, FOLD.to - 8]) {
    const { base } = foldContact(track, at, 0);
    root.position.set(base.x, 0, base.z);
    root.rotation.set(0, Math.atan2(base.tx, base.tz), 0);
    const patch = rig.prepare(track, at, root);
    assert.ok(patch);
    aimBeam(field, root, pool, (z, x) => patch.ahead(z * base.tx + x * base.nx, z * base.tz + x * base.nz));
    rig.place(root);
    assert.equal(field.uBeamCar.value, root.matrixWorld);
    const toLocal = field.uBeamCar.value.clone().invert();
    let lit = 0;
    for (let m = 1; m <= 30; m++) for (const across of [-3, 0, 3]) {
      const world = foldPoint(track, foldAt(foldLength(at) + m), across);
      const point = new THREE.Vector3(world.x, world.y, world.z).applyMatrix4(toLocal);
      const u = point.x / WIDE + 0.5, v = (point.z - start) / LONG;
      if (u <= 0 || u >= 1 || v <= 0 || v >= 1 || Math.abs(point.y / point.z) >= ROAD_POOL.pitch[1]) continue;
      const along = v * ROAD_POOL.rows, row = Math.floor(along);
      const a = field.uBeamRoad.value[row], b = field.uBeamRoad.value[row + 1];
      assert.ok(a && b);
      const edges = a.clone().lerp(b, along - row), surface = edges.x * (1 - u) + edges.y * u;
      assert.ok(Math.abs(point.y - surface) < ROAD_POOL.contact[0], JSON.stringify({ at, m, across, point, surface }));
      if (at === roof) {
        const lower = new THREE.Vector3(world.x, 0, world.z).applyMatrix4(toLocal);
        assert.ok(Math.abs(lower.y - surface) > ROAD_POOL.contact[1]);
      }
      lit++;
    }
    assert.ok(lit >= 32, `${lit} samples in beam at ${at}`);
  }
});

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
