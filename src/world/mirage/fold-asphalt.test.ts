import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { buildTrack } from '../../../sim/track.ts';
import { calledTooEarly } from '../../../test/shader-order.ts';
import { PlanarReflection } from '../../render/reflection.ts';
import { ROAD, type RoadRush } from '../road-material.ts';
import { createMirageUniforms, LAMPS } from './finish.ts';
import { FOLD_ASPHALT, SIDE_ASPHALT, townSky } from './fold-asphalt.ts';
import { buildFoldDeck } from './fold-paving.ts';
import { GROUND } from './ground.ts';
import type { LandmarkSite } from './landmarks.ts';
import { ROAD_WEAR, ROAD_WEAR_BODY } from './road-wear.ts';

const track = buildTrack(MIRAGE_COAST), LUMA = [0.2126, 0.7152, 0.0722], { middle } = ROAD_WEAR.grain, CHANNELS = [0, 1, 2] as const;
const luma = (colour: readonly number[]): number => LUMA.reduce((sum, share, k) => sum + share * (colour[k] ?? 0), 0);

function channel(text: string, k: number, grey: number, names: Readonly<Record<string, number>>, result: string): number {
  const body = text.replace(/^#.*$/gm, '').replaceAll('diffuseColor.rgb', 'photo').replace(/^(?:float|vec3) /gm, 'let ').replace(/vec3\(([^()]+)\)/g, (_, list: string) => list.split(',')[k] ?? list);
  const run = new Function('dot', ...Object.keys(names), `const { max } = Math, mix = (a, b, share) => a + (b - a) * share; ${body} return ${result};`) as (...values: unknown[]) => number;
  return run(() => grey, ...Object.values(names));
}

const side = (photo: number, uTurn: number): number[] => CHANNELS.map((k) => channel(SIDE_ASPHALT, k, photo, { photo, uDusk: 1, uTurn }, 'photo'));

test('the lifted road is laid with the asphalt of the street, wear included, from the station where the street is cut', () => {
  const rush: RoadRush = { uGrain: { value: 0 }, uSmear: { value: 0 }, uStreaks: { value: 1 }, uTail: { value: new THREE.Vector4() }, uTailGain: { value: 0 } };
  const site = { track, rush, shared: createMirageUniforms(), stage: { reflection: new PlanarReflection(), renderer: { capabilities: { getMaxAnisotropy: () => 16 } } } } as unknown as LandmarkSite;
  const [deck] = buildFoldDeck(site).group.children;
  assert.ok(deck instanceof THREE.Mesh && deck.material instanceof THREE.MeshStandardMaterial);
  assert.equal(deck.material.color.getHex(), new THREE.Color(ROAD.tint).getHex());
  const { vertexShader, fragmentShader } = THREE.ShaderLib.standard, source = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader, fragmentShader };
  Reflect.apply(deck.material.onBeforeCompile, deck.material, [source, null]);
  assert.ok(source.fragmentShader.includes(ROAD_WEAR_BODY) && source.fragmentShader.includes(`const float wearFrom = ${FOLD.from}.0`));
  assert.equal(source.uniforms.uGrain, rush.uGrain);
  assert.equal(source.uniforms.uSmear, rush.uSmear);
  assert.ok(deck.material.map && Math.abs(deck.material.map.repeat.x * ROAD.tileMetres - 1) < 1e-9, 'its stones are as big as those of the street');
  assert.ok(!/NaN|undefined|Infinity/.test(source.fragmentShader));
  assert.deepEqual(calledTooEarly(source.fragmentShader), []);
});

test('the side streets of the curl have the tone of the street by dusk and by night', () => {
  const tint = new THREE.Color(ROAD.tint).toArray(), { damp } = FOLD_ASPHALT.side;
  for (const [turn, gain] of [[0, LAMPS.duskRoad], [1, GROUND.lampGain.road]] as const) {
    const tone = side(middle, turn);
    for (const k of CHANNELS) assert.ok(Math.abs((tone[k] ?? 0) / ((tint[k] ?? 0) * ROAD.hue[k] * middle * gain[k] * (turn ? damp[k] : 1)) - 1) < 1e-3, `${tone}`);
    assert.ok(luma(tone) < middle * 0.4, 'the photo alone is far too pale');
  }
});

test('the pattern of the photo is too weak to be seen as a grid of tiles', () => {
  for (const share of [0.6, 0.8, 1.2, 1.4]) {
    const spot = luma(side(middle * share, 1)) / luma(side(middle, 1));
    assert.ok(Math.abs(spot - 1) < Math.abs(share - 1) * 0.65, `${share} is seen as ${spot}`);
  }
});

test('the blue of the sky is taken out of the reflection by night and cut by dusk', () => {
  const blue = [0.05, 0.08, 0.15] as const, shine = (uTurn: number): number[] => CHANNELS.map((k) => channel(townSky(), k, luma(blue), { radiance: blue[k], uTurn }, 'radiance'));
  const dusk = shine(0), night = shine(1), hue = ([red = 0, , blueness = 0]: readonly number[]): number => blueness / red;
  assert.ok(hue(dusk) < hue(blue) * 0.7 && hue(dusk) > 1, `${dusk}`);
  assert.ok(hue(night) < 1, `${night} is warmer than grey`);
  assert.ok(luma(night) < luma(blue) * 0.5 && Math.abs(luma(dusk) - luma(blue)) < 1e-9);
});
