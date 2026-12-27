import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, resetToTrack } from '../car.ts';
import { buildTrack, frameAlong } from '../track.ts';
import { MIRAGE_COAST, STATION, WIDTH } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { FOLD, foldLift, foldPitch, foldPose, foldRise } from './fold.ts';
import { CROSSING, foldAt, foldContact, foldCross, foldLength, foldPoint, foldStreetFrame, lowerStation } from './fold-ride.ts';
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

test('every lane rests on the original boulevard, then the city swings up past vertical and back overhead', () => {
  const [start, end] = FOLD.sweep, halfway = (start + end) / 2;
  const frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  for (let station: number = FOLD.from; station <= FOLD.to; station++) {
    const at = FOLD.from + foldLength(station);
    frameAlong(track, at, frame);
    for (const progress of [FOLD.rise[1], start]) {
      assert.deepEqual(foldCross(station, progress), { along: at, y: 0, pitch: 0 });
      for (const lane of [-6, 0, 6]) {
        const { point } = foldStreetFrame(track, station, lane, progress);
        assert.deepEqual(point, { x: frame.x + frame.nx * lane, y: 0, z: frame.z + frame.nz * lane });
      }
    }
  }
  const tip = (progress: number) => foldCross(FOLD.exit[0], progress);
  assert.equal(tip(halfway).pitch, Math.PI / 2);
  assert.ok(tip(halfway).y > CROSSING.height);
  for (let progress = start; progress < end; progress++) {
    const change = tip(progress + 1).pitch - tip(progress).pitch;
    assert.ok(change > 0 && change < 0.034);
  }
  assert.equal(tip(end).pitch, Math.PI);
  assert.ok(Math.abs(tip(end).along - FOLD.lower) < 0.001);
});

test('both axles stay on the locked part of the moving street', () => {
  assert.equal(foldLift(1800), -FOLD.below);
  assert.equal(foldPose(FOLD.close[1]), foldPose(FOLD.open[0]));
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
