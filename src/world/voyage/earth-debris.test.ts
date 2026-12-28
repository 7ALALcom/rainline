import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createDebris } from './earth-debris.ts';
import { createEarthUniforms } from './earth-glsl.ts';
import { createVoyageUniforms } from './voyage-light.ts';

test('sparks and fragments launch from the same moving cutter on a bend', () => {
  const shared = createEarthUniforms(createVoyageUniforms(), new THREE.Texture());
  const debris = createDebris(shared, false);
  const sparks = debris.group.getObjectByName('Sparks'), rocks = debris.group.getObjectByName('Rock chips');
  assert.ok(sparks instanceof THREE.Mesh && sparks.material instanceof THREE.ShaderMaterial);
  assert.ok(rocks instanceof THREE.Mesh && rocks.material instanceof THREE.MeshStandardMaterial);
  const uniforms: Record<string, THREE.IUniform<unknown>> = {};
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, shader = { uniforms, vertexShader, fragmentShader };
  Reflect.apply(rocks.material.onBeforeCompile, rocks.material, [shader, null]);
  shared.uDrill.value.set(1.8, 0.4, 5.1);
  debris.update(680, 1, 1);
  assert.equal(uniforms.uDrill, shared.uDrill);
  assert.equal(sparks.material.uniforms.uDrill, shared.uDrill);
  for (const source of [shader.vertexShader, sparks.material.vertexShader]) {
    assert.equal(source.split('cutOrigin(').length, 3);
    assert.ok(source.includes('uForward * (uDrill.z - behind)'));
  }
});
