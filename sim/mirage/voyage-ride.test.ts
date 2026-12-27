import assert from 'node:assert/strict';
import test from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack, type CarInput, type CarState } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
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
