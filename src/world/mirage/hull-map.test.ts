import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { readModel } from '../../render/models.ts';
import { planFleet } from './anchorages.ts';
import { boatMatrix, FLEET, RIG } from './fleet.ts';
import { HULL_MAP, hullAway, hullMap, HULLS, type Ring } from './hull-map.ts';
import type { LandNote } from './land.ts';
import { shapeOf } from './landmark-skin.ts';
import { openPack } from './pack.ts';

await MeshoptDecoder.ready;

const bytes = (path: string): ArrayBuffer => new Uint8Array(readFileSync(path)).buffer;
const shore = new Uint8Array(openPack<LandNote>(bytes('public/mirage/coast/land.bin'), MeshoptDecoder).part('shore'));
const { scene } = await readModel(bytes('public/mirage/landmarks/fishing-boat.glb'), ''), shape = shapeOf({ root: scene, pictures: {} }, FLEET.part), fleet = planFleet(buildTrack(MIRAGE_COAST), shore);

test('the map of the hulls tells how far the next boat is, from every side', () => {
  const { pixels, at: [x0, z0, half] } = hullMap(fleet), step = half * 2 / HULL_MAP.size, place = new THREE.Vector3(), slack = step + (HULL_MAP.reach + HULL_MAP.inset) / 255;
  const read = (x: number, z: number): number => (pixels[Math.floor((z - z0 + half) / step) * HULL_MAP.size + Math.floor((x - x0 + half) / step)] ?? 255) / 255 * (HULL_MAP.reach + HULL_MAP.inset) - HULL_MAP.inset;
  for (const boat of fleet) {
    const matrix = boatMatrix(boat);
    place.set(0, 0, -0.5).applyMatrix4(matrix);
    assert.ok(read(place.x, place.z) < 0);
  }
  const frames = fleet.map((boat) => ({ boat, inverse: boatMatrix(boat).invert() })), nearest = (x: number, z: number): number => Math.min(...frames.map(({ boat: { kind, size }, inverse }) => {
    const local = new THREE.Vector3(x, 0, z).applyMatrix4(inverse);
    return hullAway(local.x, local.z, kind) * size;
  }));
  for (const boat of fleet.filter(({ moored }) => !moored)) for (const [across, along] of [[3.4, -1], [-3.4, 1], [0, 7], [0.6, -8]] as const) {
    place.set(across, 0, along).applyMatrix4(boatMatrix(boat));
    assert.ok(Math.abs(read(place.x, place.z) - Math.max(nearest(place.x, place.z), -HULL_MAP.inset)) < slack, `${boat.kind} ${across} ${along}: ${read(place.x, place.z)} ${nearest(place.x, place.z)}`);
  }
  assert.ok([0, HULL_MAP.size - 1, pixels.length - 1].every((i) => pixels[i] === 255));
});

test('the outline of the hull is as wide as the model at the water', () => {
  assert.ok(hullAway(0, 0) < -1.5 && hullAway(3, 0) > 1 && hullAway(0, 6) > 1 && hullAway(0, -6) > 0.8);
  const position = shape.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(position.getX(i)), y = position.getY(i), z = position.getZ(i);
    if (y > 0 && y < 0.05 && x < RIG.skin.half) assert.ok(Math.abs(hullAway(x, z)) < 0.12, `${x} ${z}: ${hullAway(x, z)}`);
  }
});

test('every kind of hull has its own outline: long ones reach further and the bow is sharp', () => {
  for (const kind of ['yacht', 'launch', 'dinghy'] as const) {
    const rows = HULLS[kind], stern = rows[0]?.[0] ?? 0, bow = rows.at(-1)?.[0] ?? 0;
    assert.ok(rows.every(([along], i) => i === 0 || along > (rows[i - 1]?.[0] ?? 0)));
    assert.ok(hullAway(0, 0, kind) < -0.5 && Math.abs(hullAway(0, bow + 2, kind) - 2) < 1e-6 && Math.abs(hullAway(0, stern - 2, kind) - 2) < 1e-6, kind);
    assert.ok(bow - stern < HULL_MAP.long * 2);
  }
  assert.ok(hullAway(1.74, 0, 'launch') < 0 && hullAway(1.74, 0, 'yacht') > 0);
});

test('walls lie in the same map as the hulls: their distance grows outside and turns negative inside', () => {
  const { reach, inset, size } = HULL_MAP, wall: Ring = [[-60, 40], [-20, 40], [-20, 52], [-30, 52], [-30, 70], [-60, 70]], { pixels, at: [x0, z0, half] } = hullMap(fleet, [wall]), step = half * 2 / size, slack = step * 0.75 + (reach + inset) / 255;
  const cell = (metres: number, middle: number): number => Math.floor((metres - middle + half) / step), read = (x: number, z: number): number => (pixels[cell(z, z0) * size + cell(x, x0)] ?? 255) / 255 * (reach + inset) - inset;
  const alone = hullMap(fleet).pixels, bare = (x: number, z: number): boolean => alone[cell(z, z0) * size + cell(x, x0)] === 255;
  const spots = [[-40, 37, 3], [-40, 30, 10], [-17, 46, 3], [-16, 37, 5], [-25, 55, 3], [-40, 45, -inset], [-58, 68, -inset], [-24, 46, -inset], [-90, 55, reach]] as const;
  assert.ok(spots.every(([x, z]) => bare(x, z)), 'a boat lies beside the wall of this test');
  for (const [x, z, away] of spots) assert.ok(Math.abs(read(x, z) - away) < slack, `${x}, ${z}: ${read(x, z).toFixed(2)} for ${away}`);
});

test('a map without walls is the map of the boats alone', () => {
  const alone = hullMap(fleet), far = hullMap(fleet, [[[9000, 9000], [9010, 9000], [9010, 9010]]]);
  assert.deepEqual(far.pixels, alone.pixels);
  assert.deepEqual(hullMap(fleet, []).at, alone.at);
});
