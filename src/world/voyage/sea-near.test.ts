import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createPacer } from './sea-grid.ts';
import { NEAR, nearby, spanOf, type Nearby } from './sea-near.ts';

const heading = new THREE.Vector3(0.6, 0, 0.8), thick = 0.016, reach = NEAR.dims / thick;

function block(x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 9));
  mesh.position.set(x, y, z);
  return mesh;
}

function limited(parts: readonly THREE.Object3D[]): Nearby {
  const steps = nearby(parts, heading, createPacer());
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

test('a part goes only when all of it lies beyond the last trace of colour the water leaves', () => {
  const blocks: THREE.Mesh[] = [], corner = new THREE.Vector3(), eye = new THREE.Vector3(11, -50, 7);
  for (let i = -20; i <= 20; i++) for (const y of [-240, -60, 0]) blocks.push(block(heading.x * i * 14, y, heading.z * i * 14));
  limited(blocks).update(eye, thick);
  assert.ok(blocks.some(({ visible }) => visible) && blocks.some(({ visible }) => !visible));
  for (const mesh of blocks) {
    if (mesh.visible) continue;
    const points = mesh.geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) assert.ok(corner.fromBufferAttribute(points, i).applyMatrix4(mesh.matrixWorld).distanceTo(eye) > reach);
  }
  assert.ok(Math.exp(-(NEAR.dims ** 2)) < 0.004);
});

test('the far limit counts every copy of an instanced part, wherever its group stands', () => {
  const herd = new THREE.InstancedMesh(new THREE.SphereGeometry(1), undefined, 2), group = new THREE.Group();
  herd.setMatrixAt(0, new THREE.Matrix4().makeTranslation(0, 0, 0));
  herd.setMatrixAt(1, new THREE.Matrix4().makeScale(3, 3, 3).setPosition(0, 0, 100));
  group.position.set(0, -20, 0);
  group.add(herd);
  const { along, high } = spanOf(herd, new THREE.Vector3(0, 0, 1));
  assert.ok(along[0] <= -1 && along[1] >= 103 && high[0] <= -23 && high[1] >= -17);
});
