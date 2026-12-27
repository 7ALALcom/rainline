import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HEADLIGHT, headlightBeamTexture } from './textures.ts';

const beam = headlightBeamTexture(), { data, width, height } = beam.image;
assert.ok(data instanceof Uint8Array);
const alpha = (x: number, y: number): number => data[(y * width + x) * 4 + 3] ?? NaN;

test('the headlights open into a pair of soft pools and blend together farther down the road', () => {
  const lamp = Math.floor((0.5 - HEADLIGHT.lamp / HEADLIGHT.size[0]) * width), mid = width / 2;
  assert.ok(alpha(lamp, 14) > 4 && alpha(lamp, 14) > alpha(mid, 14) * 1.3);
  assert.ok(Math.abs(alpha(mid, 128) - alpha(lamp, 128)) <= 3 && alpha(mid, 128) > 35);
  assert.ok(alpha(mid, 200) < alpha(mid, 128) / 2 && alpha(mid, 200) > 0);
  assert.equal(beam.magFilter, THREE.LinearFilter);
  assert.equal(beam.generateMipmaps, true);
  assert.equal(beam.flipY, false);
});

test('the road is brightest well ahead of the car and dim at its bumper', () => {
  const [, long] = HEADLIGHT.size, middle = Array.from({ length: height }, (_, y) => alpha(width / 2, y)), peak = Math.max(...middle), at = (middle.indexOf(peak) + 0.5) / height * long, metre = (metres: number): number => alpha(width / 2, Math.floor(metres / long * height));
  assert.ok(at > 7 && at < 13, `${at}`);
  assert.ok(metre(2) < peak * 0.2 && metre(20) > peak * 0.2 && metre(20) < peak * 0.6, JSON.stringify([metre(2), peak, metre(20)]));
});

test('the beam is feathered before every edge with no bright cut across it', () => {
  let peak = 0, step = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const value = alpha(x, y);
    if (x < 2 || y < 2 || x >= width - 2 || y >= height - 2) assert.equal(value, 0);
    assert.equal(value, alpha(width - 1 - x, y));
    peak = Math.max(peak, value);
    if (y) step = Math.max(step, Math.abs(value - alpha(x, y - 1)));
  }
  assert.ok(peak > 100 && peak < 140 && step <= 7, JSON.stringify({ peak, step }));
});
