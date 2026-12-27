import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { blankFrame } from '../../../sim/mirage/road-place.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { axlesOf } from '../street-car.ts';
import { PARKED_CAR } from '../traffic-lamps.ts';
import { createMirageUniforms } from './finish.ts';
import { foldVerge } from './fold-layout.ts';
import { STREET } from './fold-street.ts';
import { buildFoldTraffic, FOLD_TRAFFIC, localReach } from './fold-traffic.ts';

const track = buildTrack(MIRAGE_COAST), scene = await bareModel(`public/${PARKED_CAR.url}`);
const { trips, lane, pool, lower } = FOLD_TRAFFIC;

async function crossing() {
  const shared = createMirageUniforms(), traffic = buildFoldTraffic(track, shared, async () => ({ scene }));
  await traffic.loaded;
  const cars = traffic.group.getObjectByName('fold-traffic-lido'), pools = traffic.group.getObjectByName('fold-traffic-pools');
  assert.ok(cars instanceof THREE.InstancedMesh && pools instanceof THREE.InstancedMesh);
  const geometry: THREE.BufferGeometry = cars.geometry;
  return { shared, traffic, cars, pools, changes: geometry.getAttribute('aCrossing'), spin: geometry.getAttribute('aCar') };
}

test('both lanes on both sides follow the rising street and inverted roof with their own lamps and contact patches', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing(), trim = scene.getObjectByName('Trim');
  assert.ok(trim instanceof THREE.Mesh);
  const geometry: THREE.BufferGeometry = cars.geometry, bounds = geometry.boundingBox;
  assert.ok(bounds);
  const axles = axlesOf(trim.geometry), road = new THREE.Matrix4(), body = new THREE.Matrix4(), inverted = new Set<number>();
  for (const station of [FOLD.sweep[0], 704, 720, 760, FOLD.from, FOLD.closed, FOLD.exit[1], FOLD.release[1]]) for (let frame = 0; frame < 165; frame++) {
    shared.uTime.value = 1 + frame / 10;
    traffic.update(station, 1);
    if (station === FOLD.sweep[0]) assert.ok(!traffic.group.visible);
    if (station >= 760) assert.ok(traffic.group.visible);
    const centres: THREE.Vector3[] = [];
    trips.forEach(([side, facing, speed, phase], i) => {
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, road);
      const reach = localReach(side), run = mod(shared.uTime.value * speed + 2 * reach * phase, 2 * reach);
      const at = BLOCKS.middle + facing * (run - reach), across = side * BLOCKS.side - facing * lane;
      const { point } = foldStreetFrame(track, foldAt(at), across, station);
      assert.ok(Math.abs(across) - pool.half > WIDTH.wall);
      if (station === FOLD.sweep[0]) assert.equal(changes.getZ(i), 0);
      if (station >= 760 || changes.getZ(i) > 0) assert.ok(Math.abs(across) + pool.half < foldWidth(side, point.y));
      if (Math.abs(across) + pool.half >= foldWidth(side, point.y)) assert.equal(changes.getZ(i), 0);
      assert.ok(Math.max(-bounds.min.x, bounds.max.x) + lane < STREET.edge);
      assert.ok(new THREE.Vector3().setFromMatrixPosition(road).distanceTo(new THREE.Vector3(point.x, point.y, point.z)) < 0.001);
      assert.ok(Math.abs(body.determinant() - 1) < 1e-5 && Math.abs(road.determinant() - 1) < 1e-5);
      const sample = (offset: number) => foldStreetFrame(track, foldAt(at + offset * facing), across, station).point;
      for (const offset of [-pool.behind, 0, pool.ahead]) {
        const verge = foldVerge(side, sample(offset).y, station);
        if (changes.getZ(i) > 0) assert.ok(Math.abs(across) + pool.half < verge);
      }
      const front = sample(axles.y), back = sample(axles.z);
      const scale = (axles.y - axles.z) / Math.hypot(front.x - back.x, front.y - back.y, front.z - back.z);
      for (const axle of [axles.y, axles.z]) {
        const contact = sample(axle * scale);
        const tread = new THREE.Vector3(0, 0, axle).applyMatrix4(body);
        const lift = (tread.x - contact.x) * body.elements[4] + (tread.y - contact.y) * body.elements[5] + (tread.z - contact.z) * body.elements[6];
        assert.ok(Math.abs(lift - FOLD_TRAFFIC.lift) < 0.001);
      }
      const centre = new THREE.Vector3().setFromMatrixPosition(body);
      assert.ok(centres.every((other) => centre.distanceTo(other) > 2.1));
      centres.push(centre);
      if (body.elements[5] < -0.99 && changes.getZ(i) > 0.95) inverted.add(i);
    });
  }
  assert.equal(inverted.size, trips.length);
});

test('two lanes run on the lower asphalt only when the player is above them, disappearing before the player returns', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing(), span = lower.to - lower.from - 2 * pool.ahead;
  const body = new THREE.Matrix4(), shadow = new THREE.Matrix4(), frame = blankFrame();
  assert.equal(cars.count, trips.length + lower.runs.length);
  assert.ok(ROAD_TRAFFIC.lane - lower.lane > 3);
  for (let tick = 0; tick < 150; tick++) {
    shared.uTime.value = 1 + tick / 10;
    traffic.update(FOLD.entry[1], 1);
    const visible = new Set<number>(), centres: { point: THREE.Vector3; direction: number }[] = [];
    lower.runs.forEach(([facing, speed, phase], j) => {
      const i = trips.length + j, run = mod(shared.uTime.value * speed + span * phase, span);
      const at = lower.from + pool.ahead + (facing > 0 ? run : span - run), lateral = -facing * lower.lane;
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, shadow);
      const centre = new THREE.Vector3().setFromMatrixPosition(body), forward = new THREE.Vector3().setFromMatrixColumn(body, 2);
      const { x, z, nx, nz, tx, tz } = frameAlong(track, at, frame);
      assert.ok(centre.distanceTo(new THREE.Vector3(x + lateral * nx, 0, z + lateral * nz)) < 0.001);
      assert.ok(facing * (forward.x * tx + forward.z * tz) > 0.999);
      assert.ok(body.equals(shadow) && body.elements[5] === 1);
      assert.ok(centres.every(({ point, direction }) => centre.distanceTo(point) > (direction === facing ? PARKED_CAR.length : 2.1)));
      centres.push({ point: centre, direction: facing });
      if (changes.getZ(i) === 1) visible.add(facing);
    });
    assert.deepEqual(visible, new Set([-1, 1]));
  }
  for (const at of [FOLD.from, FOLD.from + 5, FOLD.to - 5, FOLD.to, FOLD.sink[0]]) {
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
  const [side, , speed, phase] = trips[0], wrap = 2 * localReach(side) * (1 - phase) / speed;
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
