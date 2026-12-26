import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MASS, MASS_GLSL, openingTextures, settleSpikes } from './land.ts';
import { DAY } from './sky.ts';

test('materials can compile while pictures travel but drawing waits for each full upload', async () => {
  const images = new Map<string, THREE.Texture>();
  let arrive = (): void => undefined, upload = (): void => undefined;
  const loaded = new Promise<void>((resolve) => { arrive = resolve; });
  const sent = new Promise<void>((resolve) => { upload = resolve; });
  const batch = openingTextures((texture, url) => {
    images.set(url, texture);
    return url === 'grass' ? { loaded, sent: Promise.resolve() } : { loaded: Promise.resolve(), sent };
  });
  const map = await batch.read('grass', true, true), normal = await batch.read('rock', false, false);
  assert.equal(map, images.get('grass'));
  assert.equal(normal, images.get('rock'));
  assert.deepEqual([map.colorSpace, map.wrapS, map.flipY, map.anisotropy], [THREE.SRGBColorSpace, THREE.RepeatWrapping, false, 16]);
  assert.deepEqual([normal.colorSpace, normal.wrapT], [THREE.NoColorSpace, THREE.ClampToEdgeWrapping]);
  let drawn = false;
  const opening = batch.ready().then(() => { drawn = true; });
  arrive();
  await new Promise<void>((done) => { setImmediate(done); });
  assert.equal(drawn, false);
  upload();
  await opening;
  assert.equal(drawn, true);
});

test('a required picture that failed before the world was built still fails the opening', async () => {
  const batch = openingTextures(() => ({ loaded: Promise.reject(new Error('missing map')), sent: Promise.resolve() }));
  await batch.read('missing', true, true);
  await new Promise<void>((done) => { setImmediate(done); });
  await assert.rejects(batch.ready(), /missing map/);
});

const fan = (middle: number, rim: number): { positions: Float32Array; triangles: number[] } => ({
  positions: Float32Array.of(0, middle, 0, 2, rim, 0, 0, rim, 2, -2, rim, 0, 0, rim, -2),
  triangles: [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1],
});

test('a lone corner of the terrain that shoots into the sky is set back among its neighbours', () => {
  const { positions, triangles } = fan(297, -10);
  assert.equal(settleSpikes(positions, triangles), 1);
  assert.equal(positions[1], -10);
});

test('the shade on the cliffs falls the way the sun of the day throws it', () => {
  const [x, y, z] = DAY.sun, flat = Math.hypot(x, z), { across, along, lean } = MASS.thrown;
  assert.ok(Math.abs(along[0] - x / flat) < 0.002 && Math.abs(along[1] - z / flat) < 0.002 && Math.abs(lean - flat / y) < 0.005);
  assert.ok(Math.abs(across[0] * along[0] + across[1] * along[1]) < 0.001);
  assert.deepEqual(MASS_GLSL.match(/(?<![\w.])\d+(?![\w.])/g), null);
});

test('real peaks and cliffs keep their shape', () => {
  const { positions, triangles } = fan(21, 0), before = positions.slice();
  assert.equal(settleSpikes(positions, triangles), 0);
  assert.deepEqual(positions, before);
});
