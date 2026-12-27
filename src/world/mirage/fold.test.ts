import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps } from '../../../sim/mirage/fold-blocks.ts';
import { foldLength } from '../../../sim/mirage/fold-ride.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { CHASE_VIEW, NATIVE_HEIGHT_PIXELS, pixelsAcross } from '../../render/pixel-footprint.ts';
import { SLIM } from './finish.ts';
import { foldMatrix } from './fold-layout.ts';
import { STREET } from './fold-street.ts';
import { streetlight } from './fold.ts';

test('lamp poles stay on the pavement with lenses over the lanes, clear of every crossing', () => {
  const track = buildTrack(MIRAGE_COAST), { frame, glass } = streetlight();
  const stem = frame[1], size = new THREE.Vector3();
  assert.ok(stem);
  for (const site of foldLamps()) {
    const at = foldLength(site.station);
    assert.ok(BLOCKS.crossings.every((crossing) => Math.abs(at - crossing) > STREET.stop));
    assert.ok(Math.abs(Math.abs(site.across) - BLOCKS.side) > STREET.edge);
    const light = new THREE.Vector3().setFromMatrixPosition(glass);
    const tip = Math.abs(site.across - light.z * site.facing);
    assert.ok(tip < STREET.join || Math.abs(tip - BLOCKS.side) <= STREET.edge);
    const flat = foldMatrix(track, site, FOLD.sweep[0]);
    assert.ok(flat.determinant() === 0);
    for (const station of [(FOLD.sweep[0] + FOLD.sweep[1]) / 2, 852, FOLD.closed, 1000, FOLD.release[1]]) {
      const lamp = foldMatrix(track, site, station);
      for (const part of [stem, glass]) {
        size.setFromMatrixScale(lamp.clone().multiply(part));
        const width = Math.min(size.x, size.y, size.z);
        assert.ok(width > SLIM.goneMetres);
        assert.ok(pixelsAcross(width, 100, CHASE_VIEW.widestFovDegrees, NATIVE_HEIGHT_PIXELS) > 1);
      }
    }
  }
});
