import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clipped, edgesOf, type Loop } from './kit-lids.ts';
import type { Place } from './kit-plan.ts';
import { cornersIn, RECORD } from './kit-slab.ts';

const { wide, rest } = RECORD;
const face = (...places: readonly Place[]): Loop => places.flatMap(([x, z]) => Array.from({ length: wide }, (_, k) => (k === 0 || k === rest ? x : k === 2 || k === rest + 2 ? z : 1)));
const spots = (loop: Loop): readonly Place[] => Array.from({ length: cornersIn(loop) }, (_, i) => [loop[i * wide] ?? 0, loop[i * wide + 2] ?? 0]);
const area = (places: readonly Place[]): number => Math.abs(places.reduce((sum, [x, z], i) => {
  const [u, w] = places[(i + 1) % places.length] ?? [x, z];
  return sum + x * w - u * z;
}, 0)) / 2;

test('a lid is cut to its outline and keeps the place of the paint', () => {
  const outline: Place[] = [[0, 0], [1, 0], [1, 2], [0, 2]], whole = face([-9, -9], [12, -9], [-9, 14]);
  for (const way of [outline, [...outline].reverse()]) {
    const cut = clipped(whole, edgesOf(way));
    assert.ok(Math.abs(area(spots(cut)) - 2) < 1e-6);
    for (let at = 0; at < cut.length; at += wide) for (const k of [0, 2]) assert.ok(Math.abs((cut[at + k] ?? 0) - (cut[at + rest + k] ?? 0)) < 1e-6);
  }
  assert.equal(cornersIn(clipped(face([5, 5], [6, 5], [5, 6]), edgesOf(outline))), 0);
});
