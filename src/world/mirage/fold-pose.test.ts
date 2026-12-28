import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCar, IDLE_INPUT, moveAlongTrack } from '../../../sim/car.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldContact, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { ChaseCamera } from '../../camera/chase-camera.ts';
import { createLapDriver } from '../../lap-driver.ts';
import { routeOf } from '../../road-route.ts';
import { buildFoldSurface, foldDeckGeometry } from './fold-deck.ts';
import type { ParticleSpawn } from '../../fx/particles.ts';
import { createPuffSheets } from '../../fx/puff-sheets.ts';
import { createTyreSmoke, TYRE_SMOKE } from '../../fx/tyre-smoke.ts';
import { createFoldRig, FOLD_FOOT, foldRoad } from './fold-pose.ts';
import { FOLD_WATER } from './fold-water.ts';

const track = buildTrack(MIRAGE_COAST), dt = 1 / 120;

test('the first vertical bend is framed directly ahead as the neighbourhood comes over the straight', () => {
  const at = 758, car = createCar(track), chase = new ChaseCamera();
  moveAlongTrack(car, track, at);
  car.vx = Math.sin(car.yaw) * 32;
  car.vz = Math.cos(car.yaw) * 32;
  car.speed = car.forwardSpeed = 32;
  chase.setMode('chase', car);
  chase.course = track;
  chase.route = { way: 'bridge', along: at, station: at, index: car.trackIndex, lateral: 0, height: 0, craft: null, ahead: 0, split: 0 };
  const eye = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  for (let i = 0; i < 60; i++) chase.update(eye, car, car.x, car.z, car.yaw, 1 / 60);
  eye.updateMatrixWorld();
  const pixel = (station: number, lane: number) => {
    const { point } = foldStreetFrame(track, station, lane, at);
    return new THREE.Vector3(point.x, point.y, point.z).project(eye);
  };
  const base = pixel(FOLD.from, 0), wall = pixel((FOLD.from + FOLD.entry[1]) / 2, 0), roof = pixel(FOLD.entry[1], 0);
  assert.ok(base.y < 0 && wall.y > 0 && roof.y - base.y > 0.86);
  assert.ok(Math.max(Math.abs(base.x), Math.abs(wall.x), Math.abs(roof.x)) < 0.16);
  for (const lane of [-21, 21]) {
    const side = pixel(FOLD.from + 45, lane), centre = pixel(FOLD.from + 45, 0);
    assert.ok(side.y > wall.y && side.y < 1 && Math.abs(side.x - centre.x) > 0.08 && Math.abs(side.x) < 1, JSON.stringify({ side, wall, centre }));
  }
});

test('the player drives up and back down while the chase camera has an unobstructed view of the old road', async () => {
  const drive = await createCourseDrive(track, true), car = createCar(track), rig = createFoldRig(), body = new THREE.Object3D();
  const wheel = createLapDriver(() => drive.circuit, 1, () => IDLE_INPUT, () => [], false, 'bridge', drive.ways?.sky.track);
  const chase = new ChaseCamera(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 2000);
  const deck = new THREE.Mesh(foldDeckGeometry(track), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const previous = new THREE.Vector3(), up = new THREE.Vector3(), target = new THREE.Vector3(), ray = new THREE.Raycaster();
  const lane = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  try {
    moveAlongTrack(car, track, FOLD.entry[0] - 58);
    car.vx = Math.sin(car.yaw) * 31;
    car.vz = Math.cos(car.yaw) * 31;
    drive.reset(car);
    chase.setMode('chase', car);
    let overhead = 0, visible = 0, highest = 0, ascent = 0, descent = 0;
    const last = new THREE.Quaternion(), across = new THREE.Vector3(), direction = new THREE.Vector3();
    for (let i = 0; i < 18 / dt && car.progress < FOLD.exit[1] + 4; i++) {
      drive.step(car, wheel(car, dt), track, dt, 0);
      if (i % 2) continue;
      const route = routeOf(drive, car, car.x, car.z), { station } = route;
      body.position.set(car.x, drive.ride.bodyY, car.z);
      body.rotation.set(0, car.yaw, 0);
      rig.prepare(drive.circuit, station, body);
      rig.place(body);
      const { point } = foldContact(track, station, car.lateral);
      assert.ok(Math.abs(body.position.y - point.y) < 0.3);
      if (i) assert.ok(previous.distanceTo(body.position) < 1.35, String(station));
      previous.copy(body.position);
      highest = Math.max(highest, body.position.y);
      chase.route = route;
      chase.course = drive.circuit;
      chase.guideTurn = rig.heading * car.forwardSpeed;
      chase.update(camera, car, car.x, car.z, car.yaw, dt * 2, drive.ride.bodyY);
      rig.align(camera);
      camera.updateMatrixWorld();
      if (i) assert.ok(last.angleTo(camera.quaternion) < 0.09, String(station));
      last.copy(camera.quaternion);
      if (station > FOLD.from && station < FOLD.to) {
        const axis = foldContact(track, station, 0).right;
        assert.ok(Math.abs(across.set(1, 0, 0).applyQuaternion(camera.quaternion).dot(axis)) > 0.92, String(station));
        const climb = camera.getWorldDirection(direction).y;
        if (climb > 0.95) ascent++;
        if (climb < -0.95) descent++;
      }
      if (station < FOLD.entry[1] || station > FOLD.exit[0]) continue;
      overhead++;
      assert.ok(up.set(0, 1, 0).applyQuaternion(body.quaternion).y < -0.99);
      assert.ok(camera.position.y > CROSSING.height - 6 && camera.position.y < body.position.y);
      assert.ok(drive.ride.grounded && !car.wallContact, JSON.stringify({ station, grounded: drive.ride.grounded, contact: car.wallContact }));
      frameAlong(track, FOLD.lower + 2, lane);
      target.set(lane.x, 0.1, lane.z);
      const length = camera.position.distanceTo(target);
      ray.set(camera.position, target.clone().sub(camera.position).normalize());
      ray.far = length;
      target.project(camera);
      if (target.z < 1 && Math.abs(target.x) < 0.93 && target.y < 0.98 && target.y > 0 && !ray.intersectObject(deck).length) visible++;
    }
    assert.ok(ascent > 14 && descent > 14, JSON.stringify({ ascent, descent }));
    assert.ok(highest > CROSSING.height - 0.15 && car.progress > FOLD.exit[1] && !rig.raised && Math.abs(body.position.y) < 0.15);
    assert.ok(visible > overhead * 0.62 && visible * dt * 2 > 1.2, JSON.stringify({ visible, overhead }));
  } finally {
    drive.dispose();
    deck.geometry.dispose();
    deck.material.dispose();
  }
});

test('lowering far chase on a portrait screen keeps the lens inside both arcs and the car in view', () => {
  const rig = createFoldRig(), car = createCar(track), body = new THREE.Object3D(), chase = new ChaseCamera();
  const camera = new THREE.PerspectiveCamera(60, 390 / 844, 0.3, 1600);
  const surface = buildFoldSurface(track, true), road = new THREE.Mesh(surface.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster(), toward = new THREE.Vector3(), target = new THREE.Vector3();
  chase.film('?view=far', true);
  chase.course = track;
  for (let at: number = FOLD.guide; at <= FOLD.to + 10; at += 2) {
    moveAlongTrack(car, track, at);
    const station = car.progress;
    car.vx = Math.sin(car.yaw) * 56;
    car.vz = Math.cos(car.yaw) * 56;
    car.speed = car.forwardSpeed = 56;
    body.position.set(car.x, 0, car.z);
    body.rotation.set(0, car.yaw, 0);
    rig.prepare(track, station, body);
    rig.place(body);
    chase.route = { way: 'bridge', along: station, station, index: car.trackIndex, lateral: 0, height: 0, craft: null, ahead: 0, split: 0 };
    chase.setMode('chase', car);
    chase.turn(0, -32);
    chase.update(camera, car, car.x, car.z, car.yaw, 1 / 30);
    rig.align(camera);
    camera.updateMatrixWorld();
    surface.update(station);
    const { normal } = foldContact(track, station, 0);
    ray.set(camera.position, toward.copy(normal).negate());
    ray.far = 4;
    const [below] = ray.intersectObject(road);
    if (below) assert.ok(below.distance > camera.near * 2, `${station} cleared the road by ${below.distance}`);
    target.copy(body.position).addScaledVector(normal, 0.7);
    ray.set(camera.position, toward.subVectors(target, camera.position).normalize());
    ray.far = target.distanceTo(camera.position);
    assert.equal(ray.intersectObject(road).length, 0, String(station));
    target.project(camera);
    assert.ok(Math.max(Math.abs(target.x), Math.abs(target.y)) < 1, String(station));
  }
  road.geometry.dispose();
  road.material.dispose();
});

test('what the player throws starts at the drawn wheels and flies the way the drawn car goes, all the way round the fold', () => {
  const rig = createFoldRig(), LANE = -3, AHEAD = 0.001, PACE = 40, WHEEL = [-0.9, 0.1, -1.3] as const, thrown: ParticleSpawn[] = [];
  let sideways = 0;
  const drive = (station: number) => {
    const lane = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), root = new THREE.Object3D();
    root.position.set(lane.x + lane.nx * LANE, 0, lane.z + lane.nz * LANE);
    root.rotation.y = Math.atan2(lane.tx, lane.tz);
    rig.prepare(track, station, root);
    rig.place(root);
    return { root, vx: lane.tx * PACE, vz: lane.tz * PACE, wheel: new THREE.Vector3(...WHEEL).applyMatrix4(root.matrixWorld) };
  };
  for (let station = FOLD.guide + 10; station < FOLD.recover - 5; station += 9) {
    const goes = drive(station + AHEAD).wheel, { root, vx, vz, wheel } = drive(station), at = `${station}`;
    goes.sub(wheel).normalize();
    const { x, y, z } = rig.seated({ localToWorld: (px, py, pz, out) => root.localToWorld(out.set(px, py, pz)) }).localToWorld(...WHEEL, new THREE.Vector3());
    rig.onto({ spawn: (puff) => { thrown.push(puff); } }).spawn({ x, y, z, vx, vy: 0, vz, life: 1, startSize: 1, endSize: 1, colour: [1, 1, 1], alpha: 1 });
    const puff = thrown.pop();
    assert.ok(puff && wheel.distanceTo(new THREE.Vector3(puff.x, puff.y, puff.z)) < 1e-6, at);
    const flies = new THREE.Vector3(puff.vx, puff.vy, puff.vz);
    assert.ok(Math.abs(flies.length() - PACE) < 1e-6 && flies.normalize().dot(goes) > 0.995, `${at} ${flies.dot(goes)}`);
    if (vx * puff.vx + vz * puff.vz < PACE * PACE / 2) sideways += 1;
  }
  assert.ok(sideways > 6, `${sideways}`);
});

test('tyre smoke lies on the drawn road all the way round the fold, also where it hangs and long after the car has gone on', () => {
  const STEP = 1 / 60, FRAMES = 40, LANE = -3, REACH = 60, FINE = 0.5, arrived = { loaded: Promise.resolve(), sent: Promise.resolve() }, seen = { behind: 0, hanging: 0 };
  for (const [from, pace] of [[800, 30], [826, 40], [860, 25], [900, 40], [960, 30], [1000, 40], [1060, 45], [1180, 40]] as const) {
    const rig = createFoldRig(), smoke = createTyreSmoke(createPuffSheets(() => arrived)), [places, froms, ups] = ['aPlace', 'aFrom', 'aUp'].map((name) => smoke.object.geometry.getAttribute(name));
    assert.ok(places && froms && ups);
    const car = new THREE.Vector3();
    let station: number = from;
    for (let frame = 0; frame < FRAMES; frame++, station += pace * STEP * foldContact(track, station, LANE).rate) {
      const lane = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), root = new THREE.Object3D(), way = { vx: lane.tx * pace, vz: lane.tz * pace }, x = lane.x + lane.nx * LANE, z = lane.z + lane.nz * LANE;
      root.position.set(x, 0, z);
      root.rotation.y = Math.atan2(lane.tx, lane.tz);
      rig.prepare(track, station, root);
      rig.place(root);
      smoke.update(STEP, { car: root.matrixWorld, ...way, daylight: 0, braking: 0, wet: 1 });
      for (const side of [-0.9, 0.9]) smoke.puff({ x: x + lane.nx * side, y: TYRE_SMOKE.contact[0], z: z + lane.nz * side, ...way, ground: 0, thick: 1, late: 0, car: 0, bent: rig.road });
      smoke.update(0, { car: root.matrixWorld, ...way, daylight: 0, braking: 0, wet: 1 });
      car.copy(root.position);
    }
    const road = Array.from({ length: Math.ceil(REACH / FINE) }, (_, i) => foldContact(track, station - REACH + 10 + i * FINE, LANE)), spot = new THREE.Vector3(), up = new THREE.Vector3(), off = new THREE.Vector3();
    assert.ok(smoke.count > 40, `${smoke.count}`);
    for (let i = smoke.shaded; i < smoke.shaded + smoke.count; i++) {
      spot.fromBufferAttribute(places, i);
      up.fromBufferAttribute(ups, i);
      const high = up.dot(spot) - froms.getX(i), near = road.map((at) => ({ at, along: Math.abs((spot.x - at.point.x) * at.forward.x + (spot.y - at.point.y) * at.forward.y + (spot.z - at.point.z) * at.forward.z), away: off.copy(spot).sub(new THREE.Vector3(at.point.x, at.point.y, at.point.z)).length() })).sort((a, b) => a.away - b.away)[0];
      assert.ok(near && near.along < 1, `${from}: ${near?.along}`);
      const { point, normal } = near.at, stands = (spot.x - point.x) * normal.x + (spot.y - point.y) * normal.y + (spot.z - point.z) * normal.z;
      assert.ok(high >= 0 && Math.abs(stands - high) < 0.02 && up.x * normal.x + up.y * normal.y + up.z * normal.z > 0.999, `${from}: ${stands} for ${high}`);
      if (car.distanceTo(spot) > 6) seen.behind += 1;
      if (normal.y < 0.5) seen.hanging += 1;
    }
  }
  assert.ok(seen.behind > 60 && seen.hanging > 100, JSON.stringify(seen));
  assert.deepEqual(FOLD_FOOT.drains, FOLD_WATER.lies, 'the tyres find the road dry where the picture shows it dry');
});

test('a metre from the car is a metre on the drawn road, however short the driven road is there', () => {
  const lies = new THREE.Matrix4(), STEP = 0.25, REACH = 24;
  let stretched = 0;
  for (let station = FOLD.guide + 5; station < FOLD.recover + 20; station += 11) {
    const { x, z, tx, tz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), under = foldRoad(track, station), last = new THREE.Vector3(), here = new THREE.Vector3(), way = new THREE.Vector3(), step = new THREE.Vector3();
    for (const sign of [-1, 1]) for (let metres = 0, near = station; metres < REACH; metres += STEP) {
      const px = x + tx * metres * sign, pz = z + tz * metres * sign;
      near = under(px, pz, near, lies);
      here.set(px, 0, pz).applyMatrix4(lies);
      if (metres > 0) {
        assert.ok(Math.abs(step.copy(here).sub(last).length() - STEP) < STEP * 0.03, `${station} ${metres * sign}: ${step.length()}`);
        assert.ok(way.set(tx * sign, 0, tz * sign).transformDirection(lies).dot(step.normalize()) > 0.99, `${station} ${metres * sign}`);
      }
      if (metres === 0) assert.ok(here.distanceTo(new THREE.Vector3().copy(foldContact(track, station, 0).point)) < 1e-6);
      if (Math.abs(near - station) < metres / 2.5) stretched += 1;
      last.copy(here);
    }
  }
  assert.ok(stretched > 200, `${stretched}`);
});

test('off the fold nothing is moved or turned', () => {
  const rig = createFoldRig(), root = new THREE.Object3D(), body = { localToWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z) }, puff: ParticleSpawn = { x: 1, y: 2, z: 3, vx: 4, vy: 0, vz: 5, life: 1, startSize: 1, endSize: 1, colour: [1, 1, 1], alpha: 1 }, thrown: ParticleSpawn[] = [];
  const { x, z } = frameAlong(track, FOLD.guide - 200, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  root.position.set(x, 0, z);
  rig.prepare(track, FOLD.guide - 200, root);
  rig.place(root);
  rig.onto({ spawn: (one) => { thrown.push(one); } }).spawn(puff);
  assert.ok(rig.road === undefined && rig.soaks === 1 && rig.seated(body) === body && thrown[0] === puff);
});
