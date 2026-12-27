import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { SHARD, SHARD_FRAGMENT, SHARD_VERTEX, shardGeometry, shardMaterial, shardUnderside } from './shards.ts';

const geometry = shardGeometry(), place = geometry.getAttribute('position'), corner = geometry.getAttribute('aCorner'), shell = geometry.getAttribute('aShell');

test('a torn panel is closed and every face looks outwards', () => {
  const [a, b, c, middle, normal] = Array.from({ length: 5 }, () => new THREE.Vector3());
  assert.ok(a && b && c && middle && normal);
  assert.equal(place.count, SHARD.rim * 12);
  const edges = new Map<string, number>(), key = (point: THREE.Vector3): string => point.toArray().map((part) => Math.round(part * 1e4) || 0).join();
  for (let i = 0; i < place.count; i += 3) {
    a.fromBufferAttribute(place, i); b.fromBufferAttribute(place, i + 1); c.fromBufferAttribute(place, i + 2);
    middle.copy(a).add(b).add(c).divideScalar(3);
    normal.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
    assert.ok(normal.dot(middle) > 0, `face ${i / 3}`);
    for (const [from, to] of [[a, b], [b, c], [c, a]] as const) {
      const way = `${key(from)}>${key(to)}`, back = `${key(to)}>${key(from)}`;
      if (edges.has(back)) edges.delete(back); else edges.set(way, 1);
    }
  }
  assert.equal(edges.size, 0, 'an open edge would show the sky through the plate');
});

test('only the outside of a panel is painted', () => {
  for (let i = 0; i < place.count; i += 3) {
    const paint = [0, 1, 2].map((k) => shell.getX(i + k)), top = [0, 1, 2].every((k) => corner.getZ(i + k) === 1);
    assert.deepEqual(paint, top ? [1, 1, 1] : [0, 0, 0]);
  }
  assert.ok(Math.max(...SHARD.inner) < 0.03 && SHARD_FRAGMENT.colour.includes('max(vShell, vGlass)'));
});

test('neighbouring corners never swap places, so the outline stays a plate', () => {
  assert.ok(SHARD.slide < 1 && SHARD.reach[0] > 0.3 && SHARD.reach[1] / SHARD.reach[0] > 2, 'jagged, but not a star');
  assert.ok(!SHARD_VERTEX.body.includes('/'), 'a piece that has faded away divides by nothing');
});

test('the shader finds every place it changes', () => {
  const shader = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {}, defines: {} };
  Reflect.apply(shardMaterial().onBeforeCompile, null, [shader, null]);
  for (const part of Object.values(SHARD_VERTEX)) assert.ok(shader.vertexShader.includes(part));
  for (const part of Object.values(SHARD_FRAGMENT)) assert.ok(shader.fragmentShader.includes(part));
  assert.ok(shader.vertexShader.indexOf('float shardHash(') < shader.vertexShader.indexOf('void main'));
});

test('a panel that stands on its long edge reaches further down than one on its short edge, whichever way it faces', () => {
  const lying = { rx: 0, ry: 0, rz: 0, sx: 0.3, sy: 0.004, sz: 0.1, bow: 0 }, [, widest] = SHARD.reach, quarter = Math.PI / 2;
  assert.ok(Math.abs(shardUnderside(lying) - 0.002) < 1e-9);
  assert.ok(Math.abs(shardUnderside({ ...lying, rx: quarter }) - 0.05 * widest) < 1e-9);
  assert.ok(Math.abs(shardUnderside({ ...lying, rx: quarter, ry: quarter }) - 0.15 * widest) < 1e-9);
  assert.ok(shardUnderside({ ...lying, bow: -0.09 }) > 0.08 && shardUnderside({ ...lying, bow: 0.09 }) > 0.025, 'an arch stands on its tips, a bowl on its middle');
});
