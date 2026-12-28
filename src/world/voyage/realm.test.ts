import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import type { VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { skyMix } from '../../render/sky-environment.ts';
import { MOODS } from './earth-light.ts';
import { fieldSize } from './field-light.ts';
import { createTools, disposeGroup } from './realm.ts';
import { SEA_SKIES } from './sea-light.ts';
import { SPACE_LIGHT } from './space-light.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const path: VoyagePath = { heights: { from: 0, to: 0 }, floor: () => 0, frame: (_v, _half, into) => into };
const skyCount = Object.keys(SEA_SKIES).length + Object.keys(MOODS).length + SPACE_LIGHT.scenes.length + 1;

test('leaving orbit frees the dome and shared cloud textures exactly once', () => {
  const group = new THREE.Group(), globe = new THREE.Texture(), clouds = new THREE.Texture(), freed: THREE.Texture[] = [];
  for (const texture of [globe, clouds]) texture.addEventListener('dispose', () => freed.push(texture));
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: { tGlobe: { value: globe }, tBillow: { value: clouds } } })));
  group.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ map: clouds })));
  disposeGroup(group, [globe]);
  assert.deepEqual(freed, [globe, clouds]);
});

function studio() {
  const kept = new Set<THREE.WebGLCubeRenderTarget>(), copies: number[] = [];
  let target: THREE.WebGLCubeRenderTarget | null = null, level = 0, peak = 0;
  const renderer = {
    coordinateSystem: THREE.WebGLCoordinateSystem, xr: { enabled: false }, isWebGLRenderer: true, autoClear: true, state: { buffers: { depth: { getReversed: () => false } } },
    getClearColor: (colour: THREE.Color) => colour, getRenderTarget: () => null, getActiveCubeFace: () => 0, getActiveMipmapLevel: () => 0,
    setRenderTarget(next: THREE.WebGLCubeRenderTarget | null, _side = 0, deep = 0) {
      target = next;
      level = deep;
      if (!next?.texture.isPMREMTexture || kept.has(next)) return;
      kept.add(next);
      next.addEventListener('dispose', () => kept.delete(next));
      peak = Math.max(peak, [...kept].filter((cube) => cube.width === 256).length);
    },
    render(box: THREE.Object3D) {
      if (!target || target.width !== 64) return;
      assert.ok(box instanceof THREE.Mesh && box.material instanceof THREE.ShaderMaterial);
      assert.equal(box.material.uniforms['uLevel']?.value, level);
      copies.push(target.viewport.z);
    },
  } as unknown as THREE.WebGLRenderer;
  return { renderer, kept, copies, peak: () => peak };
}

function bytes(cubes: Set<THREE.WebGLCubeRenderTarget>): number {
  let total = 0;
  for (const { texture, width, depthBuffer } of cubes) {
    assert.equal(depthBuffer, false);
    assert.equal(texture.type, THREE.HalfFloatType);
    assert.equal(texture.format, THREE.RGBAFormat);
    assert.equal(texture.mipmaps.length, 6);
    for (let i = 0; i < texture.mipmaps.length; i++) total += 6 * (width >> i) ** 2 * 8;
  }
  return total;
}

test('phone voyage lighting keeps every blur level but releases the full cube after each copy', () => {
  const { renderer, kept, copies, peak } = studio(), tools = createTools(renderer, path, createVoyageUniforms(), true);
  const skies = Array.from({ length: skyCount }, () => tools.environment(() => undefined));
  assert.equal(new Set(skies).size, skyCount);
  assert.equal(kept.size, skyCount);
  assert.equal(peak(), 1);
  assert.deepEqual(copies, skies.flatMap(() => [64, 32, 16, 8, 4, 2].flatMap((size) => Array<number>(6).fill(size))));
  const fieldBytes = fieldSize[0] * fieldSize[1] * fieldSize[2] * 4 * Uint16Array.BYTES_PER_ELEMENT;
  assert.ok(bytes(kept) + fieldBytes < 7 * 1024 ** 2);
  const [from, to] = skies;
  assert.ok(from && to);
  const mixed = skyMix(renderer, from);
  mixed.show(from, to, 0.4);
  assert.ok([...kept].some((target) => target.texture === mixed.texture && target.width === 256));
  tools.dispose();
  assert.equal(kept.size, 1);
  mixed.dispose();
  assert.equal(kept.size, 0);
});

test('desktop voyages keep their original full-resolution lighting until disposal', () => {
  const { renderer, kept, copies } = studio(), tools = createTools(renderer, path, createVoyageUniforms(), false);
  for (let i = 0; i < skyCount; i++) tools.environment(() => undefined);
  assert.equal(copies.length, 0);
  assert.equal(kept.size, skyCount);
  assert.ok([...kept].every((target) => target.width === 256));
  assert.ok(bytes(kept) > 99 * 1024 ** 2);
  tools.dispose();
  assert.equal(kept.size, 0);
});
