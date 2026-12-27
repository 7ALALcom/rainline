import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { GARDENS, gardenPlots, YARDS } from './fold-garden-plan.ts';
import { FOLD_LAWN, FOLD_LAWN_LAID, FOLD_LAWN_PARS } from './fold-lawn.ts';

const painted = (FOLD_LAWN_PARS.match(/float\[\d+\]\(([^)]+)\)/)?.[1] ?? '').split(', ').map(Number);

test('the ground of every garden is painted as the kind that is planted there', () => {
  const { first, every, count, from } = GARDENS.yards;
  assert.equal(painted.length, 8 * count);
  let large = 0;
  for (const { side, row, from: start, to, yard } of gardenPlots()) {
    const at = (start + to) / 2, away = Math.abs(at);
    if (away < from) continue;
    const place = Math.floor((away - first + every / 2) / every) + count * (4 * Number(side > 0) + 2 * row + Number(at >= 0));
    assert.equal(YARDS[painted[place] ?? -1], yard);
    large++;
  }
  assert.ok(large >= 16);
});

test('the painted pool is where the rim, the loungers and the water of the plan are', () => {
  for (const share of GARDENS.pool.half) assert.ok(FOLD_LAWN_LAID.includes(String(share)));
  const { bands: [inner, outer] } = GARDENS;
  assert.ok(FOLD_LAWN_LAID.includes(`mix(${inner.middle}, ${outer.middle}, yardRow)`) && FOLD_LAWN_LAID.includes(`step(${BLOCKS.side}.0, lateral)`));
});

test('lawns, soil and gravel are darker than the pavement and none of them glows', () => {
  for (const [low, high] of [FOLD_LAWN.grass, FOLD_LAWN.soil, FOLD_LAWN.gravel]) low.forEach((part, k) => assert.ok(part < (high[k] ?? 0) && (high[k] ?? 0) < 0.4));
  const [red, green, blue] = FOLD_LAWN.water.lamps;
  assert.ok(Math.max(red, green, blue) < 0.2);
});
