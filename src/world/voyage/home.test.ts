import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { smoothAt, voyageRoom } from '../../../sim/mirage/voyage.ts';
import { buildTrack } from '../../../sim/track.ts';
import { homePuffs } from './home-clouds.ts';
import { HOME, homeCover } from './home.ts';
import { basisAt, freshBasis } from './realm.ts';
import { billowPuffs } from './space-billows.ts';
import type { CloudPuff } from './space-sixway.ts';

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const { path } = trip, basis = freshBasis();

const beside = (puffs: readonly CloudPuff[], from: number, to: number): number => {
  const at = new THREE.Vector3();
  let least = Infinity;
  for (let v = from; v <= to; v += 2) {
    const { point } = basisAt(path, v, 'home', basis), room = voyageRoom(v);
    for (const { at: spot, size } of puffs) least = Math.min(least, at.set(...spot).distanceTo(point) - size * 0.4 - room);
  }
  return least;
};

test('the cloud opens from the middle and is gone soon after the coast shows', () => {
  assert.equal(homeCover(4440), 1);
  assert.equal(homeCover(4556), 0);
  for (let v = 4441; v <= 4560; v++) assert.ok(homeCover(v) <= homeCover(v - 1) + 1e-9 && smoothAt(HOME.hole, v) >= smoothAt(HOME.hole, v - 1) - 1e-9);
  assert.ok(smoothAt(HOME.hole, 4476) > 5);
});

test('no cloud beside the way fills the room the craft can steer through', () => {
  const home = beside(homePuffs(path, false), 4500, 5200), climb = beside(billowPuffs(path, false), 2740, 2905);
  assert.ok(home > 2, `a cloud at home comes ${home.toFixed(1)} m near`);
  assert.ok(climb > 2, `a cloud on the way up comes ${climb.toFixed(1)} m near`);
  assert.ok(homePuffs(path, true).length < homePuffs(path, false).length * 0.6 && billowPuffs(path, true).length < billowPuffs(path, false).length * 0.7);
});
