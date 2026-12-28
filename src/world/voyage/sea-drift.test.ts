import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { freshKit } from '../../../sim/mirage/voyage.ts';
import { buildWash } from './sea-drift.ts';
import { loadSea } from './sea-water.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const sea = await loadSea({ picture: async () => new THREE.Texture(), uniforms: createVoyageUniforms(), light: true });
const sub = { ...freshKit(), screws: 1 };

test('impeller bubbles track propulsion and stop on retraction and deep descent', () => {
  const { mesh, update } = buildWash(sea);
  update(134, 50, 1 / 60, freshKit());
  assert.equal(mesh.visible, false);
  update(134, 0, 1 / 60, sub);
  assert.equal(mesh.visible, false);
  update(134, 50, 1 / 60, sub);
  assert.equal(mesh.visible, true);
  update(134, 50, 1 / 60, { ...sub, head: 1 });
  assert.equal(mesh.visible, false);
  update(590, 50, 1 / 60, sub);
  assert.equal(mesh.visible, false);
});

test('the impeller trail keeps the same pitch and phase at different display rates', () => {
  function afterOneSecond(rate: number): THREE.Vector4 {
    const { mesh, update } = buildWash(sea);
    for (let i = 0; i < rate; i++) update(220, 51, 1 / rate, sub);
    assert.ok(mesh.material instanceof THREE.ShaderMaterial);
    const flow: unknown = mesh.material.uniforms['uFlow']?.value;
    assert.ok(flow instanceof THREE.Vector4);
    return flow;
  }
  const expected = afterOneSecond(60);
  for (const rate of [30, 120, 144]) assert.ok(afterOneSecond(rate).sub(expected).length() < 1e-9);
});
