import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { riseInTable, sunlightLeft } from './space-air.ts';

const colour = new THREE.Color(), left = (height: number, degrees: number): THREE.Color => sunlightLeft(height, Math.sin(degrees * Math.PI / 180), 24, colour);

test('a high sun is nearly white and a low sun is red', () => {
  const noon = left(0, 80).clone(), dusk = left(0, 1);
  assert.ok(noon.r > 0.7 && noon.b > 0.5);
  assert.ok(dusk.r > dusk.g * 1.3 && dusk.g > dusk.b * 2 && dusk.r < noon.r);
});

test('above the air the sun is not dimmed, and the earth hides it', () => {
  assert.deepEqual(left(300, 30).toArray(), [1, 1, 1]);
  assert.deepEqual(left(300, -40).toArray(), [0, 0, 0]);
});

test('the table spends its room on the horizon and runs one way', () => {
  for (const height of [0, 10, 100]) for (let i = 1; i <= 100; i++) assert.ok(riseInTable(i / 100, height) > riseInTable((i - 1) / 100, height));
  assert.ok(riseInTable(0.1, 0) - riseInTable(0, 0) < 0.02);
});
