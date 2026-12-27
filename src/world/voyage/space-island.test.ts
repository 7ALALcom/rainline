import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BURST } from './space-burst.ts';
import { coastAt, ISLAND, islandGrid, islandHeight, ringAt } from './space-island.ts';

test('the volcano has a rim, a lake below it and a shore at the sea', () => {
  for (let turn = 0; turn < 6.2; turn += 0.31) {
    const rim = islandHeight(turn, BURST.crater), shore = coastAt(turn);
    assert.ok(rim > BURST.rim - 25 && rim < BURST.rim + 25 && islandHeight(turn, 0) < rim - 80);
    assert.ok(Math.abs(islandHeight(turn, shore * 0.999)) < 6 && islandHeight(turn, shore + 200) < 0);
  }
});

test('its rings run outwards and the grid closes', () => {
  for (let turn = 0; turn < 6.2; turn += 0.7) for (let i = 1; i <= 60; i++) assert.ok(ringAt(i / 60, turn) > ringAt((i - 1) / 60, turn));
  const grid = islandGrid(false), places = grid.getAttribute('position'), wide = ISLAND.around.desktop + 1;
  for (let ring = 1; ring <= ISLAND.rings.desktop; ring++) for (let axis = 0; axis < 3; axis++) assert.equal(places.getComponent(ring * wide, axis), places.getComponent(ring * wide + wide - 1, axis));
  assert.ok((islandGrid(true).index?.count ?? 0) < (grid.index?.count ?? 0) / 2);
});
