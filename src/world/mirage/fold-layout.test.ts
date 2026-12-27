import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD, foldAngle, foldLamps, foldLift, foldLots, foldSection } from '../../../sim/mirage/fold.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { FOLD_LOT, foldMatrix } from './fold-layout.ts';

const track = buildTrack(MIRAGE_COAST), lots = foldLots();
const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;

test('even while rising and sinking the houses and lamps clear a ten metre tall roadway by at least six metres', () => {
  const fixtures = [
    { sites: lots, height: top, depth: halfDepth },
    { sites: foldLamps(), height: FOLD.lamp.height + 0.2, depth: FOLD.lamp.reach + 0.4 },
  ];
  for (let s: number = FOLD.rise[0]; s <= FOLD.sink[1]; s++) {
    for (const { sites, height, depth } of fixtures) for (const { across, station } of sites) {
      const { lateral, y, tilt } = foldSection(across, foldAngle(s, station));
      const inside = lateral + height * Math.sin(tilt) + depth * Math.abs(Math.cos(tilt));
      const low = y + foldLift(s) + Math.min(0, height * Math.cos(tilt)) - depth * Math.sin(tilt);
      assert.ok(inside < -15.5 - 6 || low > 10 + 6, `station ${s}, site ${station}, offset ${across}`);
    }
  }
});

test('even on the inside of the bend each roof and foundation stays between the two ends of its plot as the street turns', () => {
  const corner = new THREE.Vector3();
  for (const site of lots) {
    const row = FOLD.lots.find(({ across }) => across === site.across);
    assert.ok(row);
    for (const side of [-1, 1]) {
      const edge = frameAlong(track, site.station + side * row.step / 2, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
      for (let station: number = FOLD.sweep[0]; station <= FOLD.sweep[1] + FOLD.lag; station += 5) {
        const pose = foldMatrix(track, site, foldAngle(station, site.station));
        for (const y of [foundation, top]) for (const z of [-halfDepth, halfDepth]) {
          corner.set(side * site.facing * halfWidth, y, z).applyMatrix4(pose);
          const room = side * ((edge.x - corner.x) * edge.tx + (edge.z - corner.z) * edge.tz);
          assert.ok(room >= gap - 1e-6, `${site.station} at ${station} left ${room.toFixed(3)} metres`);
        }
      }
    }
  }
});

test('lamps retain their dimensions throughout the fold and all houses regain their full baked frontage', () => {
  for (const site of foldLamps()) assert.ok(Math.abs(foldMatrix(track, site, FOLD.upright).determinant() - 1) < 1e-6);
  for (const site of lots) {
    const upright = foldMatrix(track, site, FOLD.upright).determinant();
    assert.ok(upright > 0.7 && upright < 1 + 1e-6);
    assert.ok(Math.abs(foldMatrix(track, site).determinant() - 1) < 1e-6);
  }
});
