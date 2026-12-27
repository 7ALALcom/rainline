import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTrack } from '../track.ts';
import { COURSE_METRES, MIRAGE_COAST, STATION } from './course.ts';
import { edgeLineAt, LANE_PLAN, laneCentreAt, laneLineAt, narrowBeside, twoLanes } from './lanes.ts';
import { planRaceLine } from './race-line.ts';
import { ROAD_TRAFFIC } from './road-traffic.ts';
import { SKY } from './sky-way.ts';
import { SWELL } from './swell.ts';

const line = planRaceLine(buildTrack(MIRAGE_COAST)), SIDES = [1, -1] as const, CAR_HALF = 1.05, SLOPE = 0.045;

test('Three lanes become two behind the bridge and three again before the last bend', () => {
  for (const station of [0, STATION.tunnelFrom, STATION.shoreFrom, SWELL.from, COURSE_METRES]) {
    assert.equal(laneLineAt(station), LANE_PLAN.wide.lane);
    for (const side of SIDES) assert.equal(edgeLineAt(station, side), LANE_PLAN.wide.edge);
  }
  assert.ok(twoLanes(1900) && twoLanes(2210) && !twoLanes(1880) && !twoLanes(2250));
  assert.ok(Math.abs(laneLineAt(2000) - LANE_PLAN.narrow.lane) < 1e-9);
});

test('No painted line runs aside faster than a real taper', () => {
  for (let station = 0; station < COURSE_METRES; station++) {
    assert.ok(Math.abs(laneLineAt(station + 1) - laneLineAt(station)) < SLOPE, `${station}`);
    for (const side of SIDES) assert.ok(Math.abs(edgeLineAt(station + 1, side) - edgeLineAt(station, side)) < SLOPE, `${station}`);
  }
});

test('A car on the racing line stays between the edge lines', () => {
  for (let station: number = LANE_PLAN.narrows[0]; station < LANE_PLAN.widens.land[1]; station++) for (const side of SIDES) assert.ok(side * line.offsetAt(station) + CAR_HALF < edgeLineAt(station, side), `${station}`);
});

test('The sea side is wide again before the way up from the sea joins', () => {
  assert.equal(narrowBeside(SKY.closes - 12, -1), 0);
  assert.equal(narrowBeside(SKY.closes, 1), 1);
});

test('Everyday cars keep to the middle of their lane on the wide road and on the narrow one', () => {
  assert.ok(Math.abs(laneCentreAt(600) - ROAD_TRAFFIC.lane) < 1e-9);
  assert.ok(Math.abs(laneCentreAt(2000) - (LANE_PLAN.narrow.edge + LANE_PLAN.narrow.lane) / 2) < 1e-9);
});
