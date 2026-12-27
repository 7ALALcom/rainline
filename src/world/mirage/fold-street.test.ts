import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD, foldAngle, foldSection } from '../../../sim/mirage/fold.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFoldStreet, foldSheet } from './fold-street.ts';

const track = buildTrack(MIRAGE_COAST);

test('the paving blends a full concrete scan into the asphalt and releases its three textures', async (t) => {
  t.mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (src: string) => ({ src }));
  const { mesh } = buildFoldStreet(track, createMirageUniforms());
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(mesh.material.onBeforeCompile, mesh.material, [shader, null]);
  await Promise.resolve();
  let disposed = 0;
  for (const [slot, channel] of Object.entries({ tFoldStone: 'diff', tFoldRelief: 'nor_gl', tFoldRough: 'rough' })) {
    const texture: unknown = shader.uniforms[slot]?.value;
    assert.ok(texture instanceof THREE.Texture);
    assert.deepEqual(texture.image, { src: `textures/concrete_${channel}.jpg` });
    assert.equal(texture.colorSpace, channel === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace);
    assert.ok(shader.fragmentShader.includes(`texture2D(${slot}, stoneUv)`));
    texture.addEventListener('dispose', () => { disposed++; });
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
  assert.equal(disposed, 3);
});

test('the road curls continuously from the quay to the ceiling, facing inward at every station', () => {
  const { geometry, update } = foldSheet(track), point = new THREE.Vector3(), normal = new THREE.Vector3();
  const uv = geometry.getAttribute('uv'), position = geometry.getAttribute('position'), frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  const firstEdge = Array.from({ length: uv.count }, (_, i) => uv.getY(i)).findIndex((y) => y < 0) - 1;
  assert.ok(firstEdge > 0);
  let saved: number[] = [];
  for (const car of [740, 825, 891, 1000, 1090, 1163, 1220, 1000]) {
    update(car);
    const normals = geometry.getAttribute('normal');
    for (let i = 0; i < firstEdge; i++) {
      const at = uv.getY(i) + FOLD.from;
      const { x, z, nx, nz } = frameAlong(track, at, frame), { lateral, y, tilt } = foldSection(uv.getX(i), foldAngle(car, at));
      point.fromBufferAttribute(position, i);
      normal.fromBufferAttribute(normals, i);
      assert.ok(Math.hypot(point.x - x - lateral * nx, point.y - y, point.z - z - lateral * nz) < 0.001);
      assert.ok(normal.y * Math.cos(tilt) + Math.sin(tilt) * (normal.x * nx + normal.z * nz) > 0.88);
    }
    if (car === 1000) {
      if (saved.length) assert.deepEqual(Array.from(position.array), saved);
      else saved = Array.from(position.array);
    }
  }
  geometry.dispose();
});
