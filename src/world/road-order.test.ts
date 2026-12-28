import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../sim/mirage/course.ts';
import { FOLD } from '../../sim/mirage/fold.ts';
import { VOYAGE } from '../../sim/mirage/voyage.ts';
import { buildTrack, sampleAt } from '../../sim/track.ts';
import { createRoadOrder, ROAD_ORDER } from './road-order.ts';

const track = buildTrack(MIRAGE_COAST), order = createRoadOrder(track);

function standing(metres: number, size = 6): THREE.Mesh {
  const { x, z } = sampleAt(track, Math.round(metres / track.spacing)), group = new THREE.Group(), mesh = new THREE.Mesh(new THREE.SphereGeometry(size));
  group.position.set(x, 0, z);
  group.add(mesh);
  return mesh;
}

test('what stands further round the lap is asked for later, and before the car can see it', () => {
  const metres = [0, 700, 1300, 1900], turns = metres.map((at) => order(standing(at)));
  assert.deepEqual(turns, turns.toSorted((a, b) => a - b));
  metres.forEach((at, i) => assert.ok((turns[i] ?? Infinity) <= Math.max(0, at - ROAD_ORDER.sight * 0.8), `${at} m has its turn at ${turns[i]}`));
});

test('a mesh of many copies counts from its first copy, and one that spans the lap comes first', () => {
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 2), at = new THREE.Matrix4();
  [900, 1000].forEach((metres, i) => {
    const { x, z } = sampleAt(track, Math.round(metres / track.spacing));
    posts.setMatrixAt(i, at.makeTranslation(x, 0, z));
  });
  assert.ok(order(posts) <= 900 && order(posts) > 0);
  assert.equal(order(standing(1300, 9000)), 0);
});

test('a shape without points comes first and one far from the road comes last', () => {
  const far = new THREE.Mesh(new THREE.BoxGeometry());
  far.position.set(1e6, 0, 0);
  assert.deepEqual([order(new THREE.Mesh(new THREE.BufferGeometry())), order(far)], [0, Infinity]);
});

test('the trip lines up after the curling street and well before the dive', () => {
  assert.ok(ROAD_ORDER.trip.at >= FOLD.sink[1] && ROAD_ORDER.trip.at < VOYAGE.dives - ROAD_ORDER.sight);
});
