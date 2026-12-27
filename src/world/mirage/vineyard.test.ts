import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, roadLift } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { LAND } from './ground-plan.ts';
import { vineRow } from './vine-plots.ts';
import { buildVineyard, EARTH_GLSL, terraceProfile, VINEYARD } from './vineyard.ts';

test('the earth is painted in the shader, so the stored light still sees a white wall of the same shape', () => {
  const { material, geometry } = buildVineyard(buildTrack(MIRAGE_COAST), { ground: {} }, createMirageUniforms());
  assert.ok(material instanceof THREE.MeshStandardMaterial);
  assert.deepEqual(material.color.toArray(), [1, 1, 1]);
  assert.ok(!geometry.hasAttribute('color'));
  for (const station of [LAND.terracesFrom, 180, LAND.terracesTo]) assert.equal(terraceProfile(station).length, VINEYARD.ahead + VINEYARD.steps * (VINEYARD.face.length + VINEYARD.tread.length));
});

test('every corner of the terraces knows the row it belongs to, the same one as the vines on it', () => {
  const { geometry } = buildVineyard(buildTrack(MIRAGE_COAST), { ground: {} }, createMirageUniforms()), places = geometry.getAttribute('position'), uv = geometry.getAttribute('uv'), columns = terraceProfile(180).length, { face, tread, rise, ahead } = VINEYARD;
  let steps = 0;
  for (let i = 0; i < uv.count; i++) {
    const column = i % columns, row = uv.getX(i), station = uv.getY(i), y = places.getY(i);
    if (column < ahead) assert.equal(row, 0);
    else if ((column - ahead) % (face.length + tread.length) >= face.length) {
      steps++;
      assert.equal(row, vineRow(station, y), `step at ${station}, ${y}`);
    } else assert.ok(Math.abs((y - roadLift(station) - LAND.terraceTop) / rise - row) < 0.45, `wall at ${station}, ${y}`);
  }
  assert.ok(steps > uv.count / 4, String(steps));
});

test('the earth between the rows is brown, damp or dusty', () => {
  const { damp, dusty } = VINEYARD.earth;
  for (const [red, green, blue] of [damp, dusty]) assert.ok(red > green && green > blue);
  assert.ok(damp[0] < dusty[0]);
});

test('the fine streaks in the earth fade out before they are finer than a pixel', () => {
  assert.match(EARTH_GLSL, /earthFine = 1\.0 - smoothstep\(0\.25, 1\.0, fwidth\(vMirage\.x\) \/ 0\.55\)/);
  assert.ok(EARTH_GLSL.includes('mix(0.5, earthStreak, earthFine)'));
});

test('weeds between the rows are dry green, thin on the walls, and fade out before they are finer than a pixel', () => {
  const { colour: [red, green, blue], share, wall, metres } = VINEYARD.weeds;
  assert.ok(red < green * 1.1 && blue < green * 0.6 && share < 0.8 && wall < 1);
  assert.ok(EARTH_GLSL.includes(`fwidth(vMirage.x) / ${metres[1]}`));
});

test('steps and walls of the terraces are nearly one brown, so the hill is no pattern of stripes', () => {
  const { foot, tread } = VINEYARD.earth;
  assert.ok(tread < foot && foot < 1 && foot / tread < 1.2, 'the steps lie in the shade of the vines');
});
