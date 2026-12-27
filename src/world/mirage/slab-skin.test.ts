import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { ROAD } from '../road-material.ts';
import { createMirageUniforms } from './finish.ts';
import { glslNumber as n } from './glsl.ts';
import { CRUMB_VERTEX, SLAB_LOOK, SLAB_NOISE, slabBody, slabLit, slabRelief, slabSkin } from './slab-skin.ts';

const light = ([red, green, blue]: readonly [number, number, number]): number => red * 0.2126 + green * 0.7152 + blue * 0.0722;

test('asphalt lies on concrete, concrete on gravel, and none of them is pale', () => {
  const { tar, concrete, gravel, rust, bar } = SLAB_LOOK;
  assert.ok(light(tar.colour) < light(gravel.colour) && light(gravel.colour) < light(concrete.colour) && light(concrete.dark) < light(concrete.colour));
  assert.ok(light(concrete.colour) < 0.22, 'broken concrete in low sun stays far below white');
  assert.ok(tar.from[1] < rust.deep && rust.deep < gravel.from[1]);
  for (const colour of [rust.colour, bar]) assert.ok(colour[0] > colour[1] * 1.6 && colour[1] > colour[2] * 1.5 && light(colour) < 0.06);
});

test('the break shows the scan of the road at the size it has on the road', () => {
  for (const picture of ['tSlabScan', 'tSlabLean']) assert.ok(slabRelief().includes(`texture2D(${picture}, slabFlat / ${n(ROAD.tileMetres)})`), picture);
});

test('grit fades before it is smaller than a pixel, and its bumps are never steep', () => {
  const { metres, shares, lean, turned, gone } = SLAB_LOOK.grit, steepest = 1.5;
  assert.ok(gone[0] < gone[1] && gone[1] <= 1 && SLAB_NOISE.includes(`(1.0 - smoothstep(${n(gone[0])}, ${n(gone[1])}, metres / size))`));
  assert.ok(metres.length === shares.length && metres.length === lean.length);
  assert.ok(lean.every((most, i) => most * steepest < 0.45 && most > (lean[i - 1] ?? 0)), 'only the fine grain stands out in raking light');
  metres.forEach((size, i) => assert.ok(i === 0 || size < (metres[i - 1] ?? 0) / 2));
  assert.ok(Math.abs(Math.hypot(...turned) - 1) < 1e-9);
});

test('a face turned away from the sun gets no direct sun, however its bumps lean', () => {
  const [from, to] = SLAB_LOOK.facing;
  assert.ok(from > -0.1 && to > from);
  assert.ok(slabLit().includes(`reflectedLight.directDiffuse *= mix(smoothstep(${n(from)}, ${n(to)}, dot(nonPerturbedNormal, directionalLights[0].direction)), 1.0, uTurn);`));
});

test('the shaders of slab and piece are whole and hold floats only', () => {
  for (const part of ['plate-slab', 'plate-crumb'] as const) {
    const skin = slabSkin(createMirageUniforms(), part), shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
    Reflect.apply(skin.onBeforeCompile, skin, [shader, null]);
    assert.ok(shader.uniforms.tSlabScan && shader.uniforms.tSlabLean && skin.flatShading);
    for (const text of [SLAB_NOISE, slabRelief(), slabBody(), slabLit()]) assert.ok(shader.fragmentShader.includes(text));
    assert.equal(shader.vertexShader.includes(CRUMB_VERTEX.body), part === 'plate-crumb');
  }
  for (const text of [SLAB_NOISE, slabRelief(), slabBody(), slabLit().replace('directionalLights[0]', '').replace('NUM_DIR_LIGHTS > 0', ''), CRUMB_VERTEX.declare, CRUMB_VERTEX.body.replace(/instanceMatrix\[\d\]/g, '')]) {
    assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.])/g), null, text);
    assert.equal(text.split('(').length, text.split(')').length);
    assert.doesNotMatch(text, /undefined|NaN|\[object|\de-\d/);
  }
});
