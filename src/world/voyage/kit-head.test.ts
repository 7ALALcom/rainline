import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { VOYAGE_KIT } from '../../../sim/mirage/voyage.ts';
import { MATRIX } from '../craft-pose.ts';
import { HEAD_NODES, poseHead } from './kit-head.ts';
import { HEAD } from './kit-plan.ts';

const BOW = 2.96, STEP = 0.1 / ((VOYAGE_KIT.head[1]?.[0] ?? 0) - VOYAGE_KIT.head[0][0]), JUMP = 0.06;

function posed(share: number): Map<string, THREE.Matrix4> {
  const into = new Float32Array(HEAD_NODES.length * MATRIX);
  poseHead(share, { ring: 0.4, cone: 1.1 }, into);
  return new Map(HEAD_NODES.map(({ name }, slot) => [name, new THREE.Matrix4().fromArray(into, slot * MATRIX)]));
}

const spot = (at: Map<string, THREE.Matrix4>, name: string, x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(at.get(name) ?? new THREE.Matrix4());

test('the open drill reaches past the car on every side and stays ahead of the bow', () => {
  const open = posed(1);
  for (let cone = 0; cone < HEAD.cone.count; cone++) {
    let widest = 0;
    for (let k = 0; k < HEAD.wing.count; k++) {
      const tip = spot(open, `Wing${cone}${k}`, 0, HEAD.wing.long + 0.05);
      widest = Math.max(widest, Math.hypot(tip.x, tip.y - HEAD.axis));
      assert.ok(tip.z > BOW + 0.3, `wing ${k} of cone ${cone} comes back to ${tip.z}`);
    }
    assert.ok(widest > 2.3 && widest < 2.6, `cone ${cone} cuts out to ${widest}`);
  }
});

test('the folded drill lies in the nose behind its lids', () => {
  const shut = posed(0.001);
  for (let cone = 0; cone < HEAD.cone.count; cone++) {
    const { x, y, z } = spot(shut, `Cone${cone}`);
    assert.ok(Math.abs(x) < 0.01 && y > 0 && y < 0.5 && z > 1.1 && z < 2.2, `cone ${cone} lies at ${x} ${y} ${z}`);
  }
});

test('no part of the drill jumps while it unfolds', () => {
  let before = posed(STEP / 4);
  for (let share = STEP; share <= 1; share += STEP) {
    const now = posed(share);
    for (const { name } of HEAD_NODES) assert.ok(spot(now, name).distanceTo(spot(before, name)) < JUMP, `${name} jumps at ${share}`);
    before = now;
  }
});
