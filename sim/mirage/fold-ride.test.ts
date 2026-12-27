import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../car.ts';
import { buildTrack } from '../track.ts';
import { MIRAGE_COAST, WIDTH } from './course.ts';
import { createCourseDrive } from './course-drive.ts';
import { FOLD } from './fold.ts';
import { CROSSING, foldContact, foldPatch, foldPoint, travelOnRoad } from './fold-ride.ts';

const track = buildTrack(MIRAGE_COAST), up = (FOLD.entry[0] + FOLD.entry[1]) / 2;
const step = 1 / 120, distance = (a: ReturnType<typeof foldPoint>, b: typeof a) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('the road pitches toward the sky and doubles back without rolling either shoulder', () => {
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
      assert.ok(Math.abs(right.y) < 0.004);
      if (s === up) assert.ok(forward.y > 0.999);
      if (s === (FOLD.exit[0] + FOLD.exit[1]) / 2) assert.ok(forward.y < -0.999);
      if (s >= FOLD.entry[1] && s <= FOLD.exit[0]) {
        assert.ok(normal.y < -0.999);
        assert.ok(Math.abs(next.point.y - CROSSING.height) < 1e-6);
      }
      length += distance(next.point, last.point);
      last = next;
    }
    assert.equal(last.point.y, 0);
    if (!lane) assert.ok(Math.abs(length - CROSSING.length) < 0.1);
  }
});

test('distance to the fork includes the full overhead street on either side of the lap line', () => {
  const extra = CROSSING.length + FOLD.from - FOLD.lower;
  for (const lap of [-1, 0, 1]) {
    const start = track.length * lap, at = (s: number) => travelOnRoad(start + s, track.length);
    assert.ok(Math.abs(at(FOLD.to) - at(FOLD.from) - CROSSING.length) < 1e-6);
    assert.ok(Math.abs(at(track.length) - at(0) - track.length - extra) < 1e-6);
    for (let s = 0; s <= track.length; s++) assert.ok(at(s + 1) > at(s));
  }
});

test('one metre of motion in a contact patch covers one visible metre after the descent', () => {
  for (const lateral of [-6, 0, 6]) for (const at of [1035, 1075, 1100, 1119, 1160, 1202]) {
    const a = foldContact(track, at - 0.01, lateral), b = foldContact(track, at + 0.01, lateral);
    const circuit = Math.hypot(b.base.x - a.base.x, b.base.z - a.base.z);
    const street = distance(a.point, b.point), patch = foldPatch(track, at, lateral);
    assert.ok(patch);
    const metres = street * patch.scale / circuit;
    assert.ok(Math.abs(metres - 1) < 0.002, JSON.stringify({ at, lateral, metres }));
  }
});

test('the road ahead of the car is found along the bend, out to the end of the headlights', () => {
  const lane = 1.2, reach = [2, 8, 14, 20, 26] as const;
  const gap = (station: number, metres: number, aside = 0): number => {
    const patch = foldPatch(track, station, lane), { point, normal, forward, right: left, base } = foldContact(track, station, lane);
    assert.ok(patch);
    const rise = patch.ahead(patch.tx * metres + base.nx * aside, patch.tz * metres + base.nz * aside);
    const [x, y, z] = (['x', 'y', 'z'] as const).map((k) => point[k] + forward[k] * metres + left[k] * aside + normal[k] * rise), spot = { x: x ?? 0, y: y ?? 0, z: z ?? 0 };
    let nearest = Infinity;
    for (let s = station; s < station + 32; s += 0.05) {
      const { point: foot, right } = foldContact(track, s, 0), side = (spot.x - foot.x) * right.x + (spot.y - foot.y) * right.y + (spot.z - foot.z) * right.z;
      nearest = Math.min(nearest, distance(spot, foldPoint(track, s, side)));
    }
    return nearest;
  };
  for (const station of [800, 830, up, 880, 890, 930, 975, 1015, 1040]) for (const metres of reach) for (const aside of [0, -3.8, 3.8]) {
    const off = gap(station, metres, aside);
    assert.ok(off < 0.07, `${metres} m ahead and ${aside} m beside ${station}: ${off}`);
  }
  const patch = foldPatch(track, up, 0);
  assert.ok(patch);
  for (const metres of reach) {
    const circle = FOLD.radius - Math.sqrt(FOLD.radius ** 2 - metres ** 2), rise = patch.ahead(patch.tx * metres, patch.tz * metres);
    assert.ok(Math.abs(rise - circle) < 0.03, `${metres}: ${rise} on a circle of ${circle}`);
  }
});

test('holding the throttle takes the car up and around at road speed with the suspension following each arc', async () => {
  const drive = await createCourseDrive(track, true), car = createCar(track);
  try {
    moveAlongTrack(car, track, FOLD.guide - 30);
    car.vx = Math.sin(car.yaw) * 24;
    car.vz = Math.cos(car.yaw) * 24;
    drive.reset(car);
    const input = { ...IDLE_INPUT, throttle: 1 };
    let covered = 0, driven = 0, grounded = 0, change = 0, peak = 0;
    let point = foldPoint(track, car.progress, car.lateral);
    for (let tick = 0; tick < 17 / step && car.progress < FOLD.to + 5; tick++) {
      drive.step(car, input, track, step, 0);
      const patch = foldPatch(track, car.progress, car.lateral);
      if (patch) {
        const { tx, tz } = patch;
        const left = patch.wheel(tx - tz, tz + tx), right = patch.wheel(tx + tz, tz - tx);
        assert.ok(Math.abs(left - right) < 0.012, JSON.stringify({ left, right, s: car.progress }));
        change = Math.max(change, Math.abs(left), Math.abs(right));
        if (drive.ride.grounded) grounded += step;
      }
      const next = foldPoint(track, car.progress, car.lateral);
      peak = Math.max(peak, next.y);
      covered += distance(point, next);
      driven += car.speed * step;
      point = next;
      assert.ok(!drive.ride.rescued && !car.wallContact, String(car.progress));
    }
    assert.ok(car.progress >= FOLD.to && Math.abs(car.lateral) < WIDTH.road / 2, JSON.stringify({ s: car.progress, l: car.lateral }));
    assert.ok(grounded > 6 && change > 0.01 && peak === CROSSING.height && point.y === 0, JSON.stringify({ grounded, change, point }));
    assert.ok(Math.abs(covered - driven) < 1, JSON.stringify({ covered, driven }));
  } finally {
    drive.dispose();
  }
});
