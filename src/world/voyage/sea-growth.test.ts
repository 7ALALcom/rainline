import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { shapeFor } from './sea-growth.ts';

test('table coral has a continuous crown without collapsed faces or invalid lighting normals', () => {
  const plate = shapeFor('plate'), points = plate.getAttribute('position'), normals = plate.getAttribute('normal'), index = plate.getIndex();
  assert.ok(index);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(points, index.getX(i));
    b.fromBufferAttribute(points, index.getX(i + 1));
    c.fromBufferAttribute(points, index.getX(i + 2));
    assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-10);
  }
  for (let i = 0; i < normals.count; i++) assert.ok(a.fromBufferAttribute(normals, i).length() > 0.99);
});
