import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { buildSchool, FISH } from './sea-fish.ts';
import { loadSea } from './sea-water.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const { path } = trip, sea = await loadSea({ picture: async () => new THREE.Texture(), uniforms: createVoyageUniforms(), light: true });

test('a school that swims on takes its bounds along, so no fish vanishes at the edge of the picture', () => {
  const { mesh, update } = buildSchool({ path }, sea, 'stripes'), { boundingSphere, attributes } = mesh.geometry, homes = attributes.aHome;
  assert.ok(boundingSphere && homes instanceof THREE.InstancedBufferAttribute);
  const [from, to] = FISH.stripes.shown;
  update(from + 1);
  const early = boundingSphere.center.clone();
  update(to - 1);
  assert.ok(early.distanceTo(boundingSphere.center) > 20, 'the school hardly moves');
  assert.ok(early.distanceTo(boundingSphere.center) < Math.abs(to - from) * FISH.stripes.pace + 0.001);
  for (let i = 0; i < homes.count; i++) assert.ok(Math.hypot(homes.getX(i), homes.getY(i), homes.getZ(i)) + FISH.stripes.opens < boundingSphere.radius);
});
