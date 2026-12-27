import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BARE, coat, createCoatUniforms } from '../car-coat.ts';
import { streetFragment } from '../street-car.ts';
import { createMirageUniforms, lampLit } from './finish.ts';
import { carFoldLight, FOLD_FIELD, foldLightShare, loadFoldLight, readFoldLight } from './fold-light.ts';

function sample(width = 2): ArrayBuffer {
  const { header, mark, channels, height } = FOLD_FIELD;
  const bytes = new ArrayBuffer(header + width * height * 2 * channels * Uint16Array.BYTES_PER_ELEMENT), view = new DataView(bytes);
  [mark, width, height, 2].forEach((n, i) => view.setUint32(i * 4, n, true));
  [-10, 0.25, 120].forEach((n, i) => view.setFloat32(16 + i * 4, n, true));
  return bytes;
}

test('the folded light field uses two vertically stacked linear half-float grids and rejects damaged parcels', () => {
  const bytes = sample(), { texture, origin } = readFoldLight(bytes);
  assert.deepEqual(origin.toArray(), [-10, 0.25, 120]);
  assert.deepEqual([texture.image.width, texture.image.height, texture.image.depth], [2, FOLD_FIELD.height * 2, 2]);
  assert.equal(texture.type, THREE.HalfFloatType);
  assert.equal(texture.colorSpace, THREE.NoColorSpace);
  assert.equal(texture.minFilter, THREE.LinearFilter);
  assert.equal(texture.magFilter, THREE.LinearFilter);
  assert.throws(() => readFoldLight(sample(FOLD_FIELD.maxSize + 1)));
  assert.throws(() => readFoldLight(bytes.slice(1)));
  assert.throws(() => readFoldLight(bytes.slice(0, bytes.byteLength - 2)));
  new DataView(bytes).setFloat32(16, Number.NaN, true);
  assert.throws(() => readFoldLight(bytes));
});

test('station and night control the folded bounce on both the car and district, including a reverse pass or reset', async () => {
  const district = createMirageUniforms(), field = loadFoldLight(district, async () => sample());
  const station = FOLD.entry[1];
  await field.loaded;
  field.update(0, station, 1);
  assert.equal(district.uFoldLight.value, 0);
  field.update(FOLD_FIELD.ease / 2, station, 1);
  assert.equal(district.uFoldLight.value, 0.5);
  for (const [at, night, expected] of [[station, 1, 1], [station, 0.5, 0.5], [0, 1, 0], [station, 1, 1], [FOLD.sink[1], 1, 0], [station, 0, 0]] as const) {
    field.update(1, at, night);
    assert.equal(carFoldLight.tFoldLight.value, district.tFoldLight.value);
    assert.equal(carFoldLight.uFoldLight.value, expected);
    assert.equal(district.uFoldLight.value, expected);
  }
  const before = (FOLD.sweep[0] + FOLD.sweep[1]) / 2, after = (FOLD.to + FOLD.sink[0]) / 2;
  for (const at of [before, after]) assert.ok(foldLightShare(at) > 0 && foldLightShare(at) < 1);
  for (const at of [FOLD.from, FOLD.closed, FOLD.to]) assert.equal(foldLightShare(at), 1);
  field.dispose();
  assert.equal(district.tFoldLight.value, null);
  assert.equal(carFoldLight.tFoldLight.value, null);
  assert.equal(carFoldLight.uFoldLight.value, 0);
});

test('a completed load cannot attach to a disposed venue', async () => {
  const district = createMirageUniforms(), field = loadFoldLight(district, async () => sample());
  field.dispose();
  await field.loaded;
  assert.equal(district.tFoldLight.value, null);
});

test('cars reconstruct world points in either camera and the road uses its own world coordinates', () => {
  const shared = createMirageUniforms();
  const compile = (material: THREE.MeshStandardMaterial) => {
    const uniforms: Record<string, THREE.IUniform> = {}, { vertexShader, fragmentShader } = THREE.ShaderLib.physical;
    const shader = { uniforms, vertexShader, fragmentShader };
    Reflect.apply(material.onBeforeCompile, material, [shader, null]);
    return shader;
  };
  const paint = new THREE.MeshPhysicalMaterial();
  coat(paint, createCoatUniforms(), BARE);
  const car = compile(paint), road = compile(lampLit(new THREE.MeshStandardMaterial(), shared, 'fold-road', [0, 1], [1, 1, 1]));
  assert.equal(car.uniforms.tFoldLight, carFoldLight.tFoldLight);
  assert.equal(road.uniforms.tFoldLight, shared.tFoldLight);
  assert.ok(road.fragmentShader.includes('foldBounce(vMirage, foldNormal)'));
  for (const fragment of [car.fragmentShader, streetFragment(THREE.ShaderLib.physical.fragmentShader, 'Body')]) {
    assert.ok(fragment.includes('foldBounce(cameraPosition - vViewPosition * mat3(viewMatrix), foldNormal)'));
    assert.ok(fragment.includes('normal * mat3(viewMatrix)'));
    assert.ok(fragment.indexOf('foldGlow.rgb * PI') < fragment.indexOf('#include <lights_fragment_end>'));
  }
});
