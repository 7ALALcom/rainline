import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from './course.ts';
import { LOOSE_GROUND, looseShare, looseUnder } from './loose-ground.ts';
import { createWays, SKY } from './sky-way.ts';
import { drivenTrack } from './swell.ts';

const [land, sea, morning] = LOOSE_GROUND.spans, middle = 2000;

test('Wheels are on loose ground beyond the asphalt of the coast road and nowhere on it', () => {
  assert.ok(land && sea && morning);
  for (const { side, edge } of [land, sea]) {
    assert.equal(looseUnder(middle, side * (edge - 0.3)), 0);
    assert.equal(looseUnder(middle, side * (edge + 0.8)), 1);
  }
  assert.equal(looseUnder(1700, 7), 0);
  assert.equal(looseUnder(280, morning.edge + 0.8), 1, 'the morning straight counts from the start line');
});

test('The ground comes in and goes out over the length it is given', () => {
  assert.ok(land);
  assert.equal(looseShare(land, land.from), 0);
  assert.equal(looseShare(land, land.from + LOOSE_GROUND.grows), 1);
  assert.equal(looseShare(land, land.until), 0);
});

test('Both ways round know the same loose ground, and the lane up from the sea has none', () => {
  const { bridge, sky } = createWays(drivenTrack(MIRAGE_COAST)), station = 2050, lateral = 7;
  assert.equal(bridge.track.relief?.loose?.(station, lateral), 1);
  assert.equal(bridge.track.relief?.loose?.(280, 9), 1);
  assert.equal(sky.track.relief?.loose?.(280, 9), 1);
  assert.equal(sky.track.relief?.loose?.(SKY.closes - 20, -7), 0);
});
