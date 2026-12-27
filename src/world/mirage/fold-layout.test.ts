import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, foldLots, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { FOLD_LOT, foldMatrix } from './fold-layout.ts';

const track = buildTrack(MIRAGE_COAST), lots = foldLots();
const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;

test('two rows on each side rise well clear of the lower city, monorail and traffic', () => {
  assert.deepEqual(new Set(lots.map((lot) => lot.across)), new Set(BLOCKS.rows.flatMap((row) => [row, -row])));
  const corner = new THREE.Vector3();
  for (let s: number = FOLD.sweep[0]; s <= FOLD.release[1]; s += 3) for (const lot of lots) {
    const pose = foldMatrix(track, lot, s), { point, right } = foldStreetFrame(track, lot.station, 0, s);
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
      assert.ok(pose.determinant() > 0 && pose.determinant() < 1 + 1e-6);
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

test('the shoulder withdraws beneath its buildings and lamps during the initial rise and final sink', () => {
  const sites = [...foldLamps(), ...lots];
  for (const [from, to] of [FOLD.rise, FOLD.sink]) for (let progress: number = from; progress <= to; progress++) {
    for (const site of sites) {
      const pose = foldMatrix(track, site, progress);
      if (pose.determinant() === 0) continue;
      const { point } = foldStreetFrame(track, site.station, 0, progress);
      assert.ok(foldWidth(site.across, point.y + foldLift(progress)) > Math.abs(site.across));
    }
  }
});
