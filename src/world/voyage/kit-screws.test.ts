import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VOYAGE_KIT } from '../../../sim/mirage/voyage.ts';
import { MATRIX } from '../craft-pose.ts';
import { poseScrews, SCREW_BEATS, SCREW_NODES } from './kit-screws.ts';

function ducts(share: number): readonly THREE.Vector3[] {
  const into = new Float32Array(SCREW_NODES.length * MATRIX);
  poseScrews(share, 0.7, into);
  return ['DuctL', 'DuctR'].map((duct) => new THREE.Vector3().setFromMatrixPosition(new THREE.Matrix4().fromArray(into, SCREW_NODES.findIndex(({ name }) => name === duct) * MATRIX)));
}

test('the screws lie inside the floats until their lids are open and then rise above them', () => {
  for (const { x, y, z } of [...ducts(0.06), ...ducts(SCREW_BEATS.swing[0])]) assert.ok(Math.abs(x) > 0.95 && Math.abs(x) < 1.52 && y > 0.16 && y < 0.62 && z > -2.3 && z < -1.6, `a folded duct is at ${x} ${y} ${z}`);
  for (const { y, z } of ducts(1)) assert.ok(y > 1 && z < -2, `an open duct is at ${y} ${z}`);
});

test('left and right screw mirror each other', () => {
  const [left, right] = ducts(1);
  assert.ok(left && right && Math.abs(left.x + right.x) < 1e-5 && Math.abs(left.y - right.y) < 1e-5);
});

test('no screw jumps on its way out', () => {
  const step = 0.1 / ((VOYAGE_KIT.screws[1]?.[0] ?? 0) - VOYAGE_KIT.screws[0][0]);
  let before = ducts(0.06);
  for (let share = 0.06 + step; share <= 1; share += step) {
    const now = ducts(share);
    now.forEach((at, side) => assert.ok(at.distanceTo(before[side] ?? at) < 0.06, `a screw jumps at ${share}`));
    before = now;
  }
});
