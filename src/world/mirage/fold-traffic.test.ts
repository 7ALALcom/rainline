import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldAngle, foldSection } from '../../../sim/mirage/fold.ts';
import { foldCross } from '../../../sim/mirage/fold-ride.ts';
import { blankFrame } from '../../../sim/mirage/road-place.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { axlesOf } from '../street-car.ts';
import { PARKED_CAR } from '../traffic-lamps.ts';
import { createMirageUniforms } from './finish.ts';
import { STREET } from './fold-street.ts';
import { buildFoldTraffic, FOLD_TRAFFIC } from './fold-traffic.ts';

const track = buildTrack(MIRAGE_COAST), scene = await bareModel(`public/${PARKED_CAR.url}`);
const { trips, lane, end, pool, bound, lower } = FOLD_TRAFFIC;

async function crossing() {
  const shared = createMirageUniforms(), traffic = buildFoldTraffic(track, shared, async () => ({ scene }));
  await traffic.loaded;
  const cars = traffic.group.getObjectByName('fold-traffic-lido'), pools = traffic.group.getObjectByName('fold-traffic-pools');
  assert.ok(cars instanceof THREE.InstancedMesh && pools instanceof THREE.InstancedMesh);
  const geometry: THREE.BufferGeometry = cars.geometry;
  return { shared, traffic, cars, pools, changes: geometry.getAttribute('aCrossing'), spin: geometry.getAttribute('aCar') };
}

test('both axles follow the bend and the ceiling while each pair of lanes stays inside its cross street', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing(), trim = scene.getObjectByName('Trim');
  assert.ok(trim instanceof THREE.Mesh);
  const geometry: THREE.BufferGeometry = cars.geometry, bounds = geometry.boundingBox;
  assert.ok(bounds);
  const axles = axlesOf(trim.geometry), road = new THREE.Matrix4(), body = new THREE.Matrix4(), inverted = new Set<number>();
  for (const station of [800, FOLD.from, FOLD.entry[1], FOLD.exit[1], FOLD.to]) for (let frame = 0; frame < 120; frame++) {
    shared.uTime.value = 1 + frame / 10;
    traffic.update(station, 1);
    const centres: THREE.Vector3[] = [];
    trips.forEach(([block, facing], i) => {
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, road);
      const at = FOLD.from + block * FOLD.crossing - lane * facing, angle = foldAngle(station, at);
      const across = angle * FOLD.radius - changes.getY(i);
      const { x, z, nx, nz } = frameAlong(track, at, { x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: -1 });
      const edge = frameAlong(track, FOLD.from + block * FOLD.crossing - facing * STREET.crossing, { x: 0, z: 0, tx: 1, tz: 0, nx: 0, nz: -1 });
      assert.ok(across > pool.ahead && across < FOLD.width - pool.ahead);
      assert.ok(across <= bound + 1e-5);
      assert.ok(foldSection(across + pool.ahead).lateral < -WIDTH.wall);
      assert.ok(Math.abs(body.determinant() - 1) < 1e-5 && Math.abs(road.determinant() - 1) < 1e-5);
      for (const axle of [axles.y, axles.z]) {
        const { lateral, y } = foldSection(across + axle * facing, angle);
        const tread = new THREE.Vector3(0, 0, axle).applyMatrix4(body);
        assert.ok(tread.distanceTo(new THREE.Vector3(x + lateral * nx, y, z + lateral * nz)) < 0.025);
        const flank = new THREE.Vector3(bounds.min.x, 0, axle).applyMatrix4(body);
        assert.ok(facing * ((flank.x - edge.x) * edge.tx + (flank.z - edge.z) * edge.tz) > 0);
      }
      const centre = new THREE.Vector3().setFromMatrixPosition(body);
      assert.ok(centres.every((other) => centre.distanceTo(other) > 2.1));
      centres.push(centre);
      if (body.elements[5] < -0.9 && changes.getZ(i) > 0.95) inverted.add(block * facing);
    });
  }
  assert.deepEqual(inverted, new Set([-3, -2, -1, 1, 2, 3]));
});

test('two active lanes run on the lower asphalt, clear of the rising road, and fade out before the district moves', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing(), span = lower.to - lower.from - 2 * pool.ahead;
  const body = new THREE.Matrix4(), shadow = new THREE.Matrix4(), frame = blankFrame();
  assert.equal(cars.count, trips.length + lower.runs.length);
  for (let tick = 0; tick < 150; tick++) {
    shared.uTime.value = 1 + tick / 10;
    traffic.update(FOLD.entry[1], 1);
    const visible = new Set<number>(), centres: THREE.Vector3[] = [];
    lower.runs.forEach(([facing, speed, phase], j) => {
      const i = trips.length + j, run = mod(shared.uTime.value * speed + span * phase, span);
      const at = lower.from + pool.ahead + (facing > 0 ? run : span - run), lateral = -facing * ROAD_TRAFFIC.lane;
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, shadow);
      const centre = new THREE.Vector3().setFromMatrixPosition(body), forward = new THREE.Vector3().setFromMatrixColumn(body, 2);
      const { x, z, nx, nz, tx, tz } = frameAlong(track, at, frame);
      assert.ok(centre.distanceTo(new THREE.Vector3(x + lateral * nx, 0, z + lateral * nz)) < 0.001);
      assert.ok(facing * (forward.x * tx + forward.z * tz) > 0.999);
      assert.ok(body.equals(shadow) && body.elements[5] === 1);
      assert.ok(centres.every((other) => centre.distanceTo(other) > PARKED_CAR.length));
      centres.push(centre);
      if (changes.getZ(i) === 1) visible.add(facing);
    });
    assert.deepEqual(visible, new Set([-1, 1]));
  }
  for (let at: number = lower.from; at <= lower.to; at++) assert.ok(foldCross(at, WIDTH.wall).y > 5);
  for (const at of [FOLD.rise[1], FOLD.sink[0]]) {
    traffic.update(at, 1);
    lower.runs.forEach((_, j) => assert.equal(changes.getZ(trips.length + j), 0));
  }
});

test('the lights and contact patches share each car’s fade and its wheels turn while the driver is stopped', async () => {
  const { shared, traffic, cars, pools, changes, spin } = await crossing();
  assert.equal(traffic.group.children.length, 2);
  assert.ok(cars.material instanceof THREE.MeshPhysicalMaterial && pools.material instanceof THREE.ShaderMaterial);
  assert.equal(pools.geometry.getAttribute('aCrossing'), changes);
  const uniforms: Record<string, THREE.IUniform> = {}, { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
  const shader = { uniforms, vertexShader, fragmentShader };
  Reflect.apply(cars.material.onBeforeCompile, cars.material, [shader, null]);
  assert.match(shader.fragmentShader, /streetGlow/);
  assert.match(shader.fragmentShader, /foldBounce/);
  const light: unknown = uniforms.uStreet?.value;
  assert.ok(light instanceof THREE.Vector4 && light.z === 1);
  const [, , speed, phase] = trips[0], wrap = (bound - end) * (1 - phase) / speed;
  shared.uTime.value = wrap - 0.5;
  traffic.update(FOLD.entry[1], 0);
  assert.ok(changes.getZ(0) > 0 && changes.getZ(0) < 1);
  const spinBefore = spin.getW(0);
  assert.equal(light.x, 0);
  shared.uTime.value = wrap;
  traffic.update(FOLD.entry[1], 1);
  assert.ok(changes.getZ(0) < 1e-6);
  assert.equal(light.x, 1);
  assert.equal(pools.material.uniforms.uNight?.value, 1);
  assert.notEqual(spin.getW(0), spinBefore);
  shared.uTime.value += 0.5;
  traffic.update(FOLD.entry[1], 1);
  assert.ok(changes.getZ(0) > 0 && changes.getZ(0) < 1);
});

test('leaving the coast during a load releases the contact texture and prevents a late car from joining the scene', async () => {
  const traffic = buildFoldTraffic(track, createMirageUniforms(), async () => ({ scene }));
  const [pools] = traffic.group.children;
  assert.ok(pools instanceof THREE.InstancedMesh && pools.material instanceof THREE.ShaderMaterial);
  const contact: unknown = pools.material.uniforms.tFoot?.value;
  assert.ok(contact instanceof THREE.Texture);
  let disposed = false;
  contact.addEventListener('dispose', () => { disposed = true; });
  pools.geometry.dispose();
  pools.material.dispose();
  await traffic.loaded;
  assert.ok(disposed && !traffic.group.visible && traffic.group.children.length === 1);
});
