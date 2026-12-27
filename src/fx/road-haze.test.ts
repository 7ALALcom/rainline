import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { LOOSE_GROUND } from '../../sim/mirage/loose-ground.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { drivenTrack } from '../../sim/mirage/swell.ts';
import { buildTrack, sampleAt, type Track } from '../../sim/track.ts';
import { waysOf } from '../world/mirage/way-deck.ts';
import { ROAD_WEAR } from '../world/mirage/road-wear.ts';
import { createRoadHaze, hazeShare, ROAD_HAZE, vergeShare, type HazeFrame } from './road-haze.ts';
import { TYRE_SMOKE, type TyrePuff } from './tyre-smoke.ts';

const track = buildTrack(MIRAGE_COAST), STATION = 150, DAY: HazeFrame = { dt: 1 / 60, daylight: 1, wet: 0, grounded: true };

function dustOf(lateral: number, speed: number, frame: HazeFrame = DAY, seconds = 4, road: Track = track, station = STATION): TyrePuff[] {
  const trackIndex = Math.round(station / road.spacing), at = sampleAt(road, trackIndex), puffs: TyrePuff[] = [], haze = createRoadHaze();
  const car = { x: at.x + at.nx * lateral, z: at.z + at.nz * lateral, yaw: Math.atan2(at.tx, at.tz), vx: at.tx * speed, vz: at.tz * speed, speed, lateral, trackIndex, onRoad: true };
  for (let time = 0; time < seconds; time += frame.dt) haze.emit(car, road, frame, { puff: (puff) => { puffs.push(puff); } });
  return puffs;
}

const EDGE = 8.6;

test('road dust is there only at speed, by day, on a dry road and with the wheels on the ground', () => {
  assert.equal(hazeShare(ROAD_HAZE.speed[0], 1, 0), 0);
  assert.equal(hazeShare(ROAD_HAZE.speed[1], 1, 0), 1);
  for (const still of [{ ...DAY, daylight: 0 }, { ...DAY, wet: 0.5 }, { ...DAY, grounded: false }]) assert.equal(dustOf(EDGE, 60, still).length, 0);
  assert.equal(dustOf(EDGE, 20).length, 0);
});

test('clean asphalt throws no dust at all, and the wheels on the dry verge a few thin puffs, never a fog', () => {
  const seconds = 4, puffs = dustOf(EDGE, 60, DAY, seconds), alive = puffs.length / seconds * TYRE_SMOKE.dust.life[1];
  assert.equal(dustOf(0, 60).length, 0);
  assert.ok(puffs.length > ROAD_HAZE.rate * seconds && alive < 40, `${puffs.length} ${alive}`);
  assert.ok(puffs.every(({ haze, thick, car }) => haze && car === 0 && thick * TYRE_SMOKE.dust.alpha[1] < 0.3));
  const at = sampleAt(track, Math.round(STATION / track.spacing));
  assert.ok(puffs.every(({ x, z }) => (x - at.x) * at.nx + (z - at.z) * at.nz > ROAD_HAZE.verge[0]));
  const sand = ROAD_WEAR.dust.reach.map((metres) => ROAD_WEAR.verge.from + metres);
  assert.ok(ROAD_HAZE.verge[0] >= (sand[0] ?? 0) && ROAD_HAZE.verge[1] < (sand[1] ?? 0), 'dust flies where the sand on the asphalt begins');
  assert.equal(vergeShare(ROAD_HAZE.verge[0]), 0);
});

test('the asphalt under a wheel is looked up by metres, on a road of any spacing', () => {
  const road = buildTrack({ ...MIRAGE_COAST, spacing: 2 }), asked: number[] = [], { relief } = road;
  assert.ok(relief && road.spacing > 1.5);
  dustOf(0, 60, DAY, 1, { ...road, relief: { ...relief, paved: (station) => asked.push(station) > 0 } }, 300);
  assert.ok(asked.length > 0 && asked.every((station) => Math.abs(station - 300) < road.spacing), `${asked[0]}`);
});

test('soil beside the coast road flies off every wheel that runs on it, thicker than the sand on a verge and at a lower speed', () => {
  const [land] = LOOSE_GROUND.spans;
  assert.ok(land);
  const on = (land.from + land.until) / 2, seconds = 2, { soil, speed } = ROAD_HAZE, coast = waysOf(drivenTrack(MIRAGE_COAST)).bridge.track, soiled = dustOf(8, 40, DAY, seconds, coast, on);
  assert.ok(soiled.length > soil.rate * seconds * 2 && soiled.length <= soil.rate * seconds * ROAD_HAZE.wheels.length + ROAD_HAZE.wheels.length, String(soiled.length));
  assert.ok(soiled.every(({ thick, haze, soil: earth }) => earth && !haze && thick > ROAD_HAZE.thick && thick <= soil.thick));
  assert.equal(dustOf(2.4, 40, DAY, seconds, coast, on).length, 0, 'none in the lane');
  assert.ok(soil.speed[1] <= speed[0] && dustOf(8, speed[0] - 2, DAY, seconds, coast, on).length > 20);
  for (const still of [{ ...DAY, wet: 0.5 }, { ...DAY, grounded: false }]) assert.equal(dustOf(8, 40, still, seconds, coast, on).length, 0);
});

test('the clean asphalt beside the way up from the sea throws no dust at its edge either', () => {
  const { sky } = waysOf(drivenTrack(MIRAGE_COAST));
  for (const along of [SKY.closes - 30, SKY.closes + 20]) assert.equal(dustOf(-8.2, 60, DAY, 4, sky.track, along).length, 0, String(along));
});
