import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stormFlash } from './space-dome.ts';
import { STORMS } from './space-earth.ts';

test('the storms over the night side glow up and fade, one after the other', () => {
  let together = 0;
  for (let v = 2900; v < 3400; v += 1) {
    const now = Array.from({ length: STORMS }, (_, i) => stormFlash(v, i));
    now.forEach((value, i) => assert.ok(value >= 0 && value < 1.8 && Math.abs(value - stormFlash(v - 1, i)) < 0.25, `storm ${i} jumps at ${v}`));
    if (now.filter((value) => value > 0.3).length === STORMS) together++;
  }
  assert.ok(together < 25, `every storm flashes at once for ${together} m`);
});
