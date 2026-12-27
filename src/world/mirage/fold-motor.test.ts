import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldContact, foldCross, foldStreetFrame, lowerStation, onCrossing } from '../../../sim/mirage/fold-ride.ts';
import { ROAD_TRAFFIC } from '../../../sim/mirage/road-traffic.ts';
import { buildTrack } from '../../../sim/track.ts';
import { foldMotor } from './fold-motor.ts';

const track = buildTrack(MIRAGE_COAST), above = (FOLD.entry[1] + FOLD.exit[0]) / 2;

test('both lanes of traffic and their contact patches follow the driver’s frame on the ascent, ceiling and descent', () => {
  const body = new THREE.Group(), ground = new THREE.Group();
  for (const facing of [-1, 1]) for (let station: number = FOLD.entry[0]; station <= FOLD.recover; station++) {
    const lateral = -facing * ROAD_TRAFFIC.lane, { base, point, normal, forward } = foldContact(track, station, lateral);
    ground.position.set(base.x, 0, base.z);
    ground.rotation.set(0, Math.atan2(base.tx * facing, base.tz * facing), 0);
    body.position.set(base.x, 0.3, base.z);
    body.quaternion.copy(ground.quaternion);
    const bent = foldMotor.place(track, station, lateral, body, ground);
    assert.equal(bent, onCrossing(station));
    assert.ok(ground.position.distanceTo(new THREE.Vector3(point.x, point.y, point.z)) < 1e-6);
    assert.ok(Math.abs(ground.position.distanceTo(body.position) - 0.3) < 1e-6);
    assert.ok(body.quaternion.equals(ground.quaternion));
    if (!bent) continue;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(body.quaternion), nose = new THREE.Vector3(0, 0, facing).applyQuaternion(body.quaternion);
    assert.ok(up.distanceTo(new THREE.Vector3(normal.x, normal.y, normal.z)) < 1e-6);
    assert.ok(nose.distanceTo(new THREE.Vector3(forward.x, forward.y, forward.z)) < 1e-6);
  }
});

test('other drivers stay on the moving surface, and the lower street never shows both passes at once', () => {
  const body = new THREE.Group(), ground = new THREE.Group();
  for (const progress of [675, 740, 818, 856, 917, 991, 1080]) {
    if (progress < FOLD.entry[1] || progress > FOLD.exit[0]) assert.notEqual(foldMotor.visible(FOLD.lower, progress), foldMotor.visible(FOLD.to, progress));
    for (let station = FOLD.from + 1; station < FOLD.to; station += 4) {
      const { base } = foldContact(track, station, -3), { point } = foldStreetFrame(track, station, -3, progress);
      body.position.set(base.x, 0, base.z);
      ground.position.set(base.x, 0, base.z);
      foldMotor.place(track, station, -3, body, ground, progress);
      assert.ok(ground.position.distanceTo(point) < 1e-5);
    }
  }
});

test('opposite traffic cannot take a flat shortcut through a lifted ramp or use both passes of an overlapping lane', () => {
  for (let progress: number = FOLD.sweep[0]; progress <= FOLD.open[1]; progress++) {
    for (let exit: number = FOLD.to; exit <= FOLD.recover; exit++) {
      const along = lowerStation(exit);
      if (along <= FOLD.from) assert.notEqual(foldMotor.visible(exit, progress), foldMotor.visible(along, progress));
      else if (along <= FOLD.from + CROSSING.length && foldMotor.visible(exit, progress)) {
        assert.ok(progress > FOLD.open[0] && foldCross(FOLD.from, progress).y > 5);
      }
    }
    if (progress > FOLD.close[0]) assert.ok(!foldMotor.visible(FOLD.lower - 1, progress));
    for (let distance = -24; distance <= 24; distance++) assert.ok(foldMotor.visible(progress + distance, progress));
  }
  for (let exit: number = FOLD.to; exit <= FOLD.recover; exit++) assert.ok(foldMotor.visible(exit, FOLD.to));
});

test('an inverted tailpipe stays on its own side of the car and below the asphalt', () => {
  const lateral = ROAD_TRAFFIC.lane, { base } = foldContact(track, above, lateral);
  const body = new THREE.Group(), tip = [0.8, 0.45, -2] as const, offered: THREE.Vector3[] = [];
  body.position.set(base.x, 0, base.z);
  body.rotation.y = Math.atan2(base.tx, base.tz);
  foldMotor.place(track, above, lateral, body, { quaternion: body.quaternion.clone() });
  foldMotor.exhaust((_, pose, origin) => {
    assert.deepEqual(origin, [0, 0, 0]);
    offered.push(new THREE.Vector3(pose.x, pose.y, pose.z));
  }, body, body, 30, tip);
  const [out] = offered;
  assert.ok(out && Math.abs(out.y - (CROSSING.height - tip[1])) < 1e-6);
  assert.ok(out.distanceTo(body.localToWorld(new THREE.Vector3(...tip))) < 1e-6);
});

test('flat decals fade before their far end leaves the level road and recover over the inverted straight', () => {
  const reach = 18;
  for (const [from, to] of [FOLD.entry, FOLD.exit]) {
    for (let at = from - reach; at <= to + reach; at++) assert.equal(foldMotor.decal(at, reach), 0);
    for (const at of [from - reach - 5, to + reach + 5]) assert.ok(foldMotor.decal(at, reach) > 0 && foldMotor.decal(at, reach) < 1);
  }
  for (const at of [0, above, track.length]) assert.equal(foldMotor.decal(at, reach), 1);
});
