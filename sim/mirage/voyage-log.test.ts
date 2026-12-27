import assert from 'node:assert/strict';
import { test } from 'node:test';
import { orbitShare, tripLevel, tripShown, tripSpeed } from './voyage-log.ts';
import { MARK, VOYAGE } from './voyage.ts';

test('the depth falls all the way to the middle of the earth and climbs out on the far side', () => {
  let last = 1;
  for (let v = MARK.sinks; v < VOYAGE.centre; v += 5) {
    const level = tripLevel(v);
    assert.ok(level <= last && level <= 0, `v ${v} level ${level}`);
    last = level;
  }
  assert.equal(Math.round(tripLevel(VOYAGE.centre)), -6.371e6);
  for (let v = VOYAGE.centre + 5; v < MARK.space; v += 5) {
    const level = tripLevel(v);
    assert.ok(level >= last, `v ${v} level ${level}`);
    last = level;
  }
  assert.equal(Math.round(tripLevel(MARK.space)), 408000);
});

test('the level comes home without a jump and hides before the wheels touch', () => {
  for (let v = 0; v < VOYAGE.metres; v += 1) {
    const now = Math.abs(tripLevel(v)), next = Math.abs(tripLevel(v + 1));
    assert.ok(Math.abs(next - now) <= 1500 || Math.max(now, next) / Math.max(1, Math.min(now, next)) < 1.5, `v ${v} ${now} ${next}`);
  }
  assert.equal(tripShown(MARK.sinks), false);
  assert.equal(tripShown(VOYAGE.centre), true);
  assert.equal(tripShown(VOYAGE.metres), false);
});

test('only the orbit runs at orbital speed', () => {
  for (const v of [0, MARK.shaft, VOYAGE.centre, MARK.bursts, MARK.glides, VOYAGE.metres]) assert.equal(tripSpeed(100, v), 100);
  const orbit = tripSpeed(130, 3400) * 3.6 / 1.609344;
  assert.ok(orbit > 17000 && orbit < 18000, `${orbit} mph`);
  assert.equal(orbitShare(3400), 1);
});
