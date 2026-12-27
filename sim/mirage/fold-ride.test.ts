import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { createCar, moveAlongTrack } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, WIDTH } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { FOLD } from './fold.ts';
import { CROSSING, foldContact, foldPatch, foldPoint } from './fold-ride.ts';

const track = buildTrack(MIRAGE_COAST), up = (FOLD.entry[0] + FOLD.entry[1]) / 2;
const step = 1 / 120, distance = (a: ReturnType<typeof foldPoint>, b: typeof a) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('the road banks onto the wall and ceiling with continuous height and a forward tangent in every lane', () => {
  for (const lane of [-WIDTH.wall, -5, 0, 5, WIDTH.wall]) {
    let last = foldContact(track, FOLD.entry[0], lane);
    assert.equal(last.point.y, 0);
    let length = 0;
    for (let s = FOLD.entry[0] + 1; s <= FOLD.exit[1]; s++) {
      const next = foldContact(track, s, lane), { normal, right, forward } = next;
      assert.ok(distance(last.normal, normal) < 0.09);
      assert.ok(distance(last.forward, forward) < 0.09);
      assert.ok(Math.abs(right.x * forward.x + right.y * forward.y + right.z * forward.z) < 1e-8);
      assert.ok(s <= FOLD.exit[0] ? next.point.y >= last.point.y : next.point.y <= last.point.y);
      if (s === up) assert.ok(Math.abs(normal.y) < 1e-6);
      if (s >= FOLD.entry[1] && s <= FOLD.exit[0]) {
        assert.ok(normal.y < -0.999);
        assert.ok(Math.abs(next.point.y - CROSSING.height) < 1e-6);
      }
      length += distance(next.point, last.point);
      last = next;
    }
    assert.equal(last.point.y, 0);
    if (!lane) assert.ok(Math.abs(length - 347.82) < 0.1);
  }
});

test('the keyboard driver climbs the twist at road speed and the four suspension rays follow the changing curvature', async () => {
  const drive = await createCourseDrive(track, true), car = createCar(track);
  try {
    moveAlongTrack(car, track, FOLD.entry[0] - 8);
    car.vx = Math.sin(car.yaw) * 24;
    car.vz = Math.cos(car.yaw) * 24;
    drive.reset(car);
    const input = createKeyboardDriver(track, { reactionSeconds: 0.1, pace: 0.76, drifts: false, tapSeconds: 0, tapPastMetres: 0, random: () => 0.5 });
    let covered = 0, driven = 0, grounded = 0, change = 0;
    let point = foldPoint(track, car.progress, car.lateral);
    for (let tick = 0; tick < 6 / step && car.progress < up; tick++) {
      drive.step(car, input(car, step), track, step, 0);
      const patch = foldPatch(track, car.progress, car.lateral);
      if (patch) {
        const { tx, tz } = patch;
        const left = patch.wheel(tx - tz, tz + tx), right = patch.wheel(tx + tz, tz - tx);
        change = Math.max(change, Math.abs(left - right));
        if (drive.ride.grounded) grounded += step;
      }
      const next = foldPoint(track, car.progress, car.lateral);
      covered += distance(point, next);
      driven += car.speed * step;
      point = next;
      assert.ok(!drive.ride.rescued && !car.wallContact, String(car.progress));
    }
    assert.ok(grounded > 1 && change > 0.02 && point.y > 19, JSON.stringify({ grounded, change, point }));
    assert.ok(Math.abs(covered - driven) < 1, JSON.stringify({ covered, driven }));
  } finally {
    drive.dispose();
  }
});
