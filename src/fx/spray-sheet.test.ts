import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { craftUniforms, HOLDS_VEIL, HOLDS_WATER } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures } from './sea-textures.ts';
import { buildSheets, crownLayers, runLayers, SHEET, SHEET_SHADERS, sheetGeometry } from './spray-sheet.ts';
import { SOURCE_COUNT } from './spray-shape.ts';

test('every source of the spray throws one sheet to each side, and no two are cut from the same piece', () => {
  const layers = runLayers();
  assert.equal(layers.length, SOURCE_COUNT * 2);
  for (const side of [-1, 1]) assert.deepEqual(layers.filter(([at]) => at === side).map(([, source]) => source), Array.from({ length: SOURCE_COUNT }, (_, i) => i));
  assert.equal(new Set(layers.map(([, , piece]) => ((piece ?? 0) % 1).toFixed(3))).size, layers.length);
  assert.equal(crownLayers().length, SHEET.crown.layers.length * 2);
});

test('a sheet is a whole grid without a gap', () => {
  const layers = runLayers(), geometry = sheetGeometry([4, 3], layers);
  assert.equal(geometry.getAttribute('position').count, 5 * 4);
  assert.equal(geometry.getIndex()?.count, 4 * 3 * 6);
  assert.equal(geometry.instanceCount, layers.length);
  assert.ok(Math.max(...(geometry.getIndex()?.array ?? [])) === 19);
});

test('a sheet is torn to pieces above the sills of the car, lands softly on the water and is never drawn as a line when it is seen from its edge', () => {
  const { tears, lands, faces, leaves, tube } = SHEET;
  assert.ok(tears.high[0] < 1 && tears.high[1] < 2.4 && tears.more > 0.8);
  assert.ok(lands.high[0] > 0 && lands.high[1] < 0.5 && lands.from[1] < 0.5 && leaves < lands.from[0]);
  assert.ok(lands.crown[0] > 0 && lands.crown[1] > lands.high[1] && lands.crown[1] < 1);
  assert.ok(SHEET_SHADERS.fragment.includes(`shown *= smoothstep(${lands.crown.join(', ')}, vPlace.y - SEA);`), 'the newest water stands at the foot of the crown, so the foot fades by its height and not by its age');
  assert.ok(faces[0] > 0 && faces[1] < 0.3 && tube.faces[1] > faces[1]);
});

test('the crown of a splashdown is torn into fine fingers, and neither it nor the sheets beside the floats end in a blurred or a hard rim', () => {
  const { crownWear, wear } = SHEET;
  assert.ok(crownWear.scale[0] > 1 && crownWear.to > 1.2);
  for (const soft of [...crownWear.soft, ...wear.soft]) assert.ok(soft >= 0.1 && soft < 0.25);
});

test('the sheets beside the floats are torn like foam, in holes as wide as they are long, never in strands along the way', () => {
  const { tile, net } = SHEET, [across = 0, along = 0] = tile.map((metres, i) => metres / (net.scale[i] ?? 1)), { fragment } = SHEET_SHADERS;
  assert.ok(across / along > 0.7 && across / along < 1.4 && net.finer > 2 && net.share[0] < net.share[1]);
  assert.equal(fragment.split('texture2D(tFoam,').length - 1, 2);
  assert.equal(fragment.split('texture2D(tSpray,').length - 1, 0);
});

test('the crown is left behind by the camera and drawn out by it, never frozen in hanging strands', () => {
  const { shutter, most, length } = SHEET.crownSmear, { vertex, fragment } = SHEET_SHADERS;
  assert.ok(shutter > 0.004 && shutter < 0.024 && most < 0.5 && length < 1);
  assert.ok(vertex.includes('now - uEyeSpeed') && fragment.split('textureGrad(tSpray,').length === 3);
});

test('a sheet of water has a shaded side away from the sun and lies in its own shadow at its foot, and no veil hides it', () => {
  const { light, under, haze, folds } = SHEET;
  assert.ok(light.through * (1 - light.dims) < light.onto * 0.3 && light.through > light.onto * 0.4);
  assert.ok(under[2] < 0.7 && under[1] > under[0] && haze.run < 0.1 && haze.crown < 0.3);
  assert.ok(folds.deep < 0.7 && folds.tint[0] < folds.tint[1] && folds.tint[1] < folds.tint[2]);
});

test('every craft has its own sheets and the texts are whole', () => {
  const { running, crowns } = buildSheets(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.deepEqual([running.length, crowns.length], [TRAIL.bodies, TRAIL.bodies]);
  assert.equal(new Set([...running, ...crowns].map(({ material }) => material)).size, 2);
  for (const [meshes, holds] of [[running, HOLDS_WATER], [crowns, HOLDS_VEIL]] as const) for (const { material } of meshes) assert.ok(material instanceof THREE.ShaderMaterial && material.blendSrcAlpha === holds.blendSrcAlpha && !material.depthWrite);
  for (const text of Object.values(SHEET_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});
