import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { foldAt, foldContact, foldPoint, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { foldBarriersGeometry, foldDeckGeometry } from './fold-deck.ts';
import { MONORAIL } from './monorail.ts';

const track = buildTrack(MIRAGE_COAST);

test('the triangles face the wheels from kerb to kerb and meet their contact points on both vertical arcs', () => {
  const deck = foldDeckGeometry(track), pos = deck.getAttribute('position'), uv = deck.getAttribute('uv'), index = deck.getIndex();
  assert.ok(index);
  const triangle = new THREE.Triangle(), middle = new THREE.Vector3(), normal = new THREE.Vector3();
  const vertex = (i: number) => new THREE.Vector3().fromBufferAttribute(pos, index.getX(i));
  const average = (i: number, get: (j: number) => number) => (get(index.getX(i)) + get(index.getX(i + 1)) + get(index.getX(i + 2))) / 3;
  for (let i = 0; i < index.count; i += 3) {
    const lane = average(i, (j) => uv.getX(j)), station = foldAt(average(i, (j) => uv.getY(j)));
    const contact = foldContact(track, station, lane);
    triangle.set(vertex(i), vertex(i + 1), vertex(i + 2));
    triangle.getMidpoint(middle);
    triangle.getNormal(normal);
    assert.ok(normal.dot(contact.normal) > 0.995);
    assert.ok(middle.distanceTo(contact.point) < 0.02, String(station));
  }
  deck.dispose();
});

test('the deck joins the existing road flush at both ends and leaves space for the elevated train', () => {
  const mesh = foldBarriersGeometry(track), pos = mesh.getAttribute('position'), uv = mesh.getAttribute('uv');
  for (let i = 0; i < pos.count; i++) {
    const station = foldAt(uv.getY(i)), { point, right } = foldStreetFrame(track, station, 0);
    const side = (pos.getX(i) - point.x) * right.x + (pos.getZ(i) - point.z) * right.z;
    assert.ok(side > MONORAIL.lateral + MONORAIL.body.half + 2);
  }
  for (const s of [FOLD.entry[0], FOLD.exit[1]]) {
    for (const lane of [-WIDTH.wall, 0, WIDTH.wall]) {
      const { normal } = foldContact(track, s, lane), { base } = foldContact(track, s === FOLD.to ? FOLD.lower : s, lane);
      assert.deepEqual(foldPoint(track, s, lane), { x: base.x, y: 0, z: base.z });
      assert.ok(normal.y > 0.999);
    }
  }
  mesh.dispose();
});
