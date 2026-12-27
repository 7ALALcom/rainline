import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { CRAFT_EXTENT, freshParts } from '../../sim/mirage/craft.ts';
import { HYDRO } from '../world/craft-hydro.ts';
import { CRAFT, CRAFT_NODES, CRAFT_PLACES, freshPose, LEVEL, MATRIX, poseCraft } from '../world/craft-pose.ts';
import { drawnIn, FLOAT_BOXES, FLOAT_GLSL, HULLS, HULLS_GLSL, hullSide } from './twin-hulls.ts';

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

test('the boxes go in and out with the floats of the model, and clear nothing once the floats are inside the car', () => {
  const pose = freshPose(), offset = CRAFT_NODES.findIndex(({ name }) => name === 'HydroSleeveL') * MATRIX, matrix = new THREE.Matrix4(), corner = new THREE.Vector3(), { gone, boxes: [box] } = FLOAT_BOXES;
  let hidden = 0, moving = 0;
  for (let share = 1; share <= 100; share++) {
    poseCraft({ ...freshParts(), hull: share / 100 }, 0, LEVEL, pose);
    matrix.fromArray(pose, offset);
    const sides = HYDRO.sleeve.flatMap(([along, inside, outside, keel, , deck]) => [inside, outside].flatMap((x) => [keel, deck].map((y) => corner.set(x, y, along).applyMatrix4(matrix).x))), drawn = drawnIn(share / 100), near = Math.min(...sides), far = Math.max(...sides);
    assert.ok(Math.abs(box.aside[0] - drawn - near) < 0.13 && Math.abs(box.aside[1] - drawn - far) < 0.13, `${share}: ${near} to ${far}, ${drawn} in`);
    if (far < CRAFT_EXTENT.body - 0.2) {
      assert.ok(drawn >= gone[1], `${share}`);
      hidden += 1;
    } else if (drawn > 0) moving += 1;
    if (far > CRAFT_EXTENT.body + 0.2) assert.ok(drawn <= gone[0] + 0.05, `${share}`);
  }
  assert.ok(hidden > 35 && moving > 10 && drawnIn(1) === 0, `${hidden} ${moving}`);
  assert.ok(FLOAT_GLSL.includes(`from.x = abs(from.x) + drawn;`) && FLOAT_GLSL.includes(`* (1.0 - smoothstep(${gone[0]}, ${gone[1]}, drawn));`));
});
