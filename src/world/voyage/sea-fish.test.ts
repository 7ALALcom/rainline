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

test('lyretail crossings span the route in both quality modes and leave no fish at their bounds', () => {
  const photo = new THREE.Texture(), whales = new THREE.InstancedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial(), 2);
  for (const light of [false, true]) for (const kind of ['sunrise', 'sunset'] as const) {
    const water = { ...sea, light }, plan = FISH[kind];
    const { mesh, update } = kind === 'sunrise' ? buildSchool({ path }, water, kind, photo) : buildSchool({ path }, water, kind, photo, whales);
    const { geometry, material } = mesh;
    assert.ok(material instanceof THREE.MeshStandardMaterial && geometry instanceof THREE.InstancedBufferGeometry);
    assert.equal(material.map, photo);
    update(plan.v);
    const homes = geometry.getAttribute('aHome');
    assert.ok(mesh.visible && homes instanceof THREE.InstancedBufferAttribute);
    assert.equal(geometry.instanceCount, light ? plan.light : plan.count);
    assert.equal(geometry.instanceCount, homes.count);
    assert.ok([...homes.array].every(Number.isFinite));
    assert.ok(Math.min(...homes.array) < -plan.reach[0] * 0.65 && Math.max(...homes.array) > plan.reach[0] * 0.65);
    for (const v of plan.shown) {
      update(v);
      assert.equal(geometry.instanceCount, 0);
      assert.equal(mesh.visible, false);
    }
  }
});

test('baitfish have closed snouts and tail stems with continuous normals', () => {
  for (const kind of ['ball', 'stripes'] as const) {
    const { geometry } = buildSchool({ path }, sea, kind).mesh;
    const normal = geometry.getAttribute('normal'), shape = geometry.getAttribute('aFish'), index = geometry.getIndex();
    assert.ok(index);
    const joins = new Map<string, number>();
    for (let i = 0; i < index.count; i += 3) {
      if (shape.getY(index.getX(i)) > 1.5) continue;
      for (let j = 0; j < 3; j++) {
        const a = index.getX(i + j), b = index.getX(i + (j + 1) % 3);
        const edge = [Math.min(a, b), Math.max(a, b)].join('-');
        joins.set(edge, (joins.get(edge) ?? 0) + 1);
        assert.ok(Math.hypot(normal.getX(a), normal.getY(a), normal.getZ(a)) > 0.99);
      }
    }
    assert.ok(joins.size > 0 && [...joins.values()].every((count) => count === 2));
  }
});
