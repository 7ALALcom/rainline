import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SMOKE_WISPS, smokeWisps, wispFields, wispPixels } from './smoke-wisps.ts';

const { size, shares, cells } = SMOKE_WISPS, wrap = size - 1, wisps = wispFields(), { heights, swells } = wisps, pixels = wispPixels(wisps);
const high = (field: Float32Array, i: number, j: number): number => field[(j & wrap) * size + (i & wrap)] ?? Number.NaN;
const change = (field: Float32Array, right: number, down: number): number => {
  let sum = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) sum += Math.abs(high(field, i + right, j + down) - high(field, i, j));
  return sum / (size * size);
};

test('the wisps repeat without a seam', () => {
  for (const field of [heights, swells]) {
    let inside = 0, seam = 0;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const step = Math.abs(high(field, i + 1, j) - high(field, i, j)) + Math.abs(high(field, i, j + 1) - high(field, i, j));
      if (i === wrap || j === wrap) seam += step / (2 * size - 1);
      else inside += step / wrap ** 2;
    }
    assert.ok(Number.isInteger(Math.log2(size)) && seam <= inside * 1.4, `${seam} ${inside}`);
  }
});

test('the wisps fill the range from bare air to thick smoke, and their sides lean every way alike', () => {
  assert.ok(Math.abs(Object.values(shares).reduce((sum, share) => sum + share, 0) - 1) < 1e-9);
  const sorted = [...heights].sort((a, b) => a - b), at = (share: number): number => sorted[Math.floor(share * (sorted.length - 1))] ?? Number.NaN;
  assert.ok(at(0) >= 0 && at(1) <= 1 && at(0.02) < 0.1 && at(0.5) > 0.45 && at(0.5) < 0.7 && at(0.98) > 0.9, `${at(0.02)} ${at(0.5)} ${at(0.98)}`);
  for (const part of [1, 2]) {
    let sum = 0, edge = 0;
    for (let from = part; from < pixels.length; from += 4) {
      const value = pixels[from] ?? 0;
      sum += value;
      if (value === 0 || value === 255) edge++;
    }
    assert.ok(Math.abs(sum / (size * size) - 127.5) < 3 && edge < size * size * 0.02, `${part}: ${sum / (size * size)} ${edge}`);
  }
});

test('smoke is drawn out along the picture and torn across it, no heap of round heads', () => {
  for (const [across, down] of [cells.strand, cells.thread]) assert.ok(down > across * 2);
  const along = change(heights, 1, 0), upright = change(heights, 0, 1);
  assert.ok(upright > along * 1.5, `${upright} ${along}`);
});

test('a wisp is lit on the side that faces the light', () => {
  const lean = [0, 0];
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = (j * size + i) * 4;
    lean[0] = (lean[0] ?? 0) - (high(heights, i + 1, j) - high(heights, i, j)) * ((pixels[at + 1] ?? 0) - 127.5);
    lean[1] = (lean[1] ?? 0) + (high(heights, i, j + 1) - high(heights, i, j)) * ((pixels[at + 2] ?? 0) - 127.5);
  }
  assert.ok(lean.every((sum) => sum > 0), 'a side that falls to the right is lit from the right, the picture runs down and light comes from above');
});

test('the picture is made once and gets softer far away', () => {
  const texture = smokeWisps();
  assert.equal(smokeWisps(), texture);
  assert.ok(texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter && texture.wrapS === THREE.RepeatWrapping && texture.wrapT === THREE.RepeatWrapping);
});
