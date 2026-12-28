import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { craftParts, freshParts } from '../../../sim/mirage/craft.ts';
import { SKY } from '../../../sim/mirage/sky-way.ts';
import { freshKit, MARK, VOYAGE, voyageParts } from '../../../sim/mirage/voyage.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { openModel } from '../../../tools/parcels.ts';
import { FORMS, FORMS_FILE, biteAt, freeForm, mountForms, poseOf, withdraw } from './forms.ts';

const path = 'public/' + FORMS_FILE;
const pose = async () => {
  const scene = await bareModel(path), root = new THREE.Group(), road = new THREE.Group(), wheels = new THREE.Group();
  const fleet = mountForms(scene, root, 0, new THREE.Color(), undefined), parts = freshParts(), kit = freshKit(), form = freeForm();
  root.add(fleet.group, road, wheels);
  return {
    root, road, wheels, form,
    step(v: number): string[] {
      if (v < 0) {
        craftParts(VOYAGE.dives + v, parts);
        Object.assign(kit, freshKit());
      } else voyageParts(v, parts, kit);
      poseOf(parts, kit, form);
      withdraw(road, wheels, form);
      fleet.update(form, kit, v, 67, 1 / 60, 0.3, -0.24);
      root.updateMatrixWorld(true);
      const shapes: string[] = [];
      root.traverseVisible((mesh) => { if (mesh instanceof THREE.Mesh) shapes.push(mesh.name); });
      return shapes;
    },
  };
};

test('the shipped fleet uses shaded, UV-mapped panels, with a shared 1K finish and physical relief', async () => {
  const { head, body } = openModel(readFileSync(path));
  assert.equal(head.images?.length, 3);
  for (const [i, texture] of (head.images ?? []).entries()) {
    const view = head.bufferViews[texture.bufferView];
    assert.ok(view);
    const offset = view.byteOffset ?? 0, image = sharp(body.subarray(offset, offset + view.byteLength));
    const { width, height } = await image.metadata();
    assert.equal(width, 1024);
    assert.equal(height, 1024);
    const { channels } = await image.stats(), channel = channels[i === 2 ? 1 : 0];
    assert.ok(channel && channel.max - channel.min > 28, `missing detail in ${i}`);
  }
  const scene = await bareModel(path);
  const names = [...FORMS.shells, ...FORMS.hinges, ...FORMS.pairs.flatMap((part) => [part + 'L', part + 'R'])];
  assert.deepEqual(scene.children.map(({ name }) => name).sort(), names.sort());
  for (const name of names) {
    const mesh = scene.getObjectByName(name);
    assert.ok(mesh instanceof THREE.Mesh, name);
    const shape: THREE.BufferGeometry = mesh.geometry;
    for (const attribute of ['normal', 'tangent', 'uv', '_finish', 'color']) {
      assert.equal(shape.getAttribute(attribute).count, shape.getAttribute('position').count);
    }
    assert.ok(mesh.material instanceof THREE.MeshStandardMaterial);
  }
});

test('each route has its own full hull, running gear and road lights retreat, resetting restores the road body', async () => {
  const fleet = await pose();
  for (const [station, key] of [[-315, 'Flight'], [-10, 'Hydrofoil'], [206, 'Nautilus'], [1524, 'Borer'], [3123, 'Orbiter'], [4957, 'Flight']] as const) {
    const drawn = fleet.step(station);
    assert.deepEqual(FORMS.shells.filter((name) => drawn.includes(name)), [key]);
    assert.equal(fleet.road.visible, false);
    assert.equal(fleet.wheels.visible, false);
    assert.equal(fleet.form.lamps, 0);
    if (station > 0 && station < 3950) assert.deepEqual(fleet.form.parts, freshParts());
  }
  assert.ok(fleet.step(VOYAGE.metres - 10).includes('Flight'));
  assert.equal(fleet.wheels.visible, true);
  assert.equal(fleet.road.visible, false);
  assert.equal(fleet.form.lamps, 0);
  assert.deepEqual(fleet.step(SKY.leaps - VOYAGE.dives - 40), []);
  for (const item of [fleet.road, fleet.wheels]) {
    assert.equal(item.visible, true);
    assert.deepEqual(item.scale.toArray(), [1, 1, 1]);
    assert.equal(item.position.length(), 0);
  }
  assert.equal(fleet.form.lamps, 1);
});

test('both crossings keep the body closed through every exchange including the short route back to wheels', () => {
  const form = freeForm(), kit = freshKit(), parts = freshParts();
  const measure = (): number => Math.max(form.road, form.flight, form.boat, form.sub, form.drill, form.ship);
  for (let at = SKY.leaps - 25; at < SKY.wheels + 60; at += 0.25) {
    poseOf(craftParts(at, parts), kit, form);
    if (at > SKY.splashes) assert.equal(form.flight, 0, `flight deck reappeared at ${at}`);
    assert.ok(measure() >= 0.49, `open cabin at ${at}`);
  }
  for (let at = 0; at <= VOYAGE.metres + VOYAGE.past; at += 0.25) {
    voyageParts(at, parts, kit);
    poseOf(parts, kit, form);
    assert.ok(measure() >= 0.43, `open cabin at ${at}`);
    if (at > 100 && at < 3890) assert.deepEqual(form.parts, freshParts(), `stow the deck at ${at}`);
  }
});

test('the teeth are hot in the rock and cold in the open halls', () => {
  assert.ok(biteAt(740) > 0.9);
  assert.ok(biteAt((MARK.crystals[0] + MARK.crystals[1]) / 2) < 0.01);
  assert.equal(biteAt(300), 0);
});

test('a single axial auger reaches the cut profile while its hub stays on the driving axis during extension', async () => {
  const { root, step } = await pose();
  const axis = new THREE.Vector3(0, DRILL.axis, DRILL.base), tip = new THREE.Vector3(0, DRILL.axis, DRILL.tip);
  const mesh = root.getObjectByName('Auger');
  assert.ok(mesh instanceof THREE.Mesh);
  const position: THREE.BufferAttribute = mesh.geometry.getAttribute('position');
  let radius = 0, front = 0, rear = Infinity;
  for (let i = 0; i < position.count; i++) {
    radius = Math.max(radius, Math.hypot(position.getX(i), position.getY(i) - DRILL.axis));
    front = Math.max(front, position.getZ(i));
    rear = Math.min(rear, position.getZ(i));
  }
  assert.ok(Math.abs(radius - DRILL.radius) < 0.001);
  assert.ok(Math.abs(front - DRILL.tip) < 0.001);
  assert.ok(Math.abs(rear - DRILL.base) < 0.001);
  let previous = -Infinity;
  for (let v = 540; v < 660; v += 0.25) {
    const drawn = step(v);
    if (!drawn.includes('Auger')) continue;
    const base = mesh.localToWorld(axis.clone()), point = mesh.localToWorld(tip.clone());
    assert.ok(Math.abs(base.x) + Math.abs(point.x) < 0.0001);
    assert.ok(Math.abs(base.y - point.y) < 0.0001);
    assert.ok(point.z >= previous - 0.0001 && (previous === -Infinity || point.z - previous < 0.06));
    previous = point.z;
  }
  assert.ok(Math.abs(previous - DRILL.tip) < 0.0001);
  assert.ok(mesh.localToWorld(axis.clone()).distanceTo(axis) < 0.0001);
  assert.ok(!step(2810).includes('Auger'));
});

test('the turning impeller clears the inner duct with the dive planes deflected', async () => {
  const { root, step } = await pose();
  const mesh = root.getObjectByName('Impeller');
  assert.ok(mesh instanceof THREE.Mesh);
  const position: THREE.BufferAttribute = mesh.geometry.getAttribute('position'), point = new THREE.Vector3();
  let furthest = 0;
  for (let n = 0; n < 32; n++) {
    step(140 + n);
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      furthest = Math.max(furthest, Math.hypot(point.x, point.y - DRILL.axis));
    }
  }
  assert.ok(furthest > 0.4 && furthest < 0.424);
});
