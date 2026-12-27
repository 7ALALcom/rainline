import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, foldLots, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { FOLD_LOT, foldMatrix, foldVerge } from './fold-layout.ts';

const track = buildTrack(MIRAGE_COAST), lots = foldLots();
const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;

test('two rows on each side rise well clear of the lower city, monorail and traffic', () => {
  assert.deepEqual(new Set(lots.map((lot) => lot.across)), new Set(BLOCKS.rows.flatMap((row) => [row, -row])));
  const corner = new THREE.Vector3();
  for (let s: number = FOLD.sweep[0]; s <= FOLD.release[1]; s += 3) for (const lot of lots) {
    const pose = foldMatrix(track, lot, s), { point, right } = foldStreetFrame(track, lot.station, 0, s);
    if (!pose.determinant()) {
      assert.ok(s < FOLD.sweep[1]);
      continue;
    }
    for (const x of [-halfWidth, halfWidth]) for (const y of [foundation, top]) for (const z of [-halfDepth, halfDepth]) {
      corner.set(x, y, z).applyMatrix4(pose);
      const offset = Math.abs((corner.x - point.x) * right.x + (corner.z - point.z) * right.z);
      assert.ok(offset > WIDTH.wall && offset < BLOCKS.width);
      assert.ok(corner.y > (lot.across > 0 ? 42 : 14), `progress ${s}, lot ${lot.station} at ${lot.across}, y=${corner.y}`);
    }
  }
});

test('adjacent roofs and foundations stay in their own plots even inside the two curling ends', () => {
  const corner = new THREE.Vector3();
  for (const site of lots) {
    const { plot } = site;
    assert.ok(plot);
    for (let progress: number = FOLD.sweep[0]; progress <= FOLD.release[1]; progress += 3) {
      const pose = foldMatrix(track, site, progress);
      assert.ok(pose.determinant() >= 0 && pose.determinant() < 1 + 1e-6);
      if (progress >= FOLD.sweep[1]) assert.ok(pose.determinant() > 0);
      for (const direction of [-1, 1]) {
        const boundary = foldAt(plot[direction < 0 ? 0 : 1]);
        const { point, forward } = foldStreetFrame(track, boundary, site.across, progress);
        for (const x of [-halfWidth, halfWidth]) for (const y of [foundation, top]) for (const z of [-halfDepth, halfDepth]) {
          corner.set(x, y, z).applyMatrix4(pose);
          const room = direction * ((point.x - corner.x) * forward.x + (point.y - corner.y) * forward.y + (point.z - corner.z) * forward.z);
          assert.ok(room >= gap - 1e-6, `lot ${site.station} at ${progress} left ${room.toFixed(3)} metres`);
        }
      }
    }
  }
});

test('the street opens beneath each building and lamp as it turns, then withdraws during the final sink', () => {
  const sites = [...foldLamps(), ...lots];
  for (const site of sites) {
    const size = new THREE.Vector3();
    let growing = false, complete = false, previous = 0;
    for (let progress: number = FOLD.sweep[0]; progress <= FOLD.sweep[1]; progress += 0.25) {
      const pose = foldMatrix(track, site, progress);
      const { point, normal, forward } = foldStreetFrame(track, site.station, site.across, progress);
      const anchor = new THREE.Vector3().copy(point).addScaledVector(normal, BLOCKS.walk);
      assert.ok(new THREE.Vector3().setFromMatrixPosition(pose).distanceTo(anchor) < 1e-8);
      const { x, z } = size.setFromMatrixScale(pose);
      assert.ok(z >= previous - 1e-6 && z - previous < 0.04);
      previous = z;
      if (progress === FOLD.sweep[0]) assert.equal(z, 0);
      if (z === 0) {
        assert.ok(!complete && !growing);
        continue;
      }
      const base = point.y - x * Math.abs(forward.y) * (site.plot ? halfWidth : 0.135);
      const edge = Math.abs(site.across) + z * (site.plot ? halfDepth : 0.135);
      assert.ok(edge < foldVerge(site.across, base, progress), JSON.stringify({ site, edge, base, progress }));
      if (z < 0.999) growing = true;
      if (z > 0.99999) complete = true;
    }
    assert.ok(complete && growing && previous > 0.99999, JSON.stringify({ site, complete, growing }));
    for (let progress: number = FOLD.sink[0]; progress <= FOLD.sink[1]; progress++) {
      const pose = foldMatrix(track, site, progress);
      if (pose.determinant() === 0) continue;
      const { point } = foldStreetFrame(track, site.station, 0, progress);
      assert.ok(foldWidth(site.across, point.y + foldLift(progress)) > Math.abs(site.across));
    }
  }
});
