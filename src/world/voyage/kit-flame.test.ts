import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QUALITY_TIERS } from '../../render/quality.ts';
import { rocketFlameSteps } from '../../render/quality/rocket-flame-steps.ts';
import { FLAME, flamePower } from './kit-flame.ts';

test('the flame bursts at ignition and settles at full power', () => {
  const powers = Array.from({ length: 101 }, (_, i) => flamePower(i / 100));
  assert.equal(powers[0], 0);
  assert.ok(Math.max(...powers) > 1.15 && Math.abs((powers[100] ?? 0) - 1) < 0.02);
  for (let i = 1; i < powers.length; i++) assert.ok(Math.abs((powers[i] ?? 0) - (powers[i - 1] ?? 0)) < 0.3);
});

test('the best tier marches the whole flame and every lower one takes fewer steps', () => {
  const steps = QUALITY_TIERS.map(rocketFlameSteps);
  assert.equal(steps[0], FLAME.steps);
  for (let i = 1; i < steps.length; i++) assert.ok((steps[i] ?? 0) < (steps[i - 1] ?? 0) && (steps[i] ?? 0) > 0);
});
