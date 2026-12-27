import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, resetToTrack } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, STATION, WIDTH } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { FOLD, foldLift, foldPitch, foldPose, foldRise } from './fold.ts';
import { CROSSING, foldAt, foldContact, foldCross, foldLength, foldPoint, lowerStation } from './fold-ride.ts';
import { SKY_LINE } from './sky-way.ts';

const STEP = 1 / 120, track = buildTrack(MIRAGE_COAST);

test('the full road turns end over end once and rejoins the ground before either branch', () => {
  assert.ok(STATION.plateTo < FOLD.from && FOLD.recover < SKY_LINE.leaves);
  assert.equal(foldPitch(FOLD.from), 0);
  assert.equal(foldPitch(FOLD.to), 2 * Math.PI);
  for (let s: number = FOLD.from; s <= FOLD.to; s++) {
    const change = foldPitch(s + 1) - foldPitch(s);
    assert.ok(change >= 0 && change < 0.05);
    assert.ok(Math.abs(foldAt(foldLength(s)) - s) < 1e-8);
    const left = foldPoint(track, s, -WIDTH.wall), right = foldPoint(track, s, WIDTH.wall);
    assert.ok(Math.abs(left.y - right.y) < 1e-6);
    assert.ok(Math.abs(left.y - foldRise(s) * CROSSING.height) < 1e-6);
  }
  for (let station: number = FOLD.to; station <= FOLD.recover; station++) assert.ok(lowerStation(station + 1) > lowerStation(station));
  assert.equal(lowerStation(FOLD.to), FOLD.lower);
  assert.equal(lowerStation(FOLD.recover), FOLD.recover);
});

test('the rising street moves from beyond the climb to overhead, and stays fixed under the tyres', () => {
  assert.equal(foldLift(1800), -FOLD.below);
  assert.equal(foldPose(FOLD.close[1]), foldPose(FOLD.open[0]));
  const peak = foldCross(FOLD.exit[0], FOLD.sweep[0]), roof = foldCross(FOLD.exit[0], FOLD.sweep[1]);
  assert.ok(peak.along > FOLD.from && peak.y > CROSSING.height && roof.along <= FOLD.lower + 0.001);
  for (let station: number = FOLD.from; station <= FOLD.to; station++) {
    assert.ok(foldLift(station) === 0);
    for (const axle of [-2, 2]) {
      const at = foldAt(Math.max(0, Math.min(CROSSING.length, foldLength(station) + axle)));
      assert.deepEqual(foldCross(at, station), foldCross(at));
    }
  }
});

test('the ceiling retraces the actual incoming lanes in reverse, 72 metres above them', () => {
  for (let station: number = FOLD.entry[1]; station <= FOLD.exit[0]; station++) {
    assert.equal(foldPitch(station), Math.PI);
    const street = FOLD.from - (station - FOLD.entry[1]) * CROSSING.roof / (FOLD.exit[0] - FOLD.entry[1]);
    for (const side of [-6, 0, 6]) {
      const a = foldContact(track, street, side), b = foldContact(track, station, side);
      assert.ok(Math.hypot(a.point.x - b.point.x, a.point.z - b.point.z) < 0.001);
      assert.equal(b.point.y - a.point.y, 72);
      assert.ok(a.forward.x * b.forward.x + a.forward.z * b.forward.z < -0.999);
    }
  }
});

test('the car can stop on the ceiling, reset, accelerate and steer either way with wheel contact', async () => {
  const drive = await createCourseDrive(track, true);
  try {
    for (const direction of [-1, 1]) {
      const car = createCar(track);
      moveAlongTrack(car, track, FOLD.closed);
      drive.reset(car);
      for (let i = 0; i < 2 / STEP; i++) drive.step(car, IDLE_INPUT, track, STEP, 0);
      resetToTrack(car, track);
      drive.reset(car);
      const start = car.progress;
      for (let i = 0; i < 1.6 / STEP; i++) {
        assert.equal(foldPitch(drive.stationOf(car)), Math.PI);
        drive.step(car, { ...IDLE_INPUT, throttle: 1, steer: i > 1 / STEP ? direction * 0.7 : 0 }, track, STEP, 0);
        if (i > 0.25 / STEP) assert.ok(drive.ride.grounded && !drive.ride.rescued);
      }
      assert.ok(car.progress > start + 4 && car.forwardSpeed > 6);
      assert.ok(car.lateral * direction > 0.1, String(car.lateral));
    }
  } finally {
    drive.dispose();
  }
});
