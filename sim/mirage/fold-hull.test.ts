import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack } from '../track.ts';
import { carHull, overlapOf } from '../world/car-hull.ts';
import { MIRAGE_COAST } from './course.ts';
import { FOLD } from './fold.ts';
import { foldHull } from './fold-hull.ts';
import { foldPatch } from './fold-ride.ts';

test('nose and broadside contact match the visible separation on the wall, roof and returning road', () => {
  const track = buildTrack(MIRAGE_COAST), shape = carHull('player');
  for (const at of [FOLD.from + 33, FOLD.closed, FOLD.to - 33, FOLD.to + 83]) {
    const patch = foldPatch(track, at, 0);
    assert.ok(patch);
    const { scale, tx, tz } = patch;
    for (const angle of [0, Math.PI / 2, Math.PI, -0.7]) {
      const yaw = Math.atan2(tx, tz) + angle;
      const hull = foldHull(shape, yaw, tx, tz, scale), here = { x: 0, z: 0, yaw };
      for (let gap = 0.5; gap < 7; gap += 0.05) {
        const real = { x: tx * gap, z: tz * gap, yaw }, projected = { x: real.x * scale, z: real.z * scale, yaw };
        assert.equal(Boolean(overlapOf(hull, here, hull, projected)), Boolean(overlapOf(shape, here, shape, real)), JSON.stringify({ at, angle, gap }));
      }
    }
  }
});
