import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import * as THREE from 'three';
import { buildTrack } from '../../../sim/track.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { createWays } from '../../../sim/mirage/sky-way.ts';
import { createVoyageWay } from '../../../sim/mirage/voyage-way.ts';
import { freshLight, type RealmMaker } from './realm.ts';
import { EARTH_LOOK } from './voyage-looks.ts';
import { createVoyageWorld, type VoyageStage } from './voyage-world.ts';

const main = buildTrack(MIRAGE_COAST), trip = createVoyageWay(main, createWays(main).sky);

function fakeStage(forget: VoyageStage['forget'] = () => undefined): VoyageStage {
  return { renderer: {} as THREE.WebGLRenderer, camera: new THREE.PerspectiveCamera(), settleIn: () => Promise.resolve(), forget, hideFromAo: () => undefined, resetShutter: () => undefined };
}

test('a world that fails to load is taken apart and asked for only a few times', async () => {
  const told = mock.method(console, 'error', () => undefined);
  const forgotten: THREE.Object3D[] = [], groups: THREE.Object3D[] = [];
  let asked = 0, built = 0, freed = 0;
  const makes: RealmMaker = async function* () {
    built++;
    yield;
    const group = new THREE.Group();
    groups.push(group);
    return { group, light: freshLight(EARTH_LOOK), update: () => undefined, dispose: () => {
      assert.ok(forgotten.includes(group), 'a world leaves the line before its shapes are freed');
      freed++;
    } };
  };
  const fails = (): Promise<RealmMaker> => {
    asked++;
    return Promise.reject(new Error('no such picture'));
  };
  const world = createVoyageWorld(fakeStage((root) => { forgotten.push(root); }), { sea: () => Promise.resolve(makes), earth: fails, space: fails, home: fails }), alone = world.group.children.length;
  for (let frame = 0; frame < 20; frame++) await world.load(trip);
  assert.equal(asked, 3);
  assert.ok(built === 3 && freed === 3);
  assert.deepEqual(forgotten, groups);
  assert.equal(world.group.children.length, alone);
  assert.equal(world.ready, false);
  assert.equal(told.mock.callCount(), 3);
  told.mock.restore();
  world.dispose();
  assert.equal(forgotten.length, groups.length + 1);
});

test('a course that is left while the trip is still being prepared keeps nothing of it', async () => {
  const hidden: THREE.Object3D[] = [], ends: (() => void)[] = [];
  const stage: VoyageStage = { ...fakeStage(), settleIn: () => new Promise<void>((end) => { ends.push(end); }), hideFromAo: (object) => { hidden.push(object); } };
  const makes: RealmMaker = async function* () {
    yield;
    return { group: new THREE.Group(), light: freshLight(EARTH_LOOK), update: () => undefined, dispose: () => undefined };
  };
  const make = (): Promise<RealmMaker> => Promise.resolve(makes), world = createVoyageWorld(stage, { sea: make, earth: make, space: make, home: make }), loading = world.load(trip);
  while (ends.length < 5) await new Promise((resume) => { setTimeout(resume, 5); });
  world.dispose();
  for (const end of ends) end();
  await loading;
  assert.deepEqual([hidden, world.ready], [[], false]);
});
