import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { bareModel } from '../../test/bare-model.ts';
import { CAR_CABIN, carCabin, HEADER, SILL } from './car-cabin.ts';
import { cockpit } from './coupe.ts';

const cabin = carCabin(), pieces = Object.values(cabin).flat(), car = await bareModel('public/models/strada.glb');
const skin: THREE.Mesh[] = [];
car.updateMatrixWorld(true);
car.traverse((node) => {
  if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.Material)) return;
  const low = new THREE.Box3().setFromObject(node).min.y;
  if (node.material.name !== 'Glass' && !(node.material.name === 'Paint' && low > 0.8)) return;
  node.material.side = THREE.DoubleSide;
  skin.push(node);
});

const spotsOf = (geometry: THREE.BufferGeometry): THREE.Vector3[] => {
  const place = geometry.getAttribute('position');
  return Array.from({ length: place.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(place, i));
};

function wallAt(from: THREE.Vector3, way: THREE.Vector3): number {
  return new THREE.Raycaster(from, way).intersectObjects(skin, false)[0]?.distance ?? Infinity;
}

function facesOf(geometry: THREE.BufferGeometry): { readonly middle: THREE.Vector3; readonly normal: THREE.Vector3 }[] {
  const spots = spotsOf(geometry), index = geometry.getIndex();
  assert.ok(index);
  return Array.from({ length: index.count / 3 }, (_, i) => {
    const [a, b, c] = [0, 1, 2].map((k) => spots[index.getX(i * 3 + k)]);
    assert.ok(a && b && c);
    return { middle: a.clone().add(b).add(c).divideScalar(3), normal: b.clone().sub(a).cross(c.clone().sub(a)) };
  }).filter(({ normal }) => normal.lengthSq() > 1e-14);
}

test('nothing of the cabin reaches through the windows or the roof of the car', () => {
  assert.ok(skin.length > 3);
  const seen = new Set<string>();
  let hits = 0;
  for (const spot of pieces.flatMap(spotsOf)) {
    const key = spot.toArray().map((value) => value.toFixed(2)).join();
    if (spot.y < 0.74 || seen.has(key)) continue;
    seen.add(key);
    const aside = wallAt(new THREE.Vector3(0, spot.y, spot.z), new THREE.Vector3(Math.sign(spot.x) || 1, 0, 0)), above = wallAt(new THREE.Vector3(spot.x, 0.72, spot.z), new THREE.Vector3(0, 1, 0));
    if (Number.isFinite(aside)) hits += 1;
    assert.ok(aside > Math.abs(spot.x) - 0.004, `${key} is outside the window at ${aside.toFixed(3)}`);
    assert.ok(0.72 + above > spot.y - 0.004, `${key} is above the roof at ${(0.72 + above).toFixed(3)}`);
  }
  assert.ok(hits > 400, `${hits}`);
});

test('the lining of the doors and of the roof begins where the glass ends', () => {
  for (const [[x, y, z], up] of [...SILL.map((spot) => [spot, 0.02] as const), ...HEADER.slice(1).map((spot) => [spot, -0.02] as const)]) {
    const glass = wallAt(new THREE.Vector3(0, y + up, z), new THREE.Vector3(1, 0, 0));
    assert.ok(Math.abs(glass - x) < 0.045, `the glass is at ${glass.toFixed(3)} beside ${x} ${y} ${z}`);
  }
});

test('whoever looks in sees the front of every surface', () => {
  const inside = new THREE.Vector3(0, 0.75, 0.1), { doors, roof, shell, dash: [board], seat: [front, rear, rim] } = cabin;
  for (const sheet of [...doors.filter((_, i) => i % 3 === 0), ...roof, ...shell.slice(0, 2)]) for (const { middle, normal } of facesOf(sheet)) assert.ok(normal.dot(inside.clone().sub(middle)) > 0, `${middle.toArray()}`);
  assert.ok(board && front && rear && rim);
  for (const { middle, normal } of facesOf(board)) assert.ok(normal.y > 0 || normal.z < 0, `${middle.toArray()}`);
  assert.ok(facesOf(front).every(({ normal }) => normal.z > 0) && facesOf(rear).every(({ normal }) => normal.z < 0));
  const centre = new THREE.Box3().setFromPoints(spotsOf(front)).getCenter(new THREE.Vector3());
  assert.ok(facesOf(rim).filter(({ middle, normal }) => normal.x * (middle.x - centre.x) + normal.y * (middle.y - centre.y) > 0).length > facesOf(rim).length * 0.95);
});

test('the cabin gets darker towards the floor', () => {
  const [door] = cabin.doors;
  assert.ok(door);
  const colour = door.getAttribute('color'), place = door.getAttribute('position'), at = (high: boolean): number => {
    const order = Array.from({ length: place.count }, (_, i) => i).filter((i) => place.getY(i) > 0.6 === high);
    return Math.max(...order.map((i) => colour.getX(i)));
  };
  assert.ok(at(false) < at(true) * 0.6);
});

test('the driver sits on the left below the lining in the only seat, and the cabin adds no draw call', () => {
  const plain = new THREE.Group(), fitted = new THREE.Group(), meshes = (group: THREE.Group): THREE.Mesh[] => {
    const list: THREE.Mesh[] = [];
    group.traverse((node) => { if (node instanceof THREE.Mesh) list.push(node); });
    return list;
  };
  cockpit(plain);
  cockpit(fitted, true);
  assert.equal(meshes(fitted).length, meshes(plain).length);
  fitted.updateMatrixWorld(true);
  const triangles = (group: THREE.Group): number => meshes(group).reduce((sum, { geometry }) => sum + (geometry.getIndex()?.count ?? 0) / 3, 0);
  assert.ok(triangles(fitted) < triangles(plain), `${triangles(fitted)} of ${triangles(plain)}`);
  const helmet = new THREE.Box3().setFromObject(meshes(fitted).filter(({ parent }) => parent !== null && parent.position.y > 0.9)[0] ?? fitted), { middle, falls, half } = CAR_CABIN.roof;
  assert.ok(helmet.min.x > 0.2 && helmet.max.x < 0.55, 'car frame: x points to the left');
  assert.ok(cabin.seat.flatMap(spotsOf).every(({ x }) => x > 0));
  assert.ok(helmet.max.y < middle - falls * (CAR_CABIN.seat / half) ** 2, `${helmet.max.y}`);
});
