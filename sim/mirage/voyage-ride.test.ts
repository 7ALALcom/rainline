import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, type CarInput, type CarState } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { HORIZON } from './horizon.ts';
import { MOLTEN } from './molten.ts';
import { SEA_LEVEL } from './sky-way.ts';
import { MARK, VOYAGE, voyageSeconds } from './voyage.ts';

const STEP = 1 / 120, track = buildTrack(MIRAGE_COAST);
const steady = (car: CarState): CarInput => ({ ...IDLE_INPUT, throttle: 1, steer: Math.max(-1, Math.min(1, -car.lateral * 0.2)) });

interface Row {
  readonly time: number;
  readonly way: string;
  readonly kind: string;
  readonly along: number;
  readonly distance: number;
  readonly lateral: number;
  readonly y: number;
  readonly speed: number;
  readonly grounded: boolean;
}

async function travel(finish: number | null, hands: (car: CarState, time: number) => CarInput, seconds: number, opens = true): Promise<Row[]> {
  const drive = await createCourseDrive(track, true), car = createCar(track), rows: Row[] = [];
  moveAlongTrack(car, track, drive.ways?.sky.toMain(1830) ?? 0);
  drive.enter(car, 'sky');
  car.vx = Math.sin(car.yaw) * 48;
  car.vz = Math.cos(car.yaw) * 48;
  drive.reset(car);
  drive.plan(finish, opens);
  for (let time = 0; time < seconds; time += STEP) {
    drive.step(car, hands(car, time), track, STEP, 0);
    rows.push({ time, way: drive.way.name, kind: drive.ride.craft?.kind ?? 'car', along: car.progress, distance: car.distance, lateral: car.lateral, y: drive.ride.bodyY, speed: car.speed, grounded: drive.ride.grounded });
  }
  drive.dispose();
  return rows;
}

const changes = (rows: readonly Row[], read: (row: Row) => string): string[] => rows.map(read).filter((name, i, all) => name !== all[i - 1]);

test('the boat dives, drills through the earth, circles it and lands as a car on the slipway', async () => {
  const rows = await travel(null, steady, voyageSeconds() + 7);
  assert.deepEqual(changes(rows, ({ kind }) => kind), ['boat', 'sub', 'drill', 'ship', 'plane', 'car']);
  assert.deepEqual(changes(rows, ({ way }) => way), ['sky', 'voyage', 'sky', 'bridge']);
  const down = rows.findIndex(({ kind }, i) => kind === 'car' && rows[i - 1]?.kind === 'plane'), landed = rows[down], end = rows[down + 120];
  assert.ok(landed && Math.abs(landed.along - VOYAGE.lands) < 1.5, `lands at ${landed?.along}`);
  assert.ok(end && end.grounded && end.speed > 35, `${end?.speed} m/s after the landing`);
});

test('the race runs on evenly during the trip and has gone one lap further at the landing', async () => {
  const rows = await travel(null, steady, voyageSeconds() + 2.6);
  for (const [i, row] of rows.entries()) {
    const last = rows[i - 1];
    if (!last) continue;
    const gone = row.distance - last.distance;
    assert.ok(gone > -0.02 && gone < 0.75, `${gone.toFixed(2)} m in one step at ${row.along.toFixed(0)} (${row.kind})`);
    assert.ok(Math.abs(row.y - last.y) < 0.3, `${(row.y - last.y).toFixed(2)} m up at ${row.along.toFixed(0)} (${row.kind})`);
    assert.ok(Math.abs(row.speed - last.speed) < 1.2, `${last.speed.toFixed(1)} to ${row.speed.toFixed(1)} m/s at ${row.along.toFixed(0)} (${row.kind})`);
  }
  const first = rows.find(({ way }) => way === 'voyage'), last = rows.find(({ kind }, i) => kind === 'car' && rows[i - 1]?.kind === 'plane');
  assert.ok(first && last && Math.abs(last.distance - first.distance - track.length - (VOYAGE.lands - VOYAGE.dives)) < 8, `${(last?.distance ?? 0) - (first?.distance ?? 0)} m`);
});

test('the sea stays shut when the race would end before the landing', async () => {
  const rows = await travel(1000, steady, 8);
  assert.ok(!rows.some(({ way }) => way === 'voyage'));
  const open = await travel(3 * track.length, steady, 8);
  assert.ok(open.some(({ way }) => way === 'voyage'));
  const shut = await travel(null, steady, 8, false);
  assert.ok(!shut.some(({ way }) => way === 'voyage'));
});

test('hard steering never leaves the room beside the path, and letting go of the gas never stops the trip', async () => {
  const wild = await travel(null, (_, time) => ({ ...IDLE_INPUT, throttle: time % 7 < 3 ? 1 : 0, brake: time % 11 > 9 ? 1 : 0, steer: Math.sin(time * 1.7) > 0 ? 1 : -1, handbrake: time % 5 < 0.3 }), voyageSeconds() + 30);
  const away = wild.filter(({ way }) => way === 'voyage');
  assert.ok(away.length > 0);
  assert.ok(Math.max(...away.filter(({ along }) => along - VOYAGE.dives > MARK.reef).map(({ lateral }) => Math.abs(lateral))) < 9.6);
  assert.ok(Math.min(...away.map(({ speed }) => speed)) > 24);
  assert.equal(wild.at(-1)?.kind, 'car');
  const tight = away.filter(({ along }) => along - VOYAGE.dives > MARK.shaft + 60 && along - VOYAGE.dives < 980);
  assert.ok(tight.length > 0);
  assert.ok(Math.max(...tight.map(({ lateral }) => Math.abs(lateral))) < 3.4, `${Math.max(...tight.map(({ lateral }) => Math.abs(lateral)))} m aside in the shaft`);
  assert.ok(away.every(({ y }) => Math.abs(y - SEA_LEVEL) < 14));
});

test('the trip is promised at the fork only while it is open and still fits into the race', async () => {
  const drive = await createCourseDrive(track, true), car = createCar(track), finish = track.length * 3, station = 900;
  moveAlongTrack(car, track, station);
  drive.plan(finish);
  assert.equal(drive.travels(car), false);
  drive.plan(finish, true);
  for (const [lap, open] of [[0, true], [1, true], [2, false]] as const) {
    car.distance = station + lap * track.length;
    assert.equal(drive.travels(car), open, `lap ${lap + 1}`);
  }
  drive.dispose();
});

test('steering chooses a rising or diving molten stream and both paths rejoin before solid rock', async () => {
  const forks = [MOLTEN.lake, MOLTEN.iron];
  const cross = (steer: number) => travel(null, ({ progress }) => {
    const v = progress - VOYAGE.dives;
    const choosing = forks.some(({ split }) => v > split - MOLTEN.approach && v < split + 26);
    return { ...IDLE_INPUT, throttle: 1, steer: choosing ? steer : 0 };
  }, voyageSeconds());
  const paths = await Promise.all([cross(1), cross(-1), cross(0)]);
  for (const { split, join, side } of forks) {
    const at = (index: number, phase: number): Row => {
      const frame = paths[index]?.find(row => row.way === 'voyage' && row.along >= VOYAGE.dives + split + phase * (join - split));
      assert.ok(frame);
      return frame;
    };
    for (const phase of [0.37, 0.68]) {
      const left = at(0, phase), right = at(1, phase), guided = at(2, phase);
      assert.ok(left.lateral > 4 && right.lateral < -4 && side * guided.lateral > 4, [split, phase, left.lateral, right.lateral, guided.lateral].join(', '));
      assert.ok((left.y - right.y) * Math.sign(0.5 - phase) > 2, [split, phase, left.y, right.y].join(', '));
    }
    for (const i of paths.keys()) assert.ok(Math.abs(at(i, 1.14).lateral) < 1, String(at(i, 1.14).lateral));
  }
});

test('both steering choices and hands-free flight return to the same orbit', async () => {
  const { approach, split, wide, fold, release } = HORIZON;
  const fly = (steer: number) => travel(null, ({ progress }) => {
    const v = progress - VOYAGE.dives;
    return { ...IDLE_INPUT, throttle: 1, steer: v > approach && v < split ? steer : 0 };
  }, voyageSeconds());
  const high = await fly(1), low = await fly(-1), guided = await fly(0);
  const sample = (rows: Row[], v: number): Row => {
    const spot = rows.find(({ way, along }) => way === 'voyage' && along >= VOYAGE.dives + v);
    assert.ok(spot);
    return spot;
  };
  for (const v of [wide, fold]) {
    const left = sample(high, v), right = sample(low, v), pilot = sample(guided, v);
    assert.ok(left.lateral > 5 && right.lateral < -5 && pilot.lateral > 5, [left.lateral, right.lateral, pilot.lateral].join(', '));
    assert.ok(left.y > right.y + 5 && pilot.y > right.y + 5, [left.y, right.y, pilot.y].join(', '));
  }
  for (const path of [high, low, guided]) {
    const exit = sample(path, release + 45);
    assert.ok(Math.abs(exit.lateral) < 0.75, String(exit.lateral));
    assert.equal(exit.kind, 'ship');
    assert.ok(exit.time - sample(path, approach).time > 5);
  }
});
