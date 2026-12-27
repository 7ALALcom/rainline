import assert from 'node:assert/strict';
import { test } from 'node:test';
import { growsAt, opensAt } from './earth-burst.ts';
import { CHAMBER } from './earth-chamber.ts';
import { LAKE } from './earth-plan.ts';

test('the splash hides the lake while the camera goes through and the chamber leaves', () => {
  for (const v of [LAKE + 6, LAKE + 7, CHAMBER.shown[1], LAKE + 13]) assert.ok(growsAt(v) === 1 && opensAt(v) === 0, `${v}`);
  assert.equal(growsAt(LAKE - 6), 0);
  assert.equal(opensAt(LAKE + 30), 1);
});
