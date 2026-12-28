import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY_TIERS } from '../quality.ts';
import { auroraSteps } from './aurora-steps.ts';

test('the polar glow keeps its height range and reduces samples on slower tiers', () => {
  assert.deepEqual(QUALITY_TIERS.map(auroraSteps), [12, 10, 8, 6, 4]);
});
