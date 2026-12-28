import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HORIZON } from '../../../sim/mirage/horizon.ts';
import { MATRIX } from '../craft-pose.ts';
import { poseRockets, ROCKET_NODES } from './kit-rockets.ts';
import { tidalStretch } from './tidal.ts';

test('the tide anchors both nozzles and eases through one forward surge and one rebound', () => {
  const group = new THREE.Group(), mouths = new Float32Array(2 * MATRIX);
  poseRockets(1, { steer: 0, climb: 0 }, new Float32Array(MATRIX * ROCKET_NODES.length), mouths);
  const nozzles = [0, MATRIX].map((i) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(mouths, i)));
  let previous = 1, shortest = 1, longest = 1, reversals = 0, direction = 0;
  for (let v = HORIZON.station; v <= HORIZON.window; v += 0.5) {
    tidalStretch(group, v, 1);
    group.updateMatrix();
    const length = group.scale.z, delta = length - previous;
    assert.ok(Math.abs(delta) < 0.06 && group.matrix.determinant() > 0.65);
    if (delta && direction && Math.sign(delta) !== direction) reversals++;
    if (delta) direction = Math.sign(delta);
    for (const point of nozzles) {
      const nozzle = point.clone().applyMatrix4(group.matrix);
      assert.ok(Math.abs(nozzle.z - point.z) < 0.00001 && Math.abs(nozzle.y - point.y) < 0.00001);
    }
    previous = length;
    longest = Math.max(longest, length);
    shortest = Math.min(shortest, length);
  }
  assert.equal(reversals, 2);
  assert.ok(longest > 3 && shortest < 0.9);
  assert.equal(previous, 1);
  tidalStretch(group, HORIZON.crossing, 1);
  tidalStretch(group, HORIZON.crossing, 0);
  group.updateMatrix();
  assert.ok(group.matrix.equals(new THREE.Matrix4()));
});
