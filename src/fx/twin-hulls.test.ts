import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HYDRO } from '../world/craft-hydro.ts';
import { CRAFT, CRAFT_PLACES } from '../world/craft-pose.ts';
import { FLOAT_BOXES, FLOAT_GLSL, HULLS, HULLS_GLSL, hullSide } from './twin-hulls.ts';

test('the water knows two hulls with a gap between them, each as wide and as long as the model', () => {
  const { inner, middle, outer, bow, stern } = HULLS, { sleeve, fore, aft } = HYDRO;
  assert.ok(inner > CRAFT.keel.half && inner < middle && middle < outer);
  assert.ok(sleeve.every(([, inside, outside]) => inside >= inner && outside <= outer));
  assert.equal(bow[2], Math.max(...fore.sections.map(([along]) => along)));
  assert.equal(stern, Math.min(...aft.sections.map(([along]) => along)));
  assert.ok(Math.abs(CRAFT.sponson.at[0] - middle) < CRAFT.sponson.half[0]);
});

test('towards its bow each hull narrows the way the model does', () => {
  const seen = [...HYDRO.sleeve, ...HYDRO.fore.sections.filter(([along]) => along > HULLS.narrows)];
  assert.equal(seen.length, HYDRO.sleeve.length + HYDRO.fore.sections.length - 1);
  for (const [along, inside, outside] of seen) {
    assert.ok(Math.abs(hullSide(HULLS.inner, along) - inside) < 0.06, `${along} ${inside}`);
    assert.ok(Math.abs(hullSide(HULLS.outer, along) - outside) < 0.09, `${along} ${outside}`);
  }
  assert.equal(hullSide(HULLS.outer, HULLS.bow[2] + 1), HULLS.bow[0]);
  assert.doesNotMatch(HULLS_GLSL, /undefined|NaN|\[object/);
});

test('the twin jets lie in the gap, above the running bottoms and behind the sterns', () => {
  const { jet: { at: [x, y, z], radius }, inner, deep, stern } = HULLS;
  assert.deepEqual([x, y, z], [...CRAFT_PLACES.pump]);
  assert.ok(x + radius < inner && x > radius && y - radius > deep && z < stern);
});

test('no mist is drawn before a float: the boxes that clear it fill each float and never reach past its sides', () => {
  const { boxes, low, high, soft } = FLOAT_BOXES;
  for (const { aside: [near, far], along: [back, front] } of boxes) for (let along: number = back; along <= front; along += 0.1) {
    assert.ok(near >= hullSide(HULLS.inner, along) - 0.09 && far <= hullSide(HULLS.outer, along) + 0.02, `${along}`);
  }
  assert.deepEqual([Math.min(...boxes.map(({ along }) => along[0])), boxes[0]?.aside[0]], [HULLS.stern, HULLS.inner]);
  assert.ok(boxes.every(({ along }, nth) => nth === 0 || along[0] < (boxes[nth - 1]?.along[1] ?? 0)), 'no gap between them');
  const sections = [...HYDRO.sleeve, ...HYDRO.aft.sections, ...HYDRO.fore.sections.filter(([along]) => along < 2.4)];
  assert.ok(sections.every(([, , , keel, side, deck]) => low < keel - 0.5 && high <= deck && high > side - 0.1) && soft < 0.15);
  assert.doesNotMatch(FLOAT_GLSL, /undefined|NaN|\[object/);
});
