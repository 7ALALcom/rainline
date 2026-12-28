import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { foldContact } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { PlanarReflection } from '../../render/reflection.ts';
import { createWarmUp } from '../../render/warm-up.ts';
import type { RoadRush } from '../road-material.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFoldDeck, paveBeforeGrid } from './fold-paving.ts';
import { buildFoldStreet } from './fold-street.ts';
import type { LandmarkSite, LandmarkView } from './landmarks.ts';

test('the grid prepares the complete hidden road without a single background draw before the loop', async (t) => {
  t.mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (src: string) => ({ src }));
  const track = buildTrack(MIRAGE_COAST), drawn: string[] = [];
  const warm = createWarmUp({
    compile: () => Promise.resolve(),
    prime: (parts) => { drawn.push(...parts.map(({ name }) => name)); },
    rest: () => Promise.resolve(),
  });
  const rush: RoadRush = { uGrain: { value: 0 }, uSmear: { value: 0 }, uStreaks: { value: 1 }, uTail: { value: new THREE.Vector4() }, uTailGain: { value: 0 } };
  const stage = { settleIn: warm.settleIn, reflection: new PlanarReflection(), renderer: { capabilities: { getMaxAnisotropy: () => 16 } } } as unknown as LandmarkSite['stage'];
  const shared = createMirageUniforms(), deck = buildFoldDeck({ track, rush, shared, stage });
  const street = buildFoldStreet(track, shared, new THREE.Texture()), pave = paveBeforeGrid(stage, street.mesh);
  const scene = new THREE.Scene(), district = new THREE.Group();
  district.visible = false;
  district.add(street.mesh);
  scene.add(district, deck.group);
  const drive = (station: number) => {
    pave();
    deck.update({ station } as LandmarkView);
  };
  drive(0);
  assert.equal(deck.group.visible, false);
  const opening = warm.prepare(scene);
  warm.open();
  await opening;
  assert.deepEqual(drawn.sort(), ['fold-barrier', 'fold-deck', 'fold-street']);
  const [road] = deck.group.children;
  assert.ok(road instanceof THREE.Mesh);
  const ray = new THREE.Raycaster(), point = new THREE.Vector3(), up = new THREE.Vector3();
  assert.ok(street.mesh.layers.test(ray.layers));
  for (let station: number = FOLD.from; station <= FOLD.to; station++) {
    drive(station);
    deck.group.updateMatrixWorld();
    assert.ok(deck.group.visible && deck.group.children.every((mesh) => mesh.layers.test(ray.layers)));
    const { point: foot, normal } = foldContact(track, station, Math.sin(station) * 7);
    ray.set(point.copy(foot).addScaledVector(normal, 1), up.copy(normal).negate());
    ray.far = 1.05;
    const [hit] = ray.intersectObject(road);
    if (station !== FOLD.from && station !== FOLD.to) assert.ok(hit && Math.abs(hit.distance - 1) < 0.01, String(station));
  }
  assert.equal(drawn.length, 3);
});
