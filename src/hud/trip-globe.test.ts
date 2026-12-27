import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import { globeLine, globePoint, TRIP_GLOBE } from './trip-globe.ts';

test('the mark goes straight through the middle and all the way round back to the top', () => {
  const start = globePoint(0), core = globePoint((MARK.shaft + MARK.bursts) / 2), out = globePoint(MARK.bursts), orbit = globePoint(3500), home = globePoint(VOYAGE.metres);
  assert.deepEqual([start.x, start.y], [0, -TRIP_GLOBE.earth]);
  assert.ok(Math.hypot(core.x, core.y) < 2);
  assert.ok(Math.abs(out.x) < 1e-6 && Math.abs(out.y - TRIP_GLOBE.earth) < 1e-6);
  assert.ok(Math.abs(Math.hypot(orbit.x, orbit.y) - TRIP_GLOBE.orbit) < 0.01 && orbit.x > TRIP_GLOBE.earth / 2);
  assert.ok(Math.abs(home.x) < 1e-6 && Math.abs(home.y + TRIP_GLOBE.earth) < 1e-6);
});

test('the mark never jumps and the finished line grows with it', () => {
  const line = globeLine();
  let last = globePoint(0), share = line.shareAt(0);
  assert.equal(share, 0);
  for (let v = 5; v <= VOYAGE.metres; v += 5) {
    const now = globePoint(v), next = line.shareAt(v);
    assert.ok(Math.hypot(now.x - last.x, now.y - last.y) < 1, `v ${v}`);
    assert.ok(next >= share);
    last = now;
    share = next;
  }
  assert.equal(share, 1);
});
