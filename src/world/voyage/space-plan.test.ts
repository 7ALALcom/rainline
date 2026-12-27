import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { freshSpace, limbDip, PLANET, spaceAt } from './space-plan.ts';

const state = freshSpace();

test('it is dusk over the volcano, night over the cities and the sun comes up ahead at 3400', () => {
  for (let v = 2560; v <= 2760; v += 20) assert.ok(spaceAt(v, state).overLimb > 1 && state.overLimb < 8, `the sun stands ${state.overLimb.toFixed(1)} degrees over the sea at ${v}`);
  for (let v = 2960; v <= 3370; v += 10) assert.ok(spaceAt(v, state).overLimb < 0, `the sun is up at ${v}`);
  let rises = 0;
  for (let v = 3370; v < 3500 && !rises; v++) if (spaceAt(v, state).overLimb > 0) rises = v;
  assert.ok(rises > 3385 && rises < 3425, `the sun rises at ${rises}`);
  assert.ok(spaceAt(rises, state).sun.dot(state.course) > 0.85);
});

test('the way up only ever climbs and the way down only ever falls', () => {
  let last = -Infinity;
  for (let v = 2560; v <= 3700; v += 4) {
    assert.ok(spaceAt(v, state).height >= last, `it sinks at ${v}`);
    last = state.height;
  }
  for (let v = 3704; v <= 4440; v += 4) {
    assert.ok(spaceAt(v, state).height <= last, `it climbs at ${v}`);
    last = state.height;
  }
});

test('the ground turns under the craft without distortion', () => {
  const product = new THREE.Matrix3(), turned = new THREE.Matrix3();
  for (let v = 2560; v <= 4440; v += 40) {
    const { globe } = spaceAt(v, state);
    product.multiplyMatrices(globe, turned.copy(globe).transpose()).elements.forEach((value, i) => assert.ok(Math.abs(value - (i % 4 === 0 ? 1 : 0)) < 1e-6));
    assert.ok(Math.abs(globe.determinant() - 1) < 1e-6);
  }
});

test('the horizon sinks as it does over the real earth', () => {
  assert.equal(limbDip(0), 0);
  assert.ok(Math.abs(limbDip(400) - 19.8) < 0.3 && PLANET.radius === 6371);
});
