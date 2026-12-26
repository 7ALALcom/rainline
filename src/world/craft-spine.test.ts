import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { craftParts, freshParts } from '../../sim/mirage/craft.ts';
import { SKY } from '../../sim/mirage/sky-way.ts';
import { CRAFT_BEATS, CRAFT_NODES, CRAFT_PLACES, freshPose, LEVEL, MATRIX, poseCraft, type Point } from './craft-pose.ts';
import { SPINE, SPINE_PIVOTS } from './craft-spine.ts';

const { deck, hood, nose } = SPINE;
const pose = freshPose();
const slots = new Map(CRAFT_NODES.map(({ name }, i) => [name, i * MATRIX]));
const step = (wings: number, sea: number, steer = 0): void => poseCraft({ ...freshParts(), wings, deck: sea }, 0, { steer, climb: 0 }, pose);

function world(name: string): THREE.Matrix4 {
  const offset = slots.get(name);
  assert.ok(offset !== undefined && pose[offset + MATRIX - 1] === 1, name);
  return new THREE.Matrix4().fromArray(pose, offset);
}

const point = ([x, y, z]: Point, hand = 1): THREE.Vector3 => new THREE.Vector3(x * hand, y, z);
const local = (parent: string, child: string): THREE.Matrix4 => world(parent).invert().multiply(world(child));

test('the radome and both overlapping dorsal plates stay on their rails through extension, overtravel and recovery', (context) => {
  const [first, middle, last] = hood.steps;
  const slides = [
    ['Cowling', 'Radome', nose.cowl[4][0] - nose.cone[0][0], -1, nose.reach],
    ['Spine', 'SpineMid', middle[2][0] - first[0][0], 1, hood.back],
    ['SpineMid', 'SpineAft', last[3][0] - middle[0][0], 1, hood.back],
  ] as const;
  let smallest = Infinity, drift = 0;
  for (let i = 1; i <= 1000; i++) {
    step(i / 1000, 0);
    for (const [parent, child, overlap, facing, stroke] of slides) {
      const delta = local(parent, child);
      const offset = new THREE.Vector3().setFromMatrixPosition(delta);
      drift = Math.max(drift, Math.hypot(offset.x, offset.y), point([0, 0, 1]).transformDirection(delta).distanceTo(point([0, 0, 1])));
      smallest = Math.min(smallest, overlap + facing * offset.z);
      assert.ok(facing * offset.z <= stroke + 1e-6);
      if (i === 1000) assert.ok(offset.length() < 1e-6);
    }
  }
  context.diagnostic(`Minimum overlap ${smallest} m and lateral error ${drift} m`);
  assert.ok(smallest > 0.03 && drift < 1e-6);
});

test('the raised sun deck follows the stern carriage and the scoops track their sockets through the closing arc', (context) => {
  let error = 0, lift = 0;
  for (let i = 1; i <= 1000; i++) {
    step(0, i / 1000);
    const pivot = point(deck.axle);
    const relative = local('SternFrame', 'SunDeck');
    error = Math.max(error, pivot.distanceTo(pivot.clone().applyMatrix4(relative)));
    const [z, , , high] = deck.cap[0];
    lift = Math.max(lift, point([0, high, z]).applyMatrix4(relative).y - high);
    for (const side of ['L', 'R']) {
      const travel = new THREE.Vector3().setFromMatrixPosition(local('SunDeck', 'Scoop' + side));
      error = Math.max(error, Math.hypot(travel.x, travel.z));
      assert.ok(Math.abs(travel.y) <= deck.vane.height + 1e-6);
    }
  }
  context.diagnostic(`Stern lift ${lift} m, maximum hinge or slide error ${error} m`);
  assert.ok(error < 1e-6 && lift > 0.37);
});

test('both water drives clear their bearing and vector together only as the sleeve seats', (context) => {
  const { radius, bearing } = deck;
  const run = Math.max(bearing.front + bearing.axis, Math.abs(bearing.lip - bearing.axis));
  const bore = bearing.bore * radius * Math.cos(Math.PI / Math.min(...bearing.steps));
  let clearance = Infinity, error = 0;
  for (let i = 1; i <= 500; i++) for (const steer of [-1, 0, 1]) {
    step(0, i / 500, steer);
    for (const [side, hand] of [['L', 1], ['R', -1]] as const) {
      const drive = local('SternFrame', 'Pump' + side);
      const pivot = point(SPINE_PIVOTS.Pump, hand);
      const travel = pivot.clone().applyMatrix4(drive).sub(pivot);
      const angle = Math.asin(drive.elements[8]);
      error = Math.max(error, Math.hypot(travel.x, travel.y));
      if (Math.abs(angle) > 1e-5) assert.ok(Math.abs(travel.z) < 0.006);
      const envelope = Math.abs(angle) > 1e-5 ? radius * bearing.sleeve / Math.cos(angle) + run * Math.abs(Math.tan(angle)) : radius * bearing.band;
      clearance = Math.min(clearance, bore - envelope);
      if (i === 500) {
        const end = point(CRAFT_PLACES.pump, hand).applyMatrix4(drive);
        assert.ok(Math.abs(angle + steer * deck.vector) < 1e-6);
        assert.ok(Math.abs(end.x - pivot.x - Math.sin(steer * deck.vector) * (deck.length - bearing.axis)) < 1e-6);
      }
    }
  }
  context.diagnostic(`Least bearing gap ${clearance} m, maximum sideways travel ${error} m`);
  assert.ok(clearance > 0.002 && error < 1e-6);
});

test('the folding bow shoulders stay on the moving foredeck and close over both front wheels', () => {
  const { pin, blades, run } = SPINE.foredeck;
  const [z, , x, y] = blades[2];
  for (let i = 1; i <= 500; i++) {
    poseCraft({ ...freshParts(), hull: i / 500 }, 0, LEVEL, pose);
    for (const [side, hand] of [['L', 1], ['R', -1]] as const) {
      const node = 'Chine' + side, hinge = point(pin, hand);
      assert.ok(hinge.clone().applyMatrix4(local('Foredeck', node)).distanceTo(hinge) < 1e-6);
      const end = point([x, y, z], hand).applyMatrix4(world(node));
      if (i === 1) assert.ok(Math.abs(end.x) < 1 && end.z < z - run + 1e-6);
      if (i === 500) assert.ok(hand * end.x > 1.14 && end.y > 0.88 && Math.abs(end.z - z) < 1e-6);
    }
  }
});

test('the bow slides out under the retreating nose and stays seated until the shore approach', () => {
  const { blades, spine } = SPINE.foredeck;
  const [z, , x, y] = blades[2], tip = spine[6][0];
  for (let along = SKY.splashes - 51; along <= SKY.wheels - 53; along += 0.25) {
    const parts = craftParts(along, freshParts());
    if (along === SKY.splashes - 51) assert.ok(parts.wings > 0 && parts.deck === 0);
    poseCraft(parts, 1, LEVEL, pose);
    assert.ok(point([0, 0, tip]).applyMatrix4(world('Foredeck')).z >= tip - 1e-5);
    for (const [side, hand] of [['L', 1], ['R', -1]] as const) {
      const end = point([x, y, z], hand).applyMatrix4(world('Chine' + side));
      assert.ok(end.x * hand > 1.1);
    }
  }
});

test('the jet and raised dorsal panels vacate the stern before the boat lid drops, including a replay seek', () => {
  const at = (metres: number): Float32Array => {
    poseCraft(craftParts(metres, freshParts()), 1, LEVEL, pose);
    return pose.slice();
  };
  const closing = at(SKY.wheels + 8);
  let transfer = false;
  for (let i = SKY.splashes - 95; i <= SKY.splashes; i += 0.125) {
    const parts = craftParts(i, freshParts());
    poseCraft(parts, 1, LEVEL, pose);
    if (parts.deck > 0 && parts.wings > 0) transfer = true;
    if (parts.deck > SPINE.beats.lid[0]) {
      assert.equal(parts.wings, 0);
      assert.ok(parts.jet <= CRAFT_BEATS.jet.slide[0]);
    }
  }
  assert.ok(transfer);
  assert.deepEqual(at(SKY.wheels + 8), closing);
  assert.deepEqual(at(SKY.wheels + 40), freshPose());
});
