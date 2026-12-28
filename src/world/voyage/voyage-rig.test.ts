import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createWays } from '../../../sim/mirage/sky-way.ts';
import { freshFrame, halfOf } from '../../../sim/mirage/voyage-path.ts';
import { createVoyageWay } from '../../../sim/mirage/voyage-way.ts';
import { VOYAGE } from '../../../sim/mirage/voyage.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { createVoyageRig, VOYAGE_RIG, voyageTransform } from './voyage-rig.ts';

const main = buildTrack(MIRAGE_COAST), way = createVoyageWay(main, createWays(main).sky);

test('the elevated chase clears the wall at full lock and keeps the same focus through the turn', () => {
  const rig = createVoyageRig(), camera = new THREE.PerspectiveCamera(), centre = new THREE.Vector3(), leg = freshFrame();
  for (const v of [720, 860, 1300, 1810, 2330]) {
    const at = VOYAGE.dives + v, flat = frameAlong(way.track, at, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
    rig.prepare(way, at + 8);
    centre.fromArray(way.path.frame(v, halfOf(v), leg).point);
    for (const side of [-10, 10]) {
      camera.position.set(flat.x + flat.nx * side, way.path.floor(v) + 5, flat.z + flat.nz * side);
      camera.lookAt(flat.x + flat.tx * 11, way.path.floor(v), flat.z + flat.tz * 11);
      const focus = camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(VOYAGE_RIG.focus).add(camera.position);
      focus.applyMatrix4(voyageTransform(way, at, halfOf(v), new THREE.Matrix4()));
      rig.align(camera);
      assert.ok(centre.distanceTo(camera.position) < (v > VOYAGE.centre ? 10.1 : 5.8));
      assert.ok(camera.getWorldDirection(new THREE.Vector3()).dot(focus.sub(camera.position).normalize()) > 0.999);
    }
  }
});
