import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planPlates } from './ground.ts';
import { crumbField, crumbMatrix, crumbShape, CRUMBS, planCrumbs } from './plate-crumbs.ts';
import { breaksAt, PLATE_FLIP, PLATE_TAKES } from './plate-dust.ts';

const track = buildTrack(MIRAGE_COAST), plates = planPlates(track), crumbs = planCrumbs(track, plates);

test('pieces break off while their plate turns, small ones far more often than big ones', () => {
  assert.equal(crumbs.length, Math.ceil(plates.length / CRUMBS.every));
  const sizes = crumbs.map(({ size }) => size[0]).sort((a, b) => a - b);
  assert.ok((sizes[Math.floor(sizes.length / 2)] ?? 1) < 0.09 && (sizes.at(-1) ?? 0) > 0.17 && (sizes.at(-1) ?? 1) <= CRUMBS.size.to);
  crumbs.forEach(({ released, lasts, axis, at: [x, , z] }, i) => {
    const plate = plates[i * CRUMBS.every];
    assert.ok(plate);
    const after = released - breaksAt(plate.station + plate.delay);
    assert.ok(after > 0 && after < PLATE_FLIP && lasts > 0.2 && lasts < 1.4, `${i} ${after} ${lasts}`);
    assert.ok(Math.hypot(x - plate.x, z - plate.z) <= Math.hypot(plate.size[0], plate.size[2]) / 2 + 1e-6, 'it breaks off its own plate');
    assert.ok(Math.abs(Math.hypot(...axis) - 1) < 1e-6);
  });
});

test('a piece is under the road before it is gone', () => {
  const matrix = new THREE.Matrix4(), place = new THREE.Vector3();
  for (const crumb of crumbs) {
    place.setFromMatrixPosition(crumbMatrix(crumb, crumb.lasts, matrix));
    const road = crumb.at[1] - CRUMBS.above;
    assert.ok(Math.abs(road - place.y - crumb.size[0] * CRUMBS.sinks) < 1e-6, String(place.y - road));
    place.setFromMatrixPosition(crumbMatrix(crumb, 0, matrix));
    assert.ok(place.y > road);
  }
});

test('only pieces in the air are drawn, and none before or after the wave', () => {
  const { mesh, update } = crumbField(crumbs, new THREE.MeshBasicMaterial());
  let most = 0;
  for (let now = 0; now < PLATE_TAKES + 1.5; now += 0.05) {
    update(now);
    const flying = crumbs.filter(({ released, lasts }) => now > released && now < released + lasts).length;
    assert.equal(mesh.visible ? mesh.count : 0, flying, String(now));
    most = Math.max(most, flying);
  }
  assert.ok(most > 40);
  for (const now of [null, 0, PLATE_TAKES + 1.5]) {
    update(now);
    assert.ok(!mesh.visible);
  }
});

test('a piece is a closed lump of twenty faces', () => {
  const shape = crumbShape(), spots = shape.getAttribute('position');
  assert.equal(spots.count, 60);
  assert.equal(new Set(Array.from({ length: spots.count }, (_, i) => [spots.getX(i), spots.getY(i), spots.getZ(i)].map((part) => part.toFixed(4)).join())).size, 12);
});
