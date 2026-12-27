import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldLength } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createLampHeads, LAMP_HEADS, LAMP_ROW, LAMPLIGHT, LAMPLIGHT_PARS, lampRow, lampShare } from './fold-lamplight.ts';
import { foldPresence, foldSideFrame } from './fold-layout.ts';

const track = buildTrack(MIRAGE_COAST);

test('the lamps stand in driving order on both kerbs, each at the row the shader works out from the metres', () => {
  assert.equal(LAMP_HEADS.length, LAMP_ROW * 2);
  LAMP_HEADS.forEach(({ station, across }, i) => {
    assert.ok(Math.abs(lampRow(foldLength(station)) - i % LAMP_ROW) < 0.1, `${station}: ${lampRow(foldLength(station))}`);
    assert.equal(Math.sign(across), i < LAMP_ROW ? -1 : 1);
  });
  assert.ok(LAMPLIGHT_PARS.includes(`uniform vec4 uFoldLamps[${LAMP_HEADS.length}];`));
});

test('every lamp shines from its lens over the road, wherever the curl has got to', () => {
  const { heads, place } = createLampHeads(track), { height, offset, reach } = BLOCKS.lamp, spot = new THREE.Vector3();
  for (const progress of [600, FOLD.sweep[0], 705, 760, FOLD.closed, 980, FOLD.release[1], 1130]) {
    place(progress);
    let lit = 0;
    LAMP_HEADS.forEach((site, i) => {
      const { station, across } = site, head = heads[i], { point, right, normal } = foldSideFrame(track, station, across, progress);
      assert.ok(head && Math.abs(head.w - foldPresence(progress)) < 1e-6, 'lamp strength follows the whole district');
      if (head.w < 0.999) return;
      lit++;
      spot.set(head.x - point.x, head.y - foldLift(progress) - point.y, head.z - point.z);
      assert.ok(Math.abs(spot.dot(normal as THREE.Vector3) - BLOCKS.walk - height + LAMPLIGHT.inside) < 1e-3, `${spot.dot(normal as THREE.Vector3)}`);
      assert.ok(Math.abs(spot.dot(right as THREE.Vector3) + Math.sign(across) * reach) < 1e-3);
      assert.equal(Math.abs(across), offset);
    });
    assert.equal(lit, foldPresence(progress) >= 0.999 ? LAMP_ROW * 2 : 0);
  }
});

test('a lamp comes into view and leaves it by degrees, so no line is drawn across the road', () => {
  assert.equal(lampShare(-1), 0);
  assert.equal(lampShare(LAMPLIGHT.window - 1), 0);
  let seen = 0;
  for (let metres = 0; metres < CROSSING.length; metres += 0.25) {
    const row = lampRow(metres);
    for (let k = 0; k < LAMPLIGHT.window; k++) {
      const away = Math.floor(row) + k - row, next = lampShare(away - 0.25 / 20);
      seen = Math.max(seen, lampShare(away));
      assert.ok(Math.abs(next - lampShare(away)) < 0.05);
    }
  }
  assert.equal(seen, 1);
});
