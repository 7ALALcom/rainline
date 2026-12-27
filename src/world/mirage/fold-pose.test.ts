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
import { foldDeckGeometry } from './fold-deck.ts';
import { createFoldRig } from './fold-pose.ts';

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
