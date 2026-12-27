import assert from 'node:assert/strict';
import { test } from 'node:test';
import { voyageAsked } from './road-route.ts';

test('a computer always offers the trip, a touch device only when the address asks for it', () => {
  const computer = { touch: false }, phone = { touch: true };
  assert.deepEqual(['', '?race=1'].map((search) => voyageAsked(search, computer, false)), [true, true]);
  assert.deepEqual(['', '?race=1', '?voyage=1', '?route=voyage'].map((search) => voyageAsked(search, phone, false)), [false, false, true, true]);
});

test('the trip stays away after a graphics crash and when the address switches it off', () => {
  const computer = { touch: false };
  assert.deepEqual(['', '?voyage=0', '?voyage=1'].map((search) => voyageAsked(search, computer, true)), [false, false, true]);
  assert.deepEqual(['?voyage=0', '?voyage=0&route=voyage'].map((search) => voyageAsked(search, computer, false)), [false, true]);
});
