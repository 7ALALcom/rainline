import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clamp } from '../../../sim/math.ts';
import { VOYAGE } from '../../../sim/mirage/voyage.ts';
import { BORE, cutAt, drillingAt, faceAt, freshFace, LAYERS, moodAt, RUNS, STAYS, THROAT, throatRadius, type MoodMix } from './earth-plan.ts';

test('the layers and the runs of the drill follow each other downwards', () => {
  for (let i = 1; i < LAYERS.length; i++) assert.ok((LAYERS[i]?.at ?? 0) > (LAYERS[i - 1]?.at ?? 0));
  for (let i = 1; i < RUNS.length; i++) assert.ok((RUNS[i]?.from ?? 0) > (RUNS[i - 1]?.to ?? 0));
});

test('the rock face stands ahead of the craft and gives way before the craft reaches it', () => {
  const face = freshFace();
  for (const run of RUNS) {
    for (let v = run.from; v < run.to - BORE.reach - 7; v += 0.5) {
      faceAt(run, v, face);
      assert.ok(face.at - v > 5 && face.open === 0, `closed at ${v}`);
      assert.ok(cutAt(v) >= v + 5);
    }
    assert.equal(faceAt(run, run.to, face).open, 1);
  }
});

test('the drilled tube grows with the face and never appears or goes in one piece', () => {
  const step = 0.1, standing = (v: number): number => RUNS.reduce((metres, { from, to }) => metres + clamp(cutAt(v), from, to) - from, 0);
  let last = standing(BORE.starts);
  for (let v: number = BORE.starts; v < VOYAGE.centre; v += step) {
    const now = standing(v);
    assert.ok(now >= last - 1e-9 && now - last < 1, `tube at ${v}: ${last} to ${now}`);
    last = now;
  }
  assert.equal(last, RUNS.reduce((metres, { from, to }) => metres + to - from, 0));
});

test('the drill and the light change without a jump', () => {
  const mix: MoodMix = { from: 'clay', to: 'clay', share: 0 };
  let last = drillingAt(660), weights = new Map<string, number>();
  for (let v = 660; v < VOYAGE.metres; v += 0.1) {
    const now = drillingAt(v), { from, to, share } = moodAt(v, mix), next = new Map([[to, share]]);
    next.set(from, (from === to ? share : 0) + 1 - share);
    assert.ok(Math.abs(now - last) < 0.05, `drill at ${v}`);
    if (Math.abs(v - VOYAGE.centre) > 0.3) for (const [name, weight] of next) assert.ok(Math.abs(weight - (weights.get(name) ?? 0)) < 0.05 || v < 660.1, `${name} at ${v}`);
    last = now;
    weights = next;
  }
  for (let i = 1; i < STAYS.length; i++) assert.ok((STAYS[i]?.from ?? 0) >= (STAYS[i - 1]?.to ?? 0));
});

test('the throat leaves room for the craft and widens at the crater', () => {
  for (let v = THROAT.from; v <= THROAT.to; v += 1) assert.ok(throatRadius(v) > 11);
  assert.ok(throatRadius(THROAT.to) > 40);
});
