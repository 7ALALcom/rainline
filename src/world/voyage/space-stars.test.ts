import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { seededRandom } from '../random.ts';
import { starColour, starField, starMagnitude, STARS } from './space-stars.ts';

test('a few stars are bright and most are faint', () => {
  const random = seededRandom(3), list = Array.from({ length: 4000 }, () => starMagnitude(random)), brighter = (than: number): number => list.filter((magnitude) => magnitude < than).length;
  assert.ok(brighter(2) < 40 && brighter(4) > brighter(2) * 3 && brighter(6) > brighter(4) * 3);
  assert.ok(list.every((magnitude) => magnitude >= STARS.brightest - 0.01 && magnitude <= STARS.faintest));
});

test('stars run from warm to blue-white and never to purple', () => {
  const colour = new THREE.Color();
  for (let kelvin: number = STARS.heat.cool; kelvin <= STARS.heat.hot; kelvin += 250) {
    const { r, g, b } = starColour(kelvin, colour);
    assert.ok(g >= Math.min(r, b) - 1e-6, `a star of ${kelvin} K is purple`);
  }
  assert.ok(starColour(STARS.heat.cool, colour).r > colour.b && starColour(STARS.heat.hot, colour).b > colour.r);
});

test('the field fills the sky with unit directions and is the same every time', () => {
  const field = starField(1500), again = starField(1500), way = new THREE.Vector3();
  assert.deepEqual(field.places, again.places);
  for (let i = 0; i < 1500; i++) assert.ok(Math.abs(way.fromArray(field.places, i * 3).length() - 1) < 1e-5);
  assert.ok(field.sizes.every((size) => size >= STARS.size.least && size <= STARS.size.most));
});
