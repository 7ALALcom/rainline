import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { craftParts, freshParts } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { bareModel } from '../../test/bare-model.ts';
import { smallestCleanFeatureMetres } from '../render/pixel-footprint.ts';
import { HYDRO } from './craft-hydro.ts';
import { CRAFT_KIT } from './craft-kit.ts';
import { CRAFT_NODES, freshPose, LEVEL, MATRIX, poseCraft, type Point } from './craft-pose.ts';

const { aft, fore, trim, vent, slide, sleeve, rail } = HYDRO;
const slots = new Map(CRAFT_NODES.map(({ name }, i) => [name, i * MATRIX]));
const pose = freshPose();
const part = (name: string): THREE.Matrix4 => {
  const offset = slots.get(name);
  assert.ok(offset !== undefined && pose[offset + MATRIX - 1] === 1, name);
  return new THREE.Matrix4().fromArray(pose, offset);
};
const at = ([x, y, z]: Point, hand: number): THREE.Vector3 => new THREE.Vector3(hand * x, y, z);

test('the two trim cylinders keep both pins concentric and stay within stroke through a full steering sweep', (context) => {
  let shortest = Infinity, longest = 0, error = 0;
  for (const steer of [-1, -0.5, 0, 0.5, 1]) {
    for (let i = 0; i <= 200; i++) {
      poseCraft({ ...freshParts(), hull: Math.max(0.001, i / 200) }, 0, { steer, climb: 0 }, pose);
      for (const [suffix, hand] of [['L', 1], ['R', -1]] as const) {
        const transom = part(`HydroAft${suffix}`), tab = part(`HydroTab${suffix}`), ram = part(`HydroRam${suffix}`), rod = part(`HydroRod${suffix}`);
        const from = at(trim.cylinder, hand).applyMatrix4(transom), to = at(trim.clevis, hand).applyMatrix4(tab);
        const span = from.distanceTo(to), axis = at(trim.clevis, hand).sub(at(trim.cylinder, hand)).normalize();
        const near = at(trim.cylinder, hand).applyMatrix4(ram), far = at(trim.clevis, hand).applyMatrix4(rod);
        error = Math.max(error, near.distanceTo(from), far.distanceTo(to),
          near.addScaledVector(axis.clone().transformDirection(ram), span).distanceTo(to),
          far.addScaledVector(axis.transformDirection(rod), -span).distanceTo(from),
          at(trim.hinge, hand).applyMatrix4(tab).distanceTo(at(trim.hinge, hand).applyMatrix4(transom)));
        shortest = Math.min(shortest, span);
        longest = Math.max(longest, span);
      }
    }
  }
  context.diagnostic(`Pin error ${error} m, minimum end clearance ${shortest - Math.max(trim.barrel, trim.rod)} m, minimum rod overlap ${trim.rod + trim.barrel - longest} m`);
  assert.ok(error < 1e-6);
  assert.ok(shortest > Math.max(trim.barrel, trim.rod) + 0.015);
  assert.ok(longest < trim.barrel + trim.rod - 0.01);
});

test('telescoping bows and transoms clear each other and remain seated in their sleeves through both transitions', () => {
  for (let along = SKY.splashes - 100; along <= SKY.wheels; along += 0.25) {
    const parts = craftParts(along, freshParts());
    if (!parts.hull) continue;
    poseCraft(parts, 0, LEVEL, pose);
    for (const [suffix, hand] of [['L', 1], ['R', -1]] as const) {
      const deck = part(`HydroSleeve${suffix}`), hood = part(`HydroVent${suffix}`);
      const back = aft.sections[3][0] + part(`HydroAft${suffix}`).elements[14];
      const front = fore.sections[0][0] + part(`HydroFore${suffix}`).elements[14];
      assert.ok(front - back > 0.04);
      assert.ok(back - sleeve[0][0] > 0.1 && sleeve[4][0] - front > 0.09);
      assert.ok(at(vent.hinge, hand).applyMatrix4(hood).distanceTo(at(vent.hinge, hand).applyMatrix4(deck)) < 1e-6);
      if (parts.wings >= 0.2 || parts.wheels < 0.5) assert.ok(Math.abs(at(slide.spindle, hand).applyMatrix4(deck).x) < 0.5);
    }
  }
});

test('both shipped boats have fitted hardware, stow inside the body and open to the full beam', async () => {
  for (const file of Object.values(CRAFT_KIT.files)) {
    const scene = await bareModel(`public/${file}`), closed = new THREE.Box3(), open = new THREE.Box3();
    scene.updateMatrixWorld();
    poseCraft({ ...freshParts(), hull: 0.001 }, 0, LEVEL, pose);
    for (const { name, pivot } of CRAFT_NODES.filter((node) => node.name.startsWith('Hydro'))) {
      const object = scene.getObjectByName(name);
      assert.ok(object && object.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...pivot)) < 1e-6, name);
      const bounds = new THREE.Box3().setFromObject(object, true), where = part(name), point = new THREE.Vector3();
      assert.ok(!bounds.isEmpty(), name);
      open.union(bounds);
      object.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const geometry: THREE.BufferGeometry = child.geometry, vertices = geometry.getAttribute('position');
        const matrix = new THREE.Matrix4().multiplyMatrices(where, child.matrixWorld);
        for (let i = 0; i < vertices.count; i++) closed.expandByPoint(point.fromBufferAttribute(vertices, i).applyMatrix4(matrix));
      });
    }
    assert.ok(closed.max.x < 0.95 && closed.min.x > -0.95 && closed.max.y < 0.9);
    assert.ok(open.max.x > 1.61 && open.min.x < -1.61 && open.max.z >= 2.83 && open.min.z < -2.68);
    assert.ok(open.max.y > 0.89 && open.max.y < 0.94);
  }
  assert.ok(Math.min(rail.bead, vent.vane) > smallestCleanFeatureMetres());
});
