import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST, STATION } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { frameAlong, buildTrack } from '../../../sim/track.ts';
import type { LandmarkView } from './landmarks.ts';
import { PLATE_DUST, platesGone } from './plate-dust.ts';
import { buildPlateRumble, PLATE_RUMBLE } from './plate-rumble.ts';

const track = buildTrack(MIRAGE_COAST), eye = new THREE.Vector3(), dt = 1 / 60;
const view = (station: number, speed: number): LandmarkView => ({ dt, lap: 1, station, speed, night: 0, dusk: 1, shelter: 0, yaw: 0, eye, car: eye });
const drive = (from: number, to: number, speed: number, rumble = buildPlateRumble({ track })): { readonly rumble: ReturnType<typeof buildPlateRumble>; readonly shaken: readonly number[] } => {
  const shaken: number[] = [];
  for (let station = from; station < to; station += speed * dt) {
    rumble.update(view(station, speed));
    if ((rumble.rumble ?? 0) > 0) shaken.push(station);
  }
  return { rumble, shaken };
};

test('the breaking road is heard once on every pass, at the pace of the car', () => {
  const { rumble } = drive(STATION.tunnelFrom, STATION.plateTo, 52), [voice] = rumble.voices ?? [];
  assert.ok(voice);
  assert.deepEqual([voice.takes, voice.rate], [1, 1]);
  drive(STATION.tunnelFrom, STATION.plateTo, 20, rumble);
  assert.deepEqual([voice.takes, voice.rate], [2, PLATE_RUMBLE.rate[0]]);
  drive(STATION.tunnelFrom, STATION.plateTo, 90, rumble);
  assert.deepEqual([voice.takes, voice.rate], [3, PLATE_RUMBLE.rate[1]]);
});

test('a start in the middle of the wave or behind it stays quiet', () => {
  for (const from of [PLATE_WAVE.trigger + 30, STATION.plateFrom, STATION.shoreFrom]) assert.equal(drive(from, from + 60, 52).rumble.voices?.[0]?.takes, 0, String(from));
});

test('the ground trembles while slabs are in the air, a little more towards the end, and never as hard as a crash', () => {
  const { shaken, rumble } = drive(STATION.tunnelFrom, STATION.shoreFrom, PLATE_DUST.pace);
  assert.ok(shaken.length > 60 && shaken.every((station) => platesGone(station) > 0 && platesGone(station) < 1) && rumble.rumble === 0);
  const levels = shaken.map((station) => {
    rumble.update(view(station, PLATE_DUST.pace));
    return rumble.rumble ?? 0;
  });
  const peak = Math.max(...levels);
  assert.ok(peak < 0.45 && peak > 0.2 && platesGone(shaken[levels.indexOf(peak)] ?? 0) > 0.5);
});

test('it comes from the slabs in front of the tunnel, which move last', () => {
  const [voice] = buildPlateRumble({ track }).voices ?? [], { x, z } = frameAlong(track, PLATE_RUMBLE.heard, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  assert.ok(voice && Math.hypot(voice.place.x - x, voice.place.z - z) < track.spacing + 0.5);
  assert.ok(PLATE_RUMBLE.heard > STATION.plateFrom && PLATE_RUMBLE.heard < STATION.plateFrom + 40);
});
