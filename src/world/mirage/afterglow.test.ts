import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT } from '../../../sim/car.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { createWays, SKY } from '../../../sim/mirage/sky-way.ts';
import { MARK, VOYAGE } from '../../../sim/mirage/voyage.ts';
import { createVoyageWay } from '../../../sim/mirage/voyage-way.ts';
import { worldAt } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { routeOf } from '../../road-route.ts';
import { AFTERGLOW, afterglowAt } from './afterglow.ts';

const road = buildTrack(MIRAGE_COAST);

test('the second sky only opens after the crossing, then blends back to the same dusk environment', () => {
  const { sky } = createWays(road), trip = createVoyageWay(road, sky);
  assert.equal(afterglowAt(), 0);
  assert.equal(afterglowAt({ way: 'bridge', along: VOYAGE.lands }), 0);
  assert.equal(afterglowAt({ way: 'sky', along: VOYAGE.lands }), 0);
  assert.equal(afterglowAt({ way: 'voyage', along: VOYAGE.dives + MARK.wings - AFTERGLOW.runout.reverse }), 0);
  assert.ok(afterglowAt({ way: 'voyage', along: VOYAGE.dives + MARK.wings - 1 }) < 1);
  for (let v = MARK.wings; v <= VOYAGE.metres; v++) {
    const along = VOYAGE.dives + v, moment = worldAt(trip.toMain(along));
    assert.equal(afterglowAt({ way: 'voyage', along }), 1);
    assert.ok(moment.dusk === 1 && moment.night === 0);
  }
  let before = 1;
  for (let along = VOYAGE.lands; along <= SKY.merges; along++) {
    const glow = afterglowAt({ way: 'sky', along, touchdown: VOYAGE.lands }), moment = worldAt(sky.toMain(along));
    assert.ok(glow <= before && glow >= before - 0.02);
    assert.ok(moment.dusk === 1 && moment.night === 0);
    before = glow;
  }
  assert.equal(before, 0);
});

test('the glide crosses onto the same slipway without losing its light and a reset clears it', async () => {
  const drive = await createCourseDrive(road, true), car = createCar(road);
  try {
    drive.enter(car, 'voyage', VOYAGE.metres - 12);
    drive.reset(car);
    for (let i = 0; i < 90; i++) {
      drive.step(car, { ...IDLE_INPUT, throttle: 1 }, road, 1 / 120, 0);
      assert.equal(afterglowAt(routeOf(drive, car, car.x, car.z)), 1);
    }
    assert.equal(drive.way.name, 'sky');
    assert.ok(drive.touchdown !== undefined && Math.abs(drive.touchdown - VOYAGE.lands) < 1.5);
    drive.reset(car);
    assert.equal(afterglowAt(routeOf(drive, car, car.x, car.z)), 0);
  } finally {
    drive.dispose();
  }
});
