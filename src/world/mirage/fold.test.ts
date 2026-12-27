import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FOLD, foldAngle, foldLamps } from '../../../sim/mirage/fold.ts';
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
  const width = (street: number) => street === FOLD.streets[2] ? FOLD.boulevard.edge : STREET.edge;
  for (const site of foldLamps()) {
    const edge = (site.station - FOLD.from) % FOLD.crossing;
    assert.ok(Math.min(edge, FOLD.crossing - edge) > STREET.stop);
    assert.ok(FOLD.streets.every((street) => Math.abs(street - site.across) > width(street)));
    const light = new THREE.Vector3().setFromMatrixPosition(glass);
    assert.ok(FOLD.streets.some((street) => Math.abs(street - site.across - light.z * site.facing) <= width(street) + 1e-6));
    for (const station of [780, 852, 1000, 1218]) {
      const lamp = foldMatrix(track, site, foldAngle(station, site.station));
      for (const part of [stem, glass]) {
        size.setFromMatrixScale(lamp.clone().multiply(part));
        const width = Math.min(size.x, size.y, size.z);
        assert.ok(width > SLIM.goneMetres);
        assert.ok(pixelsAcross(width, 100, CHASE_VIEW.widestFovDegrees, NATIVE_HEIGHT_PIXELS) > 1);
      }
    }
  }
});
