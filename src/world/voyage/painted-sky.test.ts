import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createSkyPainter, PAINTED } from './painted-sky.ts';

function studio() {
  const baked: { readonly material: THREE.ShaderMaterial; readonly colours: Float32Array; readonly version: number }[] = [];
  const painter = createSkyPainter((sky) => {
    const [walls] = sky.children;
    assert.ok(walls instanceof THREE.Mesh && walls.material instanceof THREE.ShaderMaterial);
    const picture: unknown = walls.material.uniforms['tSky']?.value;
    assert.ok(picture instanceof THREE.DataTexture && picture.image.data instanceof Float32Array);
    baked.push({ material: walls.material, colours: picture.image.data.slice(), version: picture.version });
    return new THREE.Texture();
  });
  return { painter, baked };
}

const texel = (colours: Float32Array, column: number, row: number): number[] => [...colours.slice((row * PAINTED.wide + column) * 4, (row * PAINTED.wide + column) * 4 + 4)];

test('every painted sky goes through the same material, so its shader is linked once', () => {
  const { painter, baked } = studio(), skies = [0.25, 0.5, 0.75].map((grey) => painter.paint((_, into) => { into.setRGB(grey, grey, grey); }));
  assert.equal(new Set(skies).size, 3);
  assert.equal(new Set(baked.map(({ material }) => material)).size, 1);
  assert.deepEqual(baked.map(({ colours }) => texel(colours, 0, 0)), [[0.25, 0.25, 0.25, 1], [0.5, 0.5, 0.5, 1], [0.75, 0.75, 0.75, 1]]);
  assert.ok(baked.every(({ version }, i) => version > (baked[i - 1]?.version ?? 0)), 'each sky is sent to the graphics card again');
});

test('a painted sky has its ground at the bottom of the picture and looks along x in the middle', () => {
  const { painter, baked } = studio();
  painter.paint((way, into) => { into.setRGB(way.y > 0 ? 1 : 0, way.x > 0 ? 1 : 0, way.z > 0 ? 1 : 0); });
  const colours = baked[0]?.colours ?? new Float32Array();
  assert.deepEqual(texel(colours, 0, 0), [0, 0, 0, 1]);
  assert.deepEqual(texel(colours, PAINTED.wide / 2, PAINTED.tall - 1), [1, 1, 1, 1]);
  assert.deepEqual(texel(colours, PAINTED.wide / 2 - 1, 0), [0, 1, 0, 1]);
});
