import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { voyagePace } from '../../../sim/mirage/voyage.ts';
import { deckCover, deckHeight, DECKS, decksShown } from './space-decks.ts';

test('each layer of cloud is higher than the one before it', () => {
  const [low, middle, high] = DECKS.list.map(deckHeight);
  assert.ok(low && middle && high && low < middle && middle < high);
});

test('a layer is thickest where the craft passes it and hides the view only for a moment', () => {
  for (const { passes, cover } of DECKS.list) assert.ok(Math.abs(deckCover(passes) - cover) < 1e-9);
  let hidden = 0;
  for (let v = 2600; v < 2950; v += 0.5) if (deckCover(v) > 0.84) hidden += 0.5 / voyagePace(v);
  assert.ok(hidden > 0.06 && hidden < 0.25, `it is white for ${hidden.toFixed(2)} s`);
});

test('between the layers and above them the sky is open', () => {
  for (const v of [2650, 2760, 2798, 2835, 2900]) assert.ok(deckCover(v) < 0.02, `the air at ${v} is ${deckCover(v).toFixed(2)} full of cloud`);
});

test('the layers come and go slowly, or while the white hides the change', () => {
  const last = decksShown(2600, new THREE.Vector3()), now = new THREE.Vector3();
  assert.equal(last.length(), 0);
  for (let v = 2601; v < 2950; v++) {
    assert.ok(decksShown(v, now).distanceTo(last) < 0.07 || (deckCover(v) === 1 && deckCover(v - 1) === 1), `a layer jumps at ${v}`);
    last.copy(now);
  }
  assert.equal(now.length(), 0);
});
