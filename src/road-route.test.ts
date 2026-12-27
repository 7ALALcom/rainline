import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voyageAsked } from './road-route.ts';

test('a computer always offers the trip, a touch device only when the address asks for it', () => {
  const computer = { touch: false }, phone = { touch: true };
  assert.deepEqual(['', '?race=1'].map((search) => voyageAsked(search, computer)), [true, true]);
  assert.deepEqual(['', '?race=1', '?voyage=1', '?route=voyage'].map((search) => voyageAsked(search, phone)), [false, false, true, true]);
});
