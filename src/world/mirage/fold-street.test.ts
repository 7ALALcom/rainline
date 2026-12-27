import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { blankFrame, spotOf } from '../../../sim/mirage/road-place.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFoldStreet, foldSheet, STREET } from './fold-street.ts';

const track = buildTrack(MIRAGE_COAST);

test('the rising street and returning overhang clear the existing city walls and roof fixtures', () => {
  const city = planCity(track), near: THREE.Vector3[] = [];
  const start = FOLD.lower - FOLD.radius, end = FOLD.from + FOLD.radius;
  const a = frameAlong(track, start, blankFrame()), b = frameAlong(track, end, blankFrame());
  const sweep = Math.max(CROSSING.arc, CROSSING.length * Math.cos(Math.PI * FOLD.openAngle)) + STREET.depth;
  const corner = (x: number, y: number, z: number): void => {
    if (y < 0) return;
    const before = (x - a.x) * a.tx + (z - a.z) * a.tz, beyond = (x - b.x) * b.tx + (z - b.z) * b.tz;
    if (before < -sweep || beyond > sweep) return;
    const lateral = before < 0 ? (x - a.x) * a.nx + (z - a.z) * a.nz : beyond > 0 ? (x - b.x) * b.nx + (z - b.z) * b.nz : spotOf(track, x, z, (start + end) / 2).lateral;
    if (Math.abs(lateral) <= foldWidth(lateral, y + STREET.depth + 1)) near.push(new THREE.Vector3(x, y, z));
  };
  const vertex = new THREE.Vector3();
  for (const { positions } of [city.walls, city.trim]) for (let i = 0; i < positions.length; i += 3) {
    vertex.fromArray(positions, i);
    corner(vertex.x, vertex.y, vertex.z);
  }
  for (const { x, y, z, yaw, size } of [...city.stone, ...city.metal, ...city.round]) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      const dx = side * size[0] / 2, dz = end * size[2] / 2;
      corner(x + dx * cos + dz * sin, y + size[1] / 2, z + dz * cos - dx * sin);
    }
  }
  assert.ok(near.length > 0);
  for (let s: number = FOLD.rise[0]; s <= FOLD.sink[1]; s += 2) for (let length = 0; length < CROSSING.length; length += STREET.run) {
    const { point, forward, normal, right } = foldStreetFrame(track, foldAt(length), 0, s);
    const y = point.y + foldLift(s);
    for (const p of near) {
      vertex.set(p.x - point.x, p.y - y, p.z - point.z);
      if (Math.abs(vertex.dot(forward)) > STREET.run || Math.abs(vertex.dot(right)) > foldWidth(vertex.dot(right), y)) continue;
      const up = vertex.dot(normal);
      assert.ok(up > BLOCKS.walk || up < -STREET.depth, `city at ${p.toArray()} touches street ${length} at progress ${s}`);
    }
  }
});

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

test('the flanking streets curl up and back with the main road, exposing the same sidewalks when rewound', () => {
  const { geometry, update } = foldSheet(track), position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv'), skirt = geometry.getAttribute('aSkirt'), saved = Array.from(position.array);
  for (const progress of [FOLD.sweep[0], 765, 875, FOLD.closed, 984, FOLD.release[1], FOLD.closed]) {
    update(progress);
    const normals = geometry.getAttribute('normal'), sides = new Set<number>();
    for (let i = 0; i < uv.count; i++) {
      if (skirt.getX(i)) continue;
      const lateral = uv.getX(i), at = foldAt(uv.getY(i));
      const { point, normal } = foldStreetFrame(track, at, lateral, progress);
      const height = (position.getX(i) - point.x) * normal.x + (position.getY(i) - point.y) * normal.y + (position.getZ(i) - point.z) * normal.z;
      assert.ok(height > -0.001 && height < BLOCKS.walk + 0.001);
      assert.ok(Math.abs(lateral) >= STREET.join - 0.001 && Math.abs(lateral) <= foldWidth(lateral, point.y) + 0.001);
      if (Math.abs(lateral) === BLOCKS.width) {
        sides.add(Math.sign(lateral));
        assert.ok(normals.getX(i) * normal.x + normals.getY(i) * normal.y + normals.getZ(i) * normal.z > 0);
      }
    }
    assert.deepEqual(sides, new Set([-1, 1]));
    if (progress === FOLD.closed) assert.deepEqual(Array.from(position.array), saved);
  }
  geometry.dispose();
});
