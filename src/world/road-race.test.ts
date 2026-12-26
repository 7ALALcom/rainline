import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { HUMP } from '../../sim/mirage/hump.ts';
import { ROAD_TRAFFIC } from '../../sim/mirage/road-traffic.ts';
import { openScene } from '../hud/boot-flow.ts';
import { createWarmUp } from '../render/warm-up.ts';
import { addToGrid, firstRun, firstTraffic, ROAD_RACE, showRivalParticles, sprayOn } from './road-race.ts';

test('the menu opens with the choice of run only where rivals race, and never while filming', () => {
  assert.deepEqual([firstRun(ROAD_RACE.venue, false), firstRun(ROAD_RACE.venue, true), firstRun('city', false)], ['race', null, null]);
});

test('only a touch device throws fewer drops, every other screen gets all of them', () => {
  assert.deepEqual([sprayOn({ touch: false }), sprayOn({ touch: true })], [1, 0.5]);
});

test('from the grid the first car of the traffic stands behind the hill, further round the lap nothing changes', () => {
  for (const staged of [false, true]) assert.equal(firstTraffic(-13, staged) - 13, HUMP.to);
  assert.deepEqual([firstTraffic(1010, false), firstTraffic(1010, true)], [ROAD_TRAFFIC.firstSpawn, ROAD_TRAFFIC.stagedSpawn]);
});

test('opening prepares the placed cars and leaves hidden parts and spray for later', async () => {
  const primed: THREE.Object3D[] = [], scene = new THREE.Scene();
  const warm = createWarmUp({
    compile: async () => undefined,
    prime(parts) { primed.push(...parts); },
    rest: async () => undefined,
  });
  const stage = { scene, awake: false, settleIn: () => assert.fail('the opening already prepares the scene') };
  const spray = new THREE.Mesh(), effects = new THREE.Group().add(spray);
  const car = new THREE.Mesh(), folded = new THREE.Mesh(), grid = new THREE.Group().add(car, folded);
  effects.visible = false;
  await addToGrid(stage, effects);
  await openScene({
    place() { if (grid.parent === scene) folded.visible = false; },
    prepare: () => warm.prepare(scene),
    async arrived() {
      warm.open();
      await addToGrid(stage, grid);
    },
    passes: async () => undefined,
    async draw() {
      assert.deepEqual(primed, [car]);
      assert.deepEqual([car, folded, spray].map((part) => part.layers.mask), [1, 0, 0]);
    },
  });
  effects.visible = folded.visible = true;
  warm.catchUp();
  assert.deepEqual([folded.layers.mask, spray.layers.mask], [1, 1]);
});

test('switching to a race after opening waits for the whole grid at grid priority', async () => {
  const scene = new THREE.Scene(), grid = new THREE.Group();
  let release = (): void => undefined, ready = false;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const loading = addToGrid({
    scene, awake: true,
    settleIn(group, priority) {
      assert.equal(group, grid);
      assert.equal(group.parent, scene);
      assert.equal(priority, 'grid');
      return pending;
    },
  }, grid).then(() => { ready = true; });
  await Promise.resolve();
  assert.equal(ready, false);
  release();
  await loading;
  assert.equal(ready, true);
});

test('empty rival smoke and sparks stay out of the opening and appear on their first live frame', () => {
  const smoke = new THREE.Mesh(new THREE.InstancedBufferGeometry()), sparks = new THREE.Mesh(new THREE.InstancedBufferGeometry());
  const overlays = [smoke, sparks];
  smoke.geometry.instanceCount = sparks.geometry.instanceCount = 0;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [false, false]);
  smoke.geometry.instanceCount = 1;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [true, false]);
  smoke.geometry.instanceCount = 0;
  sparks.geometry.instanceCount = 1;
  showRivalParticles({ overlays });
  assert.deepEqual(overlays.map(({ visible }) => visible), [false, true]);
});
