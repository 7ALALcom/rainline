import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, resetToTrack } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, STATION } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { FOLD, foldAngle, foldLamps, foldLift, foldLots, foldRoll, foldSection, foldSteering } from './fold.ts';
import { SKY_LINE } from './sky-way.ts';

const STEP = 1 / 120;

test('one roll holds upside down through the bend and completes before either route branches', () => {
  assert.ok(STATION.plateTo < FOLD.entry[0] && FOLD.exit[1] < SKY_LINE.leaves);
  assert.ok(FOLD.exit[0] - FOLD.entry[1] > 80);
  for (const station of [0, STATION.plateTo, FOLD.entry[0]]) assert.equal(foldRoll(station), 0);
  for (let s: number = FOLD.entry[1]; s <= FOLD.exit[0]; s++) assert.equal(foldRoll(s), Math.PI);
  for (const station of [FOLD.exit[1], SKY_LINE.leaves, 2300]) assert.equal(foldRoll(station), 0);
  for (let s: number = FOLD.entry[0]; s <= FOLD.exit[1]; s++) {
    const change = foldRoll(s + 1) - foldRoll(s);
    assert.ok((s < FOLD.exit[0] ? change >= 0 : change <= 0) && Math.abs(change) < 0.044);
  }
  for (const join of [...FOLD.entry, ...FOLD.exit]) assert.ok(Math.abs(foldRoll(join + 1) - foldRoll(join - 1)) < 0.001);
});

test('the fold moves ahead of the car and the ceiling reaches over both carriageways', () => {
  assert.ok(foldAngle(853, FOLD.from) > foldAngle(853, FOLD.to));
  assert.ok(foldLift(1000) === 0);
  assert.equal(foldLift(1800), -FOLD.below);
  const sites = [...foldLots(), ...foldLamps()];
  assert.ok(sites.every(({ station }) => foldAngle(1000, station) === Math.PI));
  const side = foldSection(FOLD.lots[0].across), roof = foldSection(FOLD.lots[2].across);
  assert.ok(Math.abs(side.tilt - Math.PI / 2) < 1e-8);
  assert.equal(roof.tilt, Math.PI);
  assert.ok(roof.lateral > 0 && side.lateral < FOLD.hinge);
});

test('manual steering follows the picture, carries an existing turn and clears on reset or exit', () => {
  const steering = foldSteering();
  for (const steer of [-1, 0.46, 1]) {
    const turn = { ...IDLE_INPUT, steer, throttle: 1, boost: true };
    assert.equal(steering.read(turn, 0), turn);
    assert.equal(steering.read(turn, Math.PI), turn);
    assert.equal(steering.read(IDLE_INPUT, Math.PI), IDLE_INPUT);
    assert.deepEqual(steering.read(turn, Math.PI), { ...turn, steer: -steer });
    steering.reset();
    assert.equal(steering.read(turn, 0), turn);
    steering.reset();
    assert.equal(steering.read(turn, Math.PI).steer, -steer);
    assert.equal(steering.read(turn, 0), turn);
  }
});

test('countersteering without a neutral frame always reverses the turn across a roll', () => {
  const wheel = foldSteering(), turn = (steer: number, angle: number) => wheel.read({ ...IDLE_INPUT, steer }, angle).steer;
  for (const side of [1, -1]) {
    assert.equal(turn(side, 0), side);
    assert.equal(turn(side, Math.PI), side);
    assert.equal(turn(-side, Math.PI), -side);
    assert.equal(turn(0, Math.PI), 0);
    assert.equal(turn(-side, Math.PI), side);
    assert.equal(turn(side, 1.75 * Math.PI), -side);
    assert.equal(turn(0, 1.75 * Math.PI), 0);
    assert.equal(turn(side, 1.75 * Math.PI), side);
  }
});

test('the car can stop on the ceiling, reset, accelerate and steer either way with wheel contact', async () => {
  const track = buildTrack(MIRAGE_COAST), drive = await createCourseDrive(track, true);
  try {
    for (const direction of [-1, 1]) {
      const car = createCar(track), steering = foldSteering();
      moveAlongTrack(car, track, 1018);
      drive.reset(car);
      for (let i = 0; i < 2 / STEP; i++) drive.step(car, IDLE_INPUT, track, STEP, 0);
      resetToTrack(car, track);
      drive.reset(car);
      const start = car.progress;
      for (let i = 0; i < 1.6 / STEP; i++) {
        const angle = foldRoll(drive.stationOf(car));
        assert.equal(angle, Math.PI);
        const input = steering.read({ ...IDLE_INPUT, throttle: 1, steer: i > 1 / STEP ? direction * 0.7 : 0 }, angle);
        drive.step(car, input, track, STEP, 0);
        if (i > 0.25 / STEP) assert.ok(drive.ride.grounded && !drive.ride.rescued);
      }
      assert.ok(car.progress > start + 5 && car.forwardSpeed > 6);
      assert.ok(car.lateral * direction < -0.1, String(car.lateral));
    }
  } finally {
    drive.dispose();
  }
});
