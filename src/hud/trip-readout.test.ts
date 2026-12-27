import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import { fake, withFakeDom } from '../../test/fake-dom.ts';
import { levelText } from '../units.ts';
import { createTripReadout, outOfTheRace } from './trip-readout.ts';

test('the readout names the depth on the way down and the altitude on the way up', () => {
  withFakeDom(() => {
    const trip = createTripReadout(), element = fake(trip.element), value = (): string => element.byClass('readout-value')[0]?.textContent ?? '', on = (): boolean => element.classList.contains('on');
    trip.write(null, 'mph');
    assert.equal(on(), false);
    trip.write(VOYAGE.centre, 'mph');
    assert.equal(on(), true);
    assert.equal(value(), '3,959 mi');
    trip.write(VOYAGE.centre, 'kmh');
    assert.equal(value(), '6,371 km');
    trip.write(3400, 'mph');
    assert.equal(value(), '254 mi');
    trip.write(MARK.sinks, 'mph');
    assert.equal(on(), false);
  });
});

test('short distances are told in feet or metres, long ones in miles or kilometres', () => {
  assert.equal(levelText('mph', 30), '100 ft');
  assert.equal(levelText('kmh', 30), '30 m');
  assert.equal(levelText('mph', 3200), '2.0 mi');
  assert.equal(levelText('kmh', 24000), '24 km');
});

test('the place and the gaps to the rivals rest from the dive until the car is home', () => {
  assert.deepEqual([null, 0, MARK.sinks, MARK.sinks + 1, VOYAGE.centre, VOYAGE.metres].map(outOfTheRace), [false, false, false, true, true, true]);
});
