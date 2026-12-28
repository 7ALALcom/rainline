import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, type CarInput } from '../car.ts';
import { createKeyboardDriver } from '../circuit-driver.ts';
import { wrapAngle } from '../math.ts';
import { buildTrack, type Track } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createCourseDrive, type CourseDrive } from './course-drive.ts';
import { craftRoom, seaRide } from './craft.ts';
import { BREAKER, SEA_LEVEL, SKY } from './sky-way.ts';

const STEP = 1 / 120, track = buildTrack(MIRAGE_COAST);
let sum = 0;
const steadyRandom = (): number => (sum = (sum * 16807 + 11) % 2147483647) / 2147483647;

export async function run(from: number, speed: number, side: number, until: number, drive: (track: Track) => (car: ReturnType<typeof createCar>, dt: number) => CarInput) {
  const course = await createCourseDrive(track, true), car = createCar(track), rows: { time: number; way: string; along: number; station: number; lateral: number; y: number; speed: number; kind: string; distance: number; pitch: number; roll: number; x: number; z: number; yaw: number }[] = [];
  moveAlongTrack(car, track, from);
  course.enter(car, 'bridge');
  car.x += side * Math.cos(car.yaw);
  car.z -= side * Math.sin(car.yaw);
  car.vx = Math.sin(car.yaw) * speed;
  car.vz = Math.cos(car.yaw) * speed;
  course.reset(car);
  const drivers = new Map<Track, ReturnType<typeof drive>>();
  for (let time = 0; time < 60 && course.stationOf(car) < until; time += STEP) {
    const pilot = drivers.get(course.circuit) ?? drive(course.circuit);
    drivers.set(course.circuit, pilot);
    course.step(car, pilot(car, STEP), track, STEP, 0);
    rows.push({ time, way: course.way.name, along: car.progress, station: course.stationOf(car), lateral: car.lateral, y: course.ride.bodyY, speed: car.speed, kind: course.ride.craft?.kind ?? 'car', distance: car.distance, pitch: course.ride.craft?.pitch ?? 0, roll: course.ride.craft?.roll ?? 0, x: car.x, z: car.z, yaw: car.yaw });
  }
  course.dispose();
  return rows;
}

const pilot = (circuit: Track) => createKeyboardDriver(circuit, { reactionSeconds: 0.1, pace: 1, drifts: false, tapSeconds: 0.1, tapPastMetres: 0, random: steadyRandom });

test('a car that keeps left at the fork flies, sails and is back on its wheels on the main road', async () => {
  const rows = await run(1150, 52, 3, 2300, pilot), kinds = rows.map(({ kind }) => kind).filter((kind, i, all) => kind !== all[i - 1]);
  assert.deepEqual(kinds, ['car', 'plane', 'boat', 'car']);
  assert.deepEqual(rows.map(({ way }) => way).filter((way, i, all) => way !== all[i - 1]), ['bridge', 'sky', 'bridge']);
  assert.equal(rows.at(-1)?.way, 'bridge');
  for (const [i, row] of rows.entries()) {
    const last = rows[i - 1];
    if (!last) continue;
    assert.ok(row.distance >= last.distance - 0.01 && row.distance - last.distance < 1.4, `${row.along}: ${row.distance - last.distance}`);
    assert.ok(Math.hypot(row.x - last.x, row.z - last.z) < 1.2 && Math.abs(row.y - last.y) < 0.5, `${row.along}`);
  }
  const height = Math.max(...rows.filter(({ kind }) => kind === 'plane').map(({ y }) => y));
  assert.ok(height > 20 && height < 34, String(height));
});

test('the sky line banks across the air, drops and climbs, then skips off the swell and settles before diving', async () => {
  const course = await createCourseDrive(track, true);
  try {
    for (const boost of [false, true]) {
      const car = createCar(track), speed = boost ? 70 : 53;
      moveAlongTrack(car, track, course.ways?.sky.toMain(SKY.leaps + 1) ?? 0);
      course.enter(car, 'sky');
      Object.assign(car, { vx: Math.sin(car.yaw) * speed, vz: Math.cos(car.yaw) * speed, speed, forwardSpeed: speed });
      course.reset(car);
      let left = 0, right = 0, first = 0, low = Infinity, last = 0, skip = 0, splash = 0, wet = 0;
      for (let time = 0; time < 12 && car.progress < SKY.splashes + 99; time += STEP) {
        const before = course.ride.craft?.splash ?? 0;
        course.step(car, { ...IDLE_INPUT, throttle: 1, boost }, track, STEP, 0);
        const craft = course.ride.craft;
        assert.ok(craft);
        const along = car.progress;
        assert.ok(Math.abs(car.lateral) < craftRoom(along, craft.parts.wings), `room at ${along}`);
        if (along < SKY.dives) {
          left = Math.min(left, car.lateral);
          right = Math.max(right, car.lateral);
          if (along < 1540) first = Math.max(first, craft.y);
          else if (along < 1610) low = Math.min(low, craft.y);
          else last = Math.max(last, craft.y);
        }
        if (along > BREAKER.crest + BREAKER.fall) {
          if (craft.afloat < 0.1) skip = Math.max(skip, craft.y - SEA_LEVEL);
          if (craft.splash > before + 1) splash = craft.splash;
          wet = craft.afloat;
        }
      }
      assert.ok(right - left > 18 && first - low > 5 && last - low > 4, JSON.stringify({ left, right, first, low, last }));
      assert.ok(skip > BREAKER.height && splash > 4 && wet > 0.8, JSON.stringify({ skip, splash, wet }));
    }
  } finally {
    course.dispose();
  }
});

test('a replay opening on the water or slip starts with the hull at running height', async () => {
  const course = await createCourseDrive(track, true), car = createCar(track), speed = 55;
  for (const along of [SKY.splashes + 80, SKY.wheels - 1]) {
    moveAlongTrack(car, track, course.ways?.sky.toMain(along) ?? 0);
    course.enter(car, 'sky');
    car.vx = Math.sin(car.yaw) * speed;
    car.vz = Math.cos(car.yaw) * speed;
    course.reset(car);
    const { craft, bodyY } = course.ride;
    assert.equal(craft?.kind, 'boat');
    assert.equal(bodyY, craft?.y);
    assert.equal(craft?.afloat, 1);
    assert.ok(Math.abs(bodyY - seaRide(speed)) < 0.001);
    if (along >= SKY.slipFrom) assert.ok(bodyY >= (course.circuit.relief?.base(car.progress) ?? 0));
  }
  course.dispose();
});

test('coming down on the water in a slide turns the nose without a jerk', async () => {
  for (const steer of [-0.7, 0.7]) {
    const course = await createCourseDrive(track, true), car = createCar(track);
    moveAlongTrack(car, track, course.ways?.sky.toMain(SKY.splashes - 90) ?? 0);
    course.enter(car, 'sky');
    Object.assign(car, { vx: Math.sin(car.yaw) * 70, vz: Math.cos(car.yaw) * 70, speed: 70, forwardSpeed: 70 });
    course.reset(car);
    let kind = 'plane', sharpest = 0;
    for (let time = 0; time < 3; time += STEP) {
      const before = car.yaw;
      course.step(car, { ...IDLE_INPUT, throttle: 1, steer }, track, STEP, 0);
      if (time > 0.2) sharpest = Math.max(sharpest, Math.abs(wrapAngle(car.yaw - before)) / STEP);
      kind = course.ride.craft?.kind ?? 'car';
    }
    course.dispose();
    assert.equal(kind, 'boat');
    assert.ok(sharpest < 1.4, `${steer}: ${sharpest} rad/s`);
  }
});

test('a car that keeps right at the fork stays on the bridge', async () => {
  const rows = await run(1240, 52, -8, 1500, () => () => ({ ...IDLE_INPUT, throttle: 1 }));
  assert.ok(rows.every(({ way, kind }) => way === 'bridge' && kind === 'car'));
  assert.ok(SKY.nose > SKY.parts);
});

function approach(course: CourseDrive, at: number, lane: number, speed: number, lap = 1) {
  const car = createCar(track);
  moveAlongTrack(car, track, at);
  course.enter(car, 'bridge');
  car.distance += lap * track.length;
  car.x += lane * Math.cos(car.yaw);
  car.z -= lane * Math.sin(car.yaw);
  Object.assign(car, { lateral: lane, vx: Math.sin(car.yaw) * speed, vz: Math.cos(car.yaw) * speed, speed, forwardSpeed: speed });
  course.reset(car);
  return car;
}

test('the first fork leads every lane to the voyage, even with steering held toward the bridge', async () => {
  const course = await createCourseDrive(track, true);
  try {
    for (const [from, lane, speed, steer] of [[1150, -10, 45, -1], [1190, 0, 52, 0], [1210, 10, 36, 1], [1240, -10, 78, -1]] as const) {
      const car = approach(course, from, lane, speed), kinds = new Set<string>();
      for (let time = 0; time < 40; time += STEP) {
        const { x, z } = car;
        course.plan(3 * track.length, car.progress >= SKY.splashes, true);
        if (car.progress < SKY.nose) assert.ok(course.guiding(car));
        const kind = course.ride.craft?.kind ?? 'car';
        kinds.add(kind);
        if (kind === 'sub') break;
        if (kind === 'plane') assert.equal(course.guiding(car), false);
        course.step(car, { ...IDLE_INPUT, throttle: 1, steer: kind === 'car' ? steer : 0, boost: speed > 70 }, track, STEP, 0);
        assert.ok(Math.hypot(car.x - x, car.z - z) < 1.2, `step at ${car.progress}, lane ${lane}`);
      }
      assert.deepEqual([...kinds], ['car', 'plane', 'boat', 'sub']);
    }
  } finally {
    course.dispose();
  }
});

test('the guide leaves pedals under player control and restores the fork on later laps and opt-out', async () => {
  const course = await createCourseDrive(track, true);
  try {
    course.plan(3 * track.length, true, true);
    assert.equal(course.guiding(createCar(track)), true);
    const slowing = approach(course, 1208, 0, 32);
    for (let i = 0; i < 60; i++) course.step(slowing, { ...IDLE_INPUT, brake: 1 }, track, STEP, 0);
    assert.ok(slowing.speed < 30);
    for (const [lap, guided] of [[2, true], [1, false]] as const) {
      const car = approach(course, 1240, -8, 52, lap);
      course.plan(3 * track.length, true, guided);
      assert.equal(course.guiding(car), false);
      for (let time = 0; time < 4 && car.progress < SKY.climbs; time += STEP) course.step(car, { ...IDLE_INPUT, throttle: 1 }, track, STEP, 0);
      assert.ok(car.progress >= SKY.nose);
      assert.equal(course.way.name, 'bridge');
    }
  } finally {
    course.dispose();
  }
});
