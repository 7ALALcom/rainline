import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { mod } from '../../../sim/math.ts';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldAt, foldLength, foldStreetFrame, lowerStation } from '../../../sim/mirage/fold-ride.ts';
import { blankFrame } from '../../../sim/mirage/road-place.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { bareModel } from '../../../test/bare-model.ts';
import { axlesOf } from '../street-car.ts';
import { PARKED_CAR } from '../traffic-lamps.ts';
import { createMirageUniforms } from './finish.ts';
import { foldPresence, foldSideFrame } from './fold-layout.ts';
import { clearanceUnderFold } from './fold-motor.ts';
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
  for (const station of [FOLD.rise[0], FOLD.rise[1], FOLD.sweep[0], 704, 720, 760, FOLD.from, FOLD.closed, FOLD.exit[1], FOLD.release[1]]) for (let frame = 0; frame < 165; frame++) {
    shared.uTime.value = 1 + frame / 10;
    traffic.update(station, 1, shared.uTime.value);
    assert.equal(traffic.group.visible, foldPresence(station) > 0);
    const centres: THREE.Vector3[] = [];
    trips.forEach(([side, facing, speed, phase], i) => {
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, road);
      const reach = localReach(side), run = mod(shared.uTime.value * speed + 2 * reach * phase, 2 * reach);
      const at = BLOCKS.middle + facing * (run - reach), across = side * BLOCKS.side - facing * lane;
      const { point } = foldSideFrame(track, foldAt(at), across, station);
      assert.ok(Math.abs(across) - pool.half > WIDTH.wall);
      if (run > FOLD_TRAFFIC.fade && 2 * reach - run > FOLD_TRAFFIC.fade) assert.equal(changes.getZ(i), foldPresence(station));
      assert.ok(Math.max(-bounds.min.x, bounds.max.x) + lane < STREET.edge);
      assert.ok(new THREE.Vector3().setFromMatrixPosition(road).distanceTo(new THREE.Vector3(point.x, point.y, point.z)) < 0.001);
      assert.ok(Math.abs(body.determinant() - 1) < 1e-5 && Math.abs(road.determinant() - 1) < 1e-5);
      const sample = (offset: number) => foldSideFrame(track, foldAt(at + offset * facing), across, station).point;
      for (const offset of [-pool.behind, 0, pool.ahead]) {
        const verge = foldSideFrame(track, foldAt(at + offset * facing), across, station).width;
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

test('the lower stream drives through both joins at full opacity with tyres, light pools and shadows on the curved pavement', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing();
  const body = new THREE.Matrix4(), shadow = new THREE.Matrix4(), frame = blankFrame();
  const climb = CROSSING.arc - pool.ahead, span = CROSSING.roof + 2 * climb;
  const trim = scene.getObjectByName('Trim');
  assert.ok(trim instanceof THREE.Mesh);
  const axles = axlesOf(trim.geometry), joined = new Set<string>();
  assert.ok(ROAD_TRAFFIC.lane - lower.lane > 3);
  const previous = new Map<number, THREE.Vector3>();
  for (let tick = 0; tick < 1200; tick++) {
    shared.uTime.value = 1 + tick / 60;
    traffic.update(FOLD.closed, 1, shared.uTime.value);
    assert.equal(cars.count, trips.length + lower.runs.length);
    assert.equal(pools.count, cars.count);
    const visible = new Set<number>(), centres: { point: THREE.Vector3; direction: number }[] = [];
    lower.runs.forEach(([facing, speed, phase], j) => {
      const i = trips.length + j, run = mod(shared.uTime.value * speed + span * phase, span);
      const at = (facing > 0 ? run : span - run) - climb, lateral = -facing * lower.lane;
      const sample = (d: number) => {
        if (d < 0 || d > CROSSING.roof) {
          const path = d < 0 ? CROSSING.length + d : d - CROSSING.roof;
          const { point } = foldStreetFrame(track, foldAt(path), lateral, FOLD.closed);
          return new THREE.Vector3(point.x, point.y, point.z);
        }
        const { x, z, nx, nz } = frameAlong(track, FOLD.lower + d, frame);
        return new THREE.Vector3(x + nx * lateral, 0, z + nz * lateral);
      };
      cars.getMatrixAt(i, body);
      pools.getMatrixAt(i, shadow);
      const centre = new THREE.Vector3().setFromMatrixPosition(body);
      assert.ok(new THREE.Vector3().setFromMatrixPosition(shadow).distanceTo(sample(at)) < 0.001);
      const up = new THREE.Vector3().setFromMatrixColumn(body, 1);
      for (const axle of [axles.y, axles.z]) {
        const tread = new THREE.Vector3(0, 0, axle).applyMatrix4(body);
        const lift = tread.sub(sample(at + axle * facing)).dot(up);
        assert.ok(Math.abs(lift - FOLD_TRAFFIC.lift) < 0.002);
      }
      const last = previous.get(i);
      if (last && changes.getZ(i) > 0.01) assert.ok(centre.distanceTo(last) < speed / 60 * 1.08);
      if (changes.getZ(i) > 0.01) previous.set(i, centre);
      else previous.delete(i);
      assert.ok(centres.every(({ point, direction }) => centre.distanceTo(point) > (direction === facing ? PARKED_CAR.length : 2.1)));
      centres.push({ point: centre, direction: facing });
      for (const seam of [0, CROSSING.roof]) if (Math.abs(at - seam) < pool.ahead) {
        assert.equal(changes.getZ(i), 1);
        joined.add(`${i}-${seam}`);
      }
      if (changes.getZ(i) === 1) visible.add(facing);
    });
    assert.deepEqual(visible, new Set([-1, 1]));
  }
  assert.equal(joined.size, 2 * lower.runs.length);
});

test('the lower stream holds on the connected road as the hinge lifts and stays clear of the driver through the exit', async () => {
  const { shared, traffic, cars, pools, changes } = await crossing();
  const climb = CROSSING.arc - pool.ahead, span = CROSSING.roof + 2 * climb;
  const frame = blankFrame(), shadow = new THREE.Matrix4(), centre = new THREE.Vector3();
  for (let station: number = FOLD.from; station <= FOLD.sink[0]; station++) {
    shared.uTime.value = station;
    traffic.update(station, 1, shared.uTime.value);
    assert.equal(pools.count, cars.count);
    if (station <= FOLD.close[1] || station >= FOLD.sink[0]) {
      assert.equal(cars.count, trips.length);
      continue;
    }
    const player = station < FOLD.to ? foldLength(station) : CROSSING.length + lowerStation(station) - FOLD.lower;
    lower.runs.forEach(([facing, speed, phase], j) => {
      if (changes.getZ(trips.length + j) === 0) return;
      const run = mod(shared.uTime.value * speed + span * phase, span);
      const at = (facing > 0 ? run : span - run) - climb;
      assert.ok(player + CROSSING.roof - at > lower.clearance);
      assert.ok(CROSSING.length - player + at > lower.clearance);
      if (station < FOLD.open[0]) return;
      if (at + pool.ahead > CROSSING.roof) assert.ok(clearanceUnderFold(station) > 0);
      if (at < 0) return;
      const { x, z, nx, nz } = frameAlong(track, FOLD.lower + at, frame);
      pools.getMatrixAt(trips.length + j, shadow);
      centre.setFromMatrixPosition(shadow);
      assert.ok(centre.distanceTo(new THREE.Vector3(x - nx * facing * lower.lane, 0, z - nz * facing * lower.lane)) < 0.001);
    });
  }
});

test('a car rolling out of the descending arc keeps its wheels and lights on the road as the opposite ramp opens', async () => {
  const { traffic, cars, pools, changes } = await crossing();
  const climb = CROSSING.arc - pool.ahead, span = CROSSING.roof + 2 * climb;
  const [, speed, phase] = lower.runs[0], seam = span * (1 - phase) / speed + climb / speed;
  const i = trips.length, body = new THREE.Matrix4(), centre = new THREE.Vector3(), previous = new THREE.Vector3();
  for (let frame = -20; frame <= 20; frame++) {
    const seconds = seam + frame / 60;
    traffic.update(FOLD.open[0] + frame / 3, 1, seconds);
    assert.equal(cars.count, trips.length + lower.runs.length);
    assert.equal(pools.count, cars.count);
    assert.equal(changes.getZ(i), 1);
    cars.getMatrixAt(i, body);
    centre.setFromMatrixPosition(body);
    if (frame > -20) assert.ok(Math.abs(centre.distanceTo(previous) - speed / 60) < 0.005);
    previous.copy(centre);
  }
  const far = CROSSING.roof + pool.ahead;
  traffic.update(FOLD.to, 1, seam + far / speed);
  assert.equal(changes.getZ(i), 1);
  pools.getMatrixAt(i, body);
  assert.ok(Math.abs(body.elements[13]) < 1e-6);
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
  traffic.update(FOLD.entry[1], 0, shared.uTime.value);
  assert.ok(changes.getZ(0) > 0 && changes.getZ(0) < 1);
  const spinBefore = spin.getW(0);
  assert.equal(light.x, 0);
  shared.uTime.value = wrap;
  traffic.update(FOLD.entry[1], 1, shared.uTime.value);
  assert.ok(changes.getZ(0) < 1e-6);
  assert.equal(light.x, 1);
  assert.equal(pools.material.uniforms.uNight?.value, 1);
  assert.notEqual(spin.getW(0), spinBefore);
  shared.uTime.value += 0.5;
  traffic.update(FOLD.entry[1], 1, shared.uTime.value);
  assert.ok(changes.getZ(0) > 0 && changes.getZ(0) < 1);
});

test('pausing or waiting on a recorded frame does not launch cars ahead of the drive clock', async () => {
  const { shared, traffic, cars, pools, spin } = await crossing();
  shared.uTime.value = 1;
  traffic.update(FOLD.closed, 1, 8);
  const snapshot = () => [cars.instanceMatrix, pools.instanceMatrix, spin].map((part) => Array.from(part.array));
  const still = snapshot();
  shared.uTime.value += 30;
  traffic.update(FOLD.closed, 1, 8);
  assert.deepEqual(snapshot(), still);
  traffic.update(FOLD.closed, 1, 8 + 1 / 60);
  assert.notDeepEqual(snapshot(), still);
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
