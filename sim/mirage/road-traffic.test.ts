import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mod } from '../math.ts';
import { buildTrack } from '../track.ts';
import { createVehicle, type Vehicle } from '../traffic.ts';
import { COURSE_METRES, MIRAGE_COAST } from './course.ts';
import { FOLD } from './fold.ts';
import { foldPoint } from './fold-ride.ts';
import { laneCentreAt } from './lanes.ts';
import { createRoadTraffic, isClosed, onCoast, pullOverRoom, ROAD_TRAFFIC, skipClosed } from './road-traffic.ts';
import { SKY } from './sky-way.ts';
import { SWELL } from './swell.ts';

const track = buildTrack(MIRAGE_COAST), STEP = 1 / 60, { closed, pullOver, coast } = ROAD_TRAFFIC, closedTo = closed.bend[1];

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

test('the closed stretches cover the broken deck, the landing and the banked bend, and leave the coast between them open', () => {
  for (const station of [1300, 1408, 1462, 1530, 1560, 1770, SKY.merges, SWELL.from, SWELL.to]) assert.ok(isClosed(station + COURSE_METRES * 2), `${station}`);
  for (const station of [0, 700, 1180, 1900, 2200, 2594]) assert.ok(!isClosed(station), `${station}`);
  for (const station of [1900, 2200]) assert.ok(onCoast(station) && !onCoast(station - 700));
  assert.equal(skipClosed(600, 9), 600);
  assert.equal(skipClosed(1500, 9), closed.bridge[1] + coast.clear + 9);
  assert.equal(skipClosed(1500, 9, -1), closed.bridge[1] + pullOver.coast + 9);
  for (const direction of [1, -1]) assert.ok(Math.abs(skipClosed(2300, 9, direction) - closedTo - pullOver.street - 9) < 1e-6);
});

test('two laps always hold something to pass, keep the bridge empty and never pop a car in close by', () => {
  for (const seed of [3, 11]) {
    const road = createRoadTraffic(track, seeded(seed)), traffic = road.fill(-14), before = new Map<Vehicle, number>();
    let distance = -14, longest = 0, oncoming = 0;
    while (distance < track.length * 2) {
      for (const vehicle of traffic.vehicles) before.set(vehicle, vehicle.distance);
      distance += 52 * STEP;
      road.step(traffic, distance, -1, STEP);
      const shown = traffic.vehicles.filter((vehicle) => !vehicle.hidden), ahead = shown.filter((vehicle) => vehicle.distance > distance);
      for (const vehicle of shown) {
        const moved = Math.abs(vehicle.distance - (before.get(vehicle) ?? 0));
        if (moved > 5) assert.ok(Math.abs(vehicle.distance - distance) > ROAD_TRAFFIC.chaserSpawn - 5, `appeared ${vehicle.distance - distance} away`);
        assert.ok(!isClosed(vehicle.distance), `${vehicle.distance}`);
        if (pullOverRoom(vehicle.distance, vehicle.direction) === null) assert.ok(Math.abs(Math.abs(vehicle.lateral) - laneCentreAt(mod(vehicle.distance, COURSE_METRES))) < (onCoast(vehicle.distance) ? 0.3 : 0.01), `${vehicle.lateral} at ${vehicle.distance}`);
      }
      const at = mod(distance, COURSE_METRES);
      if (at < 900 || at > closedTo) {
        const nearest = Math.min(...ahead.filter((vehicle) => vehicle.direction > 0).map((vehicle) => vehicle.distance - distance));
        longest = Math.max(longest, nearest);
        oncoming = Math.max(oncoming, ahead.filter((vehicle) => vehicle.direction < 0).length);
      }
    }
    assert.ok(longest < 420, `nothing to pass for ${longest} m`);
    assert.ok(oncoming >= 5);
  }
});

test('no oncoming car queues on the grid while the player is on the closed stretch', () => {
  const road = createRoadTraffic(track, seeded(7)), traffic = road.fill(1100);
  for (let distance = 1100; distance < closedTo; distance += 60 * STEP) {
    road.step(traffic, distance, -1, STEP);
    for (const vehicle of traffic.vehicles) if (!vehicle.hidden && vehicle.direction < 0) assert.ok(vehicle.distance < closedTo - 1, `${vehicle.distance} from ${distance}`);
  }
});

test('the coast road has cars to pass and cars coming, at any racing speed, and none stands in a lane', () => {
  for (const speed of [38, 52, 66]) for (const seed of [2, 5, 9, 14]) {
    const road = createRoadTraffic(track, seeded(seed)), traffic = road.fill(1100), onward = new Set<Vehicle>(), oncoming = new Set<Vehicle>();
    for (let distance = 1100; distance < closed.bend[0]; distance += speed * STEP) {
      road.step(traffic, distance, 0, STEP);
      for (const vehicle of traffic.vehicles) {
        if (vehicle.hidden || !onCoast(vehicle.distance)) continue;
        if (Math.abs(vehicle.distance - distance) < 6) (vehicle.direction > 0 ? onward : oncoming).add(vehicle);
        if (vehicle.pace < 1 && vehicle.distance > distance) assert.ok(Math.abs(vehicle.lateral) > ROAD_TRAFFIC.shoulder - 1, `${vehicle.lateral} at ${vehicle.distance}, ${speed} m/s, seed ${seed}`);
      }
    }
    assert.ok(onward.size >= 1 && oncoming.size >= 1, `${onward.size} to pass, ${oncoming.size} coming at ${speed} m/s, seed ${seed}`);
  }
});

test('the lane up from the sea joins a road that is free on its side', () => {
  const road = createRoadTraffic(track, seeded(4)), traffic = road.fill(1100);
  for (let distance = 1100; distance < closed.bend[0]; distance += 45 * STEP) {
    road.step(traffic, distance, 30, STEP);
    for (const vehicle of traffic.vehicles) if (!vehicle.hidden && onCoast(vehicle.distance) && vehicle.distance > SKY.closes - 30) assert.ok(vehicle.lateral > 0, `${vehicle.lateral} at ${vehicle.distance}`);
  }
});

test('a wrecked car is not taken away while it is still on the open coast road', () => {
  const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(1700), wreck = createVehicle('car', 1900, 0, 0);
  wreck.flying = true;
  traffic.vehicles.splice(0, traffic.vehicles.length, wreck);
  road.step(traffic, 1850, 0, STEP);
  assert.ok(!wreck.hidden && Math.abs(wreck.distance - 1900) < 3, `${wreck.distance}`);
});

test('traffic covers the same physical metres per second on the climb, ceiling and lower road', () => {
  for (const start of [FOLD.from + 16, FOLD.closed, FOLD.to + 55]) {
    const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(start - 40);
    const car = createVehicle('car', start, -ROAD_TRAFFIC.lane, 22);
    traffic.vehicles.splice(0, traffic.vehicles.length, car);
    const origin = foldPoint(track, start, car.lateral);
    road.step(traffic, start - 40, 0, STEP);
    const next = foldPoint(track, car.distance, car.lateral);
    const covered = Math.hypot(next.x - origin.x, next.y - origin.y, next.z - origin.z);
    assert.ok(Math.abs(covered - car.pace * STEP) < 0.005, String(start));
  }
});

test('cars behind a stopped player stop short instead of driving through', () => {
  const road = createRoadTraffic(track, seeded(5)), traffic = road.fill(300);
  let closest = Number.POSITIVE_INFINITY, followers = 0;
  for (let i = 0; i < 60 * 60; i++) {
    road.step(traffic, 300, -ROAD_TRAFFIC.lane, STEP);
    for (const vehicle of traffic.vehicles) {
      const gap = 300 - vehicle.distance - vehicle.body.half.z;
      if (vehicle.direction < 0 || gap < 0 || gap > 60) continue;
      followers++;
      closest = Math.min(closest, gap);
    }
  }
  assert.ok(followers > 0);
  assert.ok(closest > 3, `${closest}`);
});

test('traffic stops for a car that stands across its lane, and drives on when it is gone', () => {
  const road = createRoadTraffic(track, () => 0.4), traffic = road.fill(-2000), follower = createVehicle('car', 200, -ROAD_TRAFFIC.lane, 24), oncoming = createVehicle('car', 420, ROAD_TRAFFIC.lane, 24, -1);
  traffic.vehicles.splice(0, traffic.vehicles.length, follower, oncoming);
  traffic.hazards = [{ distance: 300, lateral: -3.5, halfWidth: 2.3, halfLength: 1.2 }];
  for (let i = 0; i < 14 / STEP; i++) road.step(traffic, 100, 2, STEP);
  assert.ok(follower.distance > 285 && follower.distance < 296 && follower.pace < 0.2, `${follower.distance} ${follower.pace}`);
  assert.ok(oncoming.distance < 200, `${oncoming.distance}`);
  traffic.hazards = [];
  for (let i = 0; i < 4 / STEP; i++) road.step(traffic, 100, 2, STEP);
  assert.ok(follower.distance > 320 && follower.pace > 12, `${follower.distance} ${follower.pace}`);
});

test('a closed street takes no new cars and lets the last ones go far behind', () => {
  const road = createRoadTraffic(track, seeded(5)), traffic = road.fill(0);
  let distance = 0;
  road.close();
  const shown = (): Vehicle[] => traffic.vehicles.filter((vehicle) => !vehicle.hidden), most = shown().length;
  while (distance < track.length * 1.2) {
    const before = new Map(shown().map((vehicle) => [vehicle, vehicle.distance]));
    distance += 39 * STEP;
    road.step(traffic, distance, -1, STEP);
    for (const [vehicle, at] of before) if (vehicle.hidden) assert.ok(distance - at > ROAD_TRAFFIC.dropFar - 2, `gone ${distance - at} behind`);
    for (const vehicle of shown()) assert.ok(before.has(vehicle), 'a new car on the closed street');
  }
  assert.ok(most > 8 && shown().length < 3, `${most} at first, ${shown().length} left`);
  assert.ok(road.fill(distance).vehicles.some((vehicle) => !vehicle.hidden));
});
