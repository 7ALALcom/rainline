import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MARK, VOYAGE_KIT } from '../../../sim/mirage/voyage.ts';
import { MATRIX } from '../craft-pose.ts';
import { poseRockets, rocketBurn, ROCKET_BEATS, ROCKET_NODES, vacuumAt } from './kit-rockets.ts';

const [ignites] = [VOYAGE_KIT.rockets[0][0]], STEP = 0.1 / ((VOYAGE_KIT.rockets[1]?.[0] ?? 0) - ignites), JUMP = 0.06;

function mouthsAt(share: number, steer = 0, climb = 0): readonly { at: THREE.Vector3; way: THREE.Vector3 }[] {
  const into = new Float32Array(ROCKET_NODES.length * MATRIX), mouths = new Float32Array(2 * MATRIX);
  poseRockets(share, { steer, climb }, into, mouths);
  return [0, 1].map((side) => {
    const m = new THREE.Matrix4().fromArray(mouths, side * MATRIX);
    return { at: new THREE.Vector3().setFromMatrixPosition(m), way: new THREE.Vector3(0, 0, -1).transformDirection(m) };
  });
}

test('both engines end up behind the car and blow straight back', () => {
  const [left, right] = mouthsAt(1);
  assert.ok(left && right && left.at.x > 0.5 && Math.abs(left.at.x + right.at.x) < 1e-5);
  for (const { at, way } of [left, right]) assert.ok(at.z < -3 && at.y > 1 && way.z < -0.999, `a mouth is at ${at.toArray()} and looks ${way.toArray()}`);
});

test('steering turns both flames to the same side', () => {
  const [left, right] = mouthsAt(1, 1);
  assert.ok(left && right && Math.abs(left.way.x) > 0.1 && Math.abs(left.way.x - right.way.x) < 1e-5);
});

test('no flame burns before both engines stand still behind the car', () => {
  const [from] = ROCKET_BEATS.burn, early = mouthsAt(from), late = mouthsAt(1);
  early.forEach(({ at, way }, side) => assert.ok(at.distanceTo(late[side]?.at ?? at) < 0.03 && way.angleTo(late[side]?.way ?? way) < 0.03));
  for (let share = 0; share <= from; share += 0.02) assert.equal(rocketBurn(share), 0);
  assert.equal(rocketBurn(1), 1);
});

test('each engine appears below the deck and never jumps on its way out', () => {
  const before: (THREE.Vector3 | null)[] = [null, null];
  for (let share = STEP; share <= 1; share += STEP) {
    mouthsAt(share).forEach(({ at, way }, side) => {
      if (way.lengthSq() < 0.5) return;
      const last = before[side];
      if (last) assert.ok(at.distanceTo(last) < JUMP, `an engine jumps ${at.distanceTo(last)} m at ${share}`);
      else assert.ok(at.y < 0.75 && at.z > -1.2 && at.z < 0.4, `an engine appears at ${at.toArray()}`);
      before[side] = at;
    });
  }
  assert.ok(before[0] && before[1]);
});

test('the flame is thick in the air and thin in space', () => {
  assert.equal(vacuumAt(MARK.bursts), 0);
  assert.equal(vacuumAt((MARK.space + MARK.falls) / 2), 1);
  assert.ok(vacuumAt(MARK.plasma[1]) < 0.5);
});
