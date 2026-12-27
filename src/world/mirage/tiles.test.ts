import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { PLATE_GRID } from './ground.ts';
import { NIGHT } from './night.ts';
import { createTileField, MOTION, overshoot, poseTile, together, type Tile, type TileMotion, type TilePose } from './tiles.ts';

const MOTIONS: readonly TileMotion[] = ['flip', 'fold', 'peel', 'rise', 'raise', 'lower', 'lift', 'sink', 'grow', 'pulse'];
const pose = (motion: TileMotion, phase: number): TilePose => {
  const { across, up, lift, roll, pitch, scale, width } = poseTile(motion, phase, { side: 1, seed: 0.4 }, { across: 0, up: 0, lift: 0, roll: 0, pitch: 0, scale: 1, width: 1 });
  return { across, up, lift, roll, pitch, scale: scale * width, width };
};

test('an overshoot starts still and ends in place', () => {
  assert.ok(Math.abs(overshoot(0)) < 1e-6);
  assert.ok(Math.abs(overshoot(1) - 1) < 1e-6);
});

test('every motion moves and grows in small steps', () => {
  assert.ok(Object.keys(MOTION).length > 0);
  for (const motion of MOTIONS) for (let i = 0; i < 200; i++) {
    const a: Record<string, number> = { ...pose(motion, i / 200) }, b: Record<string, number> = { ...pose(motion, (i + 1) / 200) };
    for (const key of Object.keys(a)) assert.ok(Math.abs((b[key] ?? 0) - (a[key] ?? 0)) < 0.35, `${motion} ${key} at ${i}`);
  }
});

test('a slab that is thrown goes as many times higher, and comes down under the road like every other', () => {
  const height = (phase: number, thrown?: number): number => poseTile('peel', phase, { side: 1, seed: 0.4, ...(thrown === undefined ? {} : { thrown }) }, { across: 0, up: 0, lift: 0, roll: 0, pitch: 0, scale: 1, width: 1 }).up;
  const top = (thrown?: number): number => Math.max(...Array.from({ length: 101 }, (_, i) => height(i / 100, thrown)));
  assert.equal(top(), top(1));
  assert.ok(top(4) > top() * 4, 'the share it sinks weighs less, the higher it goes');
  for (const thrown of [1, 4]) assert.ok(height(0, thrown) === 0 && height(1, thrown) < -1, String(thrown));
});

test('a slab that stands on edge is clear of the road, never half sunk into it like a gravestone', () => {
  const [wide, long] = PLATE_GRID.size, reach = (seed: number, phase: number): { readonly low: number; readonly scale: number } => {
    const { up, roll, pitch, scale } = poseTile('peel', phase, { side: 1, seed }, { across: 0, up: 0, lift: 0, roll: 0, pitch: 0, scale: 1, width: 1 });
    return { low: up - scale / 2 * (Math.abs(Math.sin(roll)) * wide + Math.abs(Math.cos(roll) * Math.sin(pitch)) * long), scale };
  };
  for (let seed = 0; seed <= 1; seed += 0.125) for (let step = 0; step < 100; step++) {
    const { low, scale } = reach(seed, step / 100);
    if (scale > 0.6) assert.ok(low > -0.16 * wide, `${seed} at ${step}: ${low.toFixed(2)}`);
  }
});

test('a mast comes straight up out of the ground and a truss straight down, never at a slant', () => {
  for (const motion of ['raise', 'lower'] as const) {
    let before = Infinity;
    for (let step = 0; step <= 100; step++) {
      const { across, up, lift, roll, pitch } = pose(motion, step / 100);
      assert.deepEqual([across, up, roll, pitch], [0, 0, 0, 0]);
      assert.ok((motion === 'raise' ? lift <= 0 : lift >= 0) && Math.abs(lift) <= before, 'it never leaves its place again');
      before = Math.abs(lift);
    }
    assert.equal(before, 0);
  }
  assert.ok(pose('raise', 1 / MOTION.raiseGrow).lift < -NIGHT.lamp.height, 'a street lamp is still below the ground when it has its full size');
  assert.ok(pose('lower', 0.1).scale < 0.3, 'a truss does not pop up in the sky');
});

test('a leaning brace comes down as straight as the beam it holds', () => {
  const at = (lean: number, phase: number): THREE.Vector3 => {
    const field = createTileField([{ x: 3, y: 7, z: -2, yaw: 0.6, lean, pitch: 0, size: [1, 1, 1], station: 0, delay: 0, place: [0, 0, 1, 1], side: 1, seed: 0.5 }], new THREE.MeshBasicMaterial(), 'lower'), matrix = new THREE.Matrix4();
    field.update(() => phase);
    field.mesh.getMatrixAt(0, matrix);
    return new THREE.Vector3().setFromMatrixPosition(matrix);
  };
  for (const phase of [0.2, 0.5, 1]) assert.ok(at(0.7, phase).distanceTo(at(0, phase)) < 1e-6);
  assert.ok(Math.abs(at(0.7, 0.2).x - 3) < 1e-6 && at(0.7, 0.2).y > 12);
});

test('parts that belong together move as one', () => {
  const part = (seed: number): Tile => ({ x: seed, y: 0, z: 0, yaw: 0, lean: 0, pitch: 0, size: [1, 1, 1], station: 700 + seed, delay: seed * 30, place: [0, 0, 1, 1], side: 1, seed });
  const [head, ...pole] = together([part(0.2), part(0.7), part(0.9)]);
  assert.ok(head && pole.length === 2);
  for (const one of pole) assert.deepEqual([one.station, one.delay, one.seed], [head.station, head.delay, head.seed]);
  assert.deepEqual(pole.map(({ x }) => x), [0.7, 0.9]);
  assert.deepEqual(together([]), []);
});
