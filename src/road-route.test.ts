import assert from 'node:assert/strict';
import { test } from 'node:test';
import { guideFirstLap, voyageAsked } from './road-route.ts';

test('the Arcade, solo and single-lap starts include the trip regardless of device', () => {
  for (const search of ['', '?track=city', '?track=mirage&race=0', '?race=1&laps=1', '?capture=lap&race=1']) {
    assert.ok(guideFirstLap(search, voyageAsked(search, false)), search);
  }
});

test('guided starts respect an explicit bridge route, short crossing and staged film shots', () => {
  for (const search of ['?route=bridge', '?voyage=0', '?capture=lap&at=1330&route=sky', '?capture=drift', '?capture=wreck']) {
    assert.equal(guideFirstLap(search, voyageAsked(search, false)), false, search);
  }
});

test('the trip stays away after a graphics crash and when the address switches it off', () => {
  assert.deepEqual(['', '?voyage=0', '?voyage=1'].map((search) => voyageAsked(search, true)), [false, false, true]);
  assert.deepEqual(['?voyage=0', '?voyage=0&route=voyage'].map((search) => voyageAsked(search, false)), [false, true]);
  assert.equal(guideFirstLap('', voyageAsked('', true)), false);
});
