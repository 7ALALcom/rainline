import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { litVoyageCraft } from './field-light.ts';
import { CAUSTIC_NET, clearHull, projectOnHull } from './sea-optics.ts';
import { loadSea } from './sea-water.ts';
import { createVoyageUniforms } from './voyage-light.ts';

test('submarine and reef use the same projected light with the current sea texture', async () => {
  const uniforms: Record<string, THREE.IUniform<unknown>> = {};
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms, vertexShader, fragmentShader };
  const hull = litVoyageCraft(new THREE.MeshStandardMaterial());
  Reflect.apply(hull.onBeforeCompile, hull, [shader, null]);
  const sea = await loadSea({ picture: async () => new THREE.Texture(), uniforms: createVoyageUniforms(), light: false });
  assert.ok(sea.glsl.includes(CAUSTIC_NET) && shader.fragmentShader.includes(CAUSTIC_NET));
  assert.equal(uniforms.tCaustics?.value, null);
  const light = sea.water.tCaustics.value;
  projectOnHull(light, 12.7, 0.84);
  clearHull(new THREE.Texture());
  assert.equal(uniforms.tCaustics?.value, light);
  assert.equal(uniforms.uVoyageTime?.value, 12.7);
  assert.equal(uniforms.uHullLight?.value, 0.84);
  clearHull(light);
  assert.equal(uniforms.tCaustics?.value, null);
  assert.equal(uniforms.uHullLight?.value, 0);
});
