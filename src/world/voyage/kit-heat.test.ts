import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RENDER } from '../../render/stage.ts';
import { HEAT } from './kit-heat.ts';

test('the hottest edge stays below the brightness that blooms', () => {
  const [red, green, blue] = HEAT.pale;
  assert.ok((0.2126 * red + 0.7152 * green + 0.0722 * blue) * HEAT.most < RENDER.bloomThreshold * 0.6);
});

test('the edge lines run back from the nose to the wing tips', () => {
  for (const { line } of [HEAT.bow, HEAT.wing]) {
    for (let i = 1; i < line.length; i++) assert.ok((line[i]?.[0] ?? 0) > (line[i - 1]?.[0] ?? 0) && (line[i]?.[1] ?? 0) < (line[i - 1]?.[1] ?? 0));
  }
});
