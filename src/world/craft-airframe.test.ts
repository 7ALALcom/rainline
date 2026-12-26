import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { freshParts } from '../../sim/mirage/craft.ts';
import { bareModel } from '../../test/bare-model.ts';
import { smallestCleanFeatureMetres } from '../render/pixel-footprint.ts';
import { AIRFRAME, AIRFRAME_PAIRS, AIRFRAME_PIVOTS } from './craft-airframe.ts';
import { CRAFT_KIT } from './craft-kit.ts';
import { CRAFT_NODES, freshPose, MATRIX, poseCraft, type Point } from './craft-pose.ts';

const { shoulder, boom, tailplane, ram, detail } = AIRFRAME;
const { root, tip, axle } = tailplane;
const sides = [['L', 1], ['R', -1]] as const;
const slots = new Map(CRAFT_NODES.map(({ name }, i) => [name, i * MATRIX]));
const pose = freshPose();

function transform(name: string): THREE.Matrix4 {
  const offset = slots.get(name);
  assert.ok(offset !== undefined && pose[offset + MATRIX - 1] === 1, name);
  return new THREE.Matrix4().fromArray(pose, offset);
}

const at = (hand: number, [x, y, z]: Point): THREE.Vector3 => new THREE.Vector3(hand * x, y, z);
const follow = (wings: number, steer = 0, climb = 0): void => poseCraft({ ...freshParts(), wings }, 0, { steer, climb }, pose);

test('both tail drives retain sleeve engagement, stay off centre and miss the fixed post during the complete sweep', (context) => {
  let error = 0, shortest = Infinity, longest = 0, lever = Infinity, gap = Infinity;
  for (let i = 1; i <= 1000; i++) {
    follow(i / 1000);
    for (const [side, hand] of sides) {
      const bed = transform('Boom' + side), foil = transform('Tailplane' + side);
      const tube = transform('SweepRam' + side), rod = transform('SweepRod' + side);
      const base = at(hand, ram.base).applyMatrix4(bed), horn = at(hand, ram.horn).applyMatrix4(foil);
      const span = base.distanceTo(horn), axis = at(hand, ram.horn).sub(at(hand, ram.base)).normalize();
      const a = at(hand, ram.base).applyMatrix4(tube), b = at(hand, ram.horn).applyMatrix4(rod);
      error = Math.max(error, a.distanceTo(base), b.distanceTo(horn),
        a.addScaledVector(axis.clone().transformDirection(tube), span).distanceTo(horn),
        b.addScaledVector(axis.transformDirection(rod), -span).distanceTo(base));
      shortest = Math.min(shortest, span);
      longest = Math.max(longest, span);
      const pivot = at(hand, axle).applyMatrix4(foil), normal = at(hand, [0, 1, 0]).transformDirection(foil);
      lever = Math.min(lever, Math.abs(pivot.sub(horn).cross(base.clone().sub(horn)).dot(normal)) / span);
      const local = base.applyMatrix4(foil.clone().invert()).setY(0);
      const lead = new THREE.Line3(at(hand, [root[0], 0, root[1]]), at(hand, [tip[0], 0, tip[1]]));
      const closest = lead.closestPointToPoint(local, true, new THREE.Vector3());
      gap = Math.min(gap, closest.distanceTo(local) - 0.032);
    }
  }
  context.diagnostic(`Pin error ${error} m, drive stroke ${shortest}–${longest} m, least overlap ${ram.tube + ram.piston - longest} m, post clearance ${gap} m`);
  assert.ok(error < 1e-6);
  assert.ok(shortest - Math.max(ram.piston, ram.tube) > 0.035 && ram.tube + ram.piston - longest > 0.025);
  assert.ok(gap > 0.012 && lever > 0.05);
});

test('the shutters, vent and elevator stay pinned while the bed kicks up and seats, including at opposing trim limits', () => {
  const tipAt: Point = [tip[0], axle[1] + (tip[0] - axle[0]) * tailplane.tilt, tip[2]];
  for (const [side, hand] of sides) {
    let back = 0, highest = 0;
    for (let i = 1; i <= 200; i++) {
      follow(i / 200, hand, i % 2 === 0 ? 1 : -1);
      const moves = (name: string, point: Point): THREE.Vector3 => at(hand, point).applyMatrix4(transform(name + side));
      for (const [body, joint, point] of [
        ['Shoulder', 'Spat', shoulder.pin], ['Boom', 'AirBrake', boom.brake],
        ['Boom', 'Tailplane', axle], ['Tailplane', 'Elevator', AIRFRAME_PIVOTS.Elevator],
      ] as const) assert.ok(moves(body, point).distanceTo(moves(joint, point)) < 1e-6, joint);
      const wing = moves('Tailplane', tipAt);
      back = Math.min(back, wing.z);
      highest = Math.max(highest, wing.y);
      if (Math.abs(moves('Boom', axle).z) < 2.32) assert.ok(Math.abs(wing.x) < 1.24);
    }
    assert.ok(back < tip[2] - 0.025 && highest > tipAt[1] + 0.15);
    follow(1);
    assert.ok(at(hand, tipAt).applyMatrix4(transform('Tailplane' + side)).distanceTo(at(hand, tipAt)) < 1e-6);
  }
});

test('both shipped airframes have the CAD pivots, fit inside the car and sweep aft of the nozzle', async () => {
  for (const file of Object.values(CRAFT_KIT.files)) {
    const scene = await bareModel(`public/${file}`), closed = new THREE.Box3(), open = new THREE.Box3();
    scene.updateMatrixWorld();
    follow(0.001);
    for (const { name, pivot } of CRAFT_NODES.filter(({ name }) => Object.hasOwn(AIRFRAME_PAIRS, name.slice(0, -1)))) {
      const node = scene.getObjectByName(name);
      assert.ok(node && node.getWorldPosition(new THREE.Vector3()).distanceTo(new THREE.Vector3(...pivot)) < 1e-6, name);
      const fold = transform(name), point = new THREE.Vector3();
      let count = 0;
      node.traverse((mesh) => {
        if (!(mesh instanceof THREE.Mesh)) return;
        const position = mesh.geometry.getAttribute('position');
        count += position.count;
        for (let i = 0; i < position.count; i++) {
          open.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld));
          closed.expandByPoint(point.applyMatrix4(fold));
        }
      });
      assert.ok(count > 0, name);
    }
    assert.ok(closed.max.x < 0.98 && closed.min.x > -0.98 && closed.max.y < 0.93 && closed.min.y > 0.1 && closed.min.z > -2);
    assert.ok(open.max.x > 2.45 && open.min.x < -2.45 && open.min.z < -3.12);
  }
  for (const width of Object.values(detail)) assert.ok(width > smallestCleanFeatureMetres());
});
