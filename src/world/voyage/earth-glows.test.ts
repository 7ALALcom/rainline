import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STATIONS, stationShare } from './earth-glows.ts';

test('two glows never share a slot of the light list at one time', () => {
  for (let v = 640; v < 2600; v += 0.5) {
    for (const half of ['down', 'home'] as const) {
      const lit = STATIONS.filter((station) => station.half === half && stationShare(station, v) > 0).map(({ slot }) => slot);
      assert.equal(new Set(lit).size, lit.length, `${half} at ${v}`);
    }
  }
});
