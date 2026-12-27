import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { behindRing, broken, faceAt, ringNear, RUIN_WEAR, voussoir, wear, wearKit, type Ring } from './aqueduct-wear.ts';
import type { Kit } from './kit.ts';

const LIMIT = { calm: 0.15, crumbled: 0.45, wobble: 0.13 } as const;
type Spot = readonly [number, number, number];
const worn = (spot: Spot, crumbling?: number): Float32Array => { const places = new Float32Array(spot); wear(places, crumbling); return places; };
const moved = (spot: Spot, crumbling?: number): number => { const [x = 0, y = 0, z = 0] = worn(spot, crumbling); return Math.hypot(x - spot[0], y - spot[1], z - spot[2]); };

test('a whole wall moves a few centimetres, its broken end more', () => {
  let calm = 0, crumbled = 0, distant = 0;
  for (let y = 9; y < 18; y += 0.7) {
    for (let x = -70; x < -36; x += 0.9) calm = Math.max(calm, moved([x, y, 2.6]));
    for (let x = 14; x < 21; x += 0.3) {
      crumbled = Math.max(crumbled, moved([x, y, 2.6]));
      distant = Math.max(distant, moved([x, y, 2.6], 0));
    }
  }
  assert.ok(calm > 0.03 && calm < LIMIT.calm, String(calm));
  assert.ok(crumbled > calm && crumbled < LIMIT.crumbled, String(crumbled));
  assert.ok(distant < LIMIT.calm, 'the distant model keeps its joints closed');
  assert.equal(broken(-50, 12), 0);
  assert.equal(broken(35, 5), 1);
});

test('the inner edge of the great arch runs in one soft line', () => {
  const [middle, spring, radius] = RUIN_WEAR.rings[0];
  for (let i = 1; i < 60; i++) {
    const angle = Math.PI * i / 60, proud = i % 2 === 0 ? 0.05 : -0.05, x = middle + Math.cos(angle) * (radius + proud), y = spring + Math.sin(angle) * (radius + proud);
    assert.ok(ringNear(x, y));
    const [toX = 0, toY = 0] = worn([x, y, 1.5]);
    assert.ok(Math.abs(Math.hypot(toX - middle, toY - spring) - radius) < LIMIT.wobble, `at ${angle}`);
  }
  assert.equal(ringNear(middle, spring + radius + 1), undefined);
  assert.ok(ringNear(RUIN_WEAR.small.first + RUIN_WEAR.small.every * 13, RUIN_WEAR.small.y + RUIN_WEAR.small.radius));
});

test('a dressed stone sits in the ring of every arch, great or small, and reaches across it, a block of the wall does not', () => {
  const long = (): number => 1.5, { first, every, y, radius: narrow, deep: thin } = RUIN_WEAR.small, arches: readonly Ring[] = [...RUIN_WEAR.rings, ...[0, 5, 13].map((at): Ring => [first + every * at, y, narrow, thin])];
  for (const [middle, spring, radius, deep] of arches) {
    for (let turn = 1; turn < 12; turn++) {
      const angle = Math.PI * turn / 12, at = (away: number): readonly [number, number] => [middle + Math.cos(angle) * away, spring + Math.sin(angle) * away];
      assert.ok(voussoir(...at(radius + deep / 2), long), `ring at ${angle}`);
      assert.ok(!voussoir(...at(radius + deep / 2), () => deep / 2), 'a short block is no part of the ring');
      assert.ok(!voussoir(...at(radius + deep * 1.2), long) && !voussoir(...at(radius - deep * 0.2), long));
      assert.ok(behindRing(...at(radius + deep)) && !behindRing(...at(radius + deep + RUIN_WEAR.wedge.past * 2)));
    }
    assert.ok(!voussoir(middle, spring - 1, long) && !behindRing(middle, spring - 1));
  }
});

test('the wall leans back a little towards its deck and stands thinner above it', () => {
  const { face, deck } = RUIN_WEAR, step = 0.5;
  for (let y = -14; y + step < face.top; y += step) {
    const lean = (faceAt(y) - faceAt(y + step)) / step;
    assert.ok(lean > 0.01 && lean < 0.03, `${y} ${lean}`);
  }
  assert.equal(faceAt(deck), face.lower);
  assert.equal(faceAt(deck + 1), face.upper);
  assert.ok(face.upper < face.lower - 0.5);
});

test('what lies behind a face stays behind it', () => {
  const [middle, spring, radius] = RUIN_WEAR.rings[0];
  for (let i = 1; i < 60; i++) {
    const angle = Math.PI * i / 60, at = (deep: number): number => { const [x = 0, y = 0] = worn([middle + Math.cos(angle) * (radius + deep), spring + Math.sin(angle) * (radius + deep), 1.5]); return Math.hypot(x - middle, y - spring); };
    assert.ok(at(0.14) - at(0.02) > 0.05 && at(0.4) - at(0.14) > 0.1);
  }
});

test('the two mirrored halves still meet in the middle, and no pier comes closer to the road', () => {
  for (let y = -0.9; y < 25; y += 0.8) for (const x of [-13.1, 13.5, 17]) assert.equal(worn([x, y, 0])[2], 0);
  const { near, wall, car, tall } = RUIN_WEAR.clear;
  for (let y = -0.9; y < tall; y += 0.1) for (const side of [-1, 1]) assert.ok(Math.abs(worn([side * near, y, 2])[0] ?? 0) >= (y < car ? near : wall) - 1e-5);
});

test('the kit is worn in slices, near and far alike, and its rubble is left alone', async () => {
  const spots = RUIN_WEAR.slice * 2 + 5, piece = (): THREE.BufferGeometry => { const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(Float32Array.from({ length: spots * 3 }, (_, i) => (i % 3 === 0 ? -40 - i / 1000 : i % 3 === 1 ? 14 : 2.6)), 3)); return geometry; };
  const kit: Kit = new Map(['near', 'far', 'rubble'].map((name) => [name, [{ material: 'stone', geometry: piece() }]] as const)), raw = piece().getAttribute('position').array;
  let rests = 0;
  await wearKit(kit, () => { rests++; return Promise.resolve(); });
  assert.equal(rests, 6);
  const [near, far, rubble] = ['near', 'far', 'rubble'].map((name) => kit.get(name)?.[0]?.geometry.getAttribute('position').array);
  assert.deepEqual(near, far);
  assert.deepEqual(rubble, raw);
  assert.notDeepEqual(near, raw);
});
