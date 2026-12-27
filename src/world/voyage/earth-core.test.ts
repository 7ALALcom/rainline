import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voyageRoom, VOYAGE } from '../../../sim/mirage/voyage.ts';
import { coreGeometry, mouthRadius, plantNeedles, plugOpen } from './earth-core.ts';
import { CORE, THROAT } from './earth-plan.ts';
import { cooledAt, nearerAt } from './earth-sun.ts';

test('the needles of iron stay out of the lane and inside the core', () => {
  const needles = plantNeedles(1);
  assert.ok(needles.length > 40);
  for (const { x, y, z, dx, dy, dz, tall } of needles) {
    for (const along of [0, tall]) {
      assert.ok(Math.hypot(x + dx * along, y + dy * along, z + dz * along) < CORE.wide);
      assert.ok(Math.hypot(x + dx * along, y + dy * along) > voyageRoom(VOYAGE.centre) + 4);
    }
  }
});

test('the glare before the throat stays shut until the first dark rock and is gone at the mouth', () => {
  assert.equal(plugOpen(2090), 0);
  assert.equal(plugOpen(THROAT.from - 12), 1);
  assert.ok(mouthRadius > 20 && mouthRadius < CORE.wide / 2);
});

test('the core is hottest at its middle and cools on the way out', () => {
  assert.equal(nearerAt(VOYAGE.centre), 1);
  assert.equal(nearerAt(1900), 0);
  assert.ok(Math.abs(nearerAt(VOYAGE.centre - 40) - nearerAt(VOYAGE.centre + 40)) < 1e-9);
  assert.ok(cooledAt(2040) === 0 && cooledAt(THROAT.from) === 1);
});

test('the wall of the core faces its inside', () => {
  const geometry = coreGeometry(12, 8), place = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
  for (let i = 0; i < place.count; i++) {
    const x = place.getX(i), y = place.getY(i), z = place.getZ(i);
    if (Math.hypot(x, y) > 1) assert.ok(x * normal.getX(i) + y * normal.getY(i) + z * normal.getZ(i) < 0);
  }
});
