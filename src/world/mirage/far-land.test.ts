import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { blankFarLand, evenly, FAR_HILLS_GLSL, FAR_LAND, FAR_SUN_PARS } from './far-land.ts';
import { createMirageUniforms, finish, type FinishOptions } from './finish.ts';
import { HILLSIDE } from './hillside.ts';
import { PROBES } from './probes.ts';

const file = readFileSync(`public/${FAR_LAND.file}`);

test('the picture of the far land is one small file as wide as the terrain', async () => {
  const { format, width, height, channels } = await sharp(file).metadata();
  assert.deepEqual([format, width, height, channels], ['webp', FAR_LAND.size, FAR_LAND.size, 3]);
  assert.ok(file.length < 150_000, `${file.length} bytes`);
  assert.equal(FAR_LAND.land, HILLSIDE.land);
});

test('whole flanks lie in shade and whole flanks in the sun', async () => {
  const { data, info } = await sharp(file).raw().toBuffer({ resolveWithObject: true }), tally = { shade: 0, sun: 0, all: 0 };
  for (let i = 0; i < data.length; i += info.channels) {
    if (data[i + 1] === 0) continue;
    tally.all++;
    tally.shade += (data[i] ?? 0) < 60 ? 1 : 0;
    tally.sun += (data[i] ?? 0) > 200 ? 1 : 0;
  }
  assert.ok(tally.all > 100_000 && tally.shade > tally.all * 0.2 && tally.sun > tally.all * 0.2, JSON.stringify(tally));
});

test('the painted sun takes over from the probes inside their grid, slowly, and never shades the ground the real shadows reach', () => {
  const { sun, hills } = FAR_LAND;
  assert.ok(sun.edge[1] < PROBES.half && sun.from[0] > 150 && sun.from[1] > sun.from[0] * 1.8 && hills.from[1] > hills.from[0] * 2);
  const { fragmentShader } = shaderOf({ probes: true, distant: true });
  assert.ok(fragmentShader.includes('probeShade = farSun(probeSpot, probeSun(probeSpot, uDusk), length(vViewPosition))'));
  assert.ok(fragmentShader.includes('mix(1.0, probeShade, probed * (1.0 - probeCast))'), 'where the shadow map is at work the painted sun has no say');
});

test('nothing of the far land is left at night', () => {
  const { fragmentShader } = shaderOf({ probes: true, distant: true });
  assert.ok(fragmentShader.includes('probed = uProbed * (1.0 - uTurn)'));
  assert.match(FAR_HILLS_GLSL, /float farShare\(float metres\)\{ return [^;]+ \* \(1\.0 - uTurn\); \}/);
  const land = readFileSync(new URL('./land.ts', import.meta.url), 'utf8');
  for (const call of ['farForm(', 'farDressed(']) assert.ok(land.includes(`if (groundFar > 0.0) ${call}`), call);
});

test('only what stands far away pays for the painted sun', () => {
  assert.doesNotMatch(shaderOf({ probes: true }).fragmentShader, /farSun|tFarLand/);
});

test('the shader of the far hills is whole and writes decimals', () => {
  for (const glsl of [FAR_SUN_PARS, FAR_HILLS_GLSL]) {
    for (const [found] of glsl.matchAll(/(?:smoothstep|clamp|mix|step|max|min|mod|fract|vec[234])\((?:[^()]|\([^()]*\))*\)/g)) assert.doesNotMatch(found, /(?<![\w.[])\d+(?![\w.\]])/, found);
    for (const [open, close] of [['(', ')'], ['{', '}'], ['[', ']']] as const) assert.equal(glsl.split(open).length, glsl.split(close).length);
    assert.doesNotMatch(glsl, /undefined|NaN|Infinity|uTime|gl_FragCoord|cameraPosition/);
  }
});

test('the picture is kept without smaller copies, and stands for open sun until it is here', () => {
  const texture = evenly(new THREE.Texture()), blank = blankFarLand();
  assert.deepEqual([texture.generateMipmaps, texture.minFilter], [false, THREE.LinearFilter]);
  assert.deepEqual([...(blank.image.data ?? [])], [255, 128, 0, 255]);
});

function shaderOf(options: FinishOptions): { readonly fragmentShader: string } {
  const material = finish(new THREE.MeshStandardMaterial(), createMirageUniforms(), 'far', options), shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(material.onBeforeCompile, material, [shader, null]);
  return shader;
}
