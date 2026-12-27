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

function fakeStage(): VoyageStage {
  return { renderer: {} as THREE.WebGLRenderer, camera: new THREE.PerspectiveCamera(), settleIn: () => Promise.resolve(), hideFromAo: () => undefined, resetShutter: () => undefined };
}

test('a world that fails to load is taken apart and asked for only a few times', async () => {
  const told = mock.method(console, 'error', () => undefined);
  let asked = 0, built = 0, freed = 0;
  const makes: RealmMaker = async function* () {
    built++;
    yield;
    return { group: new THREE.Group(), light: freshLight(EARTH_LOOK), update: () => undefined, dispose: () => { freed++; } };
  };
  const fails = (): Promise<RealmMaker> => {
    asked++;
    return Promise.reject(new Error('no such picture'));
  };
  const world = createVoyageWorld(fakeStage(), { sea: () => Promise.resolve(makes), earth: fails, space: fails, home: fails }), alone = world.group.children.length;
  for (let frame = 0; frame < 20; frame++) await world.load(trip);
  assert.equal(asked, 3);
  assert.ok(built === 3 && freed === 3);
  assert.equal(world.group.children.length, alone);
  assert.equal(world.ready, false);
  assert.equal(told.mock.callCount(), 3);
  told.mock.restore();
});
