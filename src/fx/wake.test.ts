import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCraft, FLOAT } from '../../sim/mirage/craft.ts';
import { SEA_LEVEL } from '../../sim/mirage/sky-way.ts';
import { CRAFT_LIGHT, craftUniforms, LIES_ON_WATER } from './craft-light.ts';
import { createCraftTrail, TRAIL } from './craft-trail.ts';
import { createSeaTextures, SEA_TEXTURES } from './sea-textures.ts';
import { RING, RING_SHADERS } from './splash-ring.ts';
import { SPRAY_SOURCES } from './spray-shape.ts';
import { HULLS } from './twin-hulls.ts';
import { buildWakes, MEETS, WAKE, WAKE_SHADERS, wakeGeometry, wakeRows } from './wake.ts';

test('the wake is one ribbon with close rows behind the stern and a row for every sample further back', () => {
  const rows = wakeRows(), geometry = wakeGeometry(4, [0, 0.5, 1, 2]);
  assert.equal(geometry.getAttribute('position').count, 5 * 4);
  assert.equal(geometry.getIndex()?.count, 4 * 3 * 6);
  assert.equal(rows[0], 0);
  assert.equal(rows.at(-1), TRAIL.samples - 1);
  for (let i = 1; i < rows.length; i++) assert.ok((rows[i] ?? 0) > (rows[i - 1] ?? 0) && (rows[i] ?? 0) - (rows[i - 1] ?? 0) <= 1.01);
  assert.ok(((rows[20] ?? 9) - (rows[19] ?? 0)) * TRAIL.step < 0.35);
});

test('when the trail grows by a sample every row takes the place of an older one, so the water does not wobble', () => {
  const rows = wakeRows(), places = new Set(rows.map((back) => back.toFixed(4)));
  assert.equal(places.size, rows.length);
  assert.ok(rows.every((back) => back < 1 || places.has((back - 1).toFixed(4))));
  assert.ok(rows.length < TRAIL.samples * 1.6);
  assert.match(WAKE_SHADERS.vertex, /way = mix\(headed\(near, last\), headed\(/);
});

test('the water a boat has left lies at the same place, with the same age and the same pattern, at 30, 60 and 144 pictures a second', () => {
  const { samples } = TRAIL, wide = samples * 4, until = 4, bend = 0.25, radius = FLOAT.speed / bend;
  const place = (time: number): readonly [number, number] => [radius * (1 - Math.cos(time * bend)), radius * Math.sin(time * bend)];
  const left = [30, 60, 144].map((rate) => {
    const trail = createCraftTrail(), texels = trail.texture.image.data as Float32Array;
    for (let i = 0; i <= until * rate; i++) {
      const time = i / rate, [x, z] = place(time);
      trail.record(0, { x, y: SEA_LEVEL, z, yaw: time * bend, pitch: 0, roll: 0, speed: FLOAT.speed, airborne: false, craft: { ...createCraft(), kind: 'boat', afloat: 1 } }, time, 1 / rate);
    }
    const { head, count } = trail.states[0] ?? { head: 0, count: 0 };
    const at = (row: number, back: number, value: number): number => texels[row * wide + (head - back + samples) % samples * 4 + value] ?? NaN;
    return [0.1, 0.4, 1.1, 2.6].map((age) => {
      let back = 0;
      while (back < count - 2 && at(1, back + 1, 1) > until - age) back++;
      const share = (at(1, back, 1) - until + age) / (at(1, back, 1) - at(1, back + 1, 1)), between = (row: number, value: number): number => at(row, back, value) * (1 - share) + at(row, back + 1, value) * share;
      const [x, z] = place(until - age);
      assert.ok(Math.hypot(between(0, 0) - x, between(0, 2) - z) < 0.01, `${rate} ${age}`);
      return between(1, 0);
    });
  });
  for (const metres of left) metres.forEach((metre, i) => assert.ok(Math.abs(metre - (left[1]?.[i] ?? NaN)) < 0.02, `${metre}`));
});

test('the wake of a fast boat is long enough to be seen for 150 metres', () => {
  const metres = (TRAIL.samples - 1) * TRAIL.step * WAKE.tail[0], seconds = 150 / FLOAT.speed;
  assert.ok(metres > 150);
  assert.ok(Math.exp(-seconds / WAKE.arms.foamLasts) * WAKE.arms.foam > 0.25);
});

test('each hull has a bow wave on its outer side, which breaks into patches after about a length of the boat, and the two on the inner sides meet in a ridge behind the boat', () => {
  const { arms, inwards, mound, gap, track, core } = WAKE;
  assert.deepEqual([arms.from, inwards.from], [SPRAY_SOURCES.tip.from[0], SPRAY_SOURCES.edge.from[0]]);
  assert.ok(MEETS > 4 && MEETS < 10 && mound.rises[0] < MEETS && mound.rises[1] > MEETS && inwards.lasts * FLOAT.speed > MEETS);
  assert.ok(Math.exp(-(MEETS + WAKE.stern) / FLOAT.speed / inwards.foamLasts) * inwards.foam > 0.6);
  assert.ok(gap.at - gap.wide >= HULLS.jet.at[0] - 0.01 && gap.at + gap.wide <= HULLS.inner + 0.01 && gap.settles[1] <= MEETS);
  assert.ok(track.at - track.wide > HULLS.inner && track.at + track.wide < HULLS.outer && track.closes[1] < MEETS && core.half[0] < arms.from);
  const [from, to] = WAKE.breaks.after.map((seconds) => seconds * FLOAT.speed);
  assert.ok((from ?? 0) < 4.5 && (to ?? 0) > 4.5 && (to ?? 0) < 9);
});

test('close to the stern the foam is closed, further back it opens', () => {
  assert.ok(WAKE.core.foam[0] > 1 && WAKE.core.foam[1] < 0.75);
  const wakes = buildWakes(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.equal(wakes.length, TRAIL.bodies);
  assert.ok(wakes.every(({ renderOrder }) => renderOrder < 0));
  for (const text of Object.values(WAKE_SHADERS)) assert.doesNotMatch(text, /undefined|NaN|\[object/);
});

test('the churned water stands in heaps: flat under the end of the jet, high some metres further back, never below the sea and gone after some seconds', () => {
  const { churn, jets, mound } = WAKE, high = churn.high * (1 - churn.floor), pump = WAKE.stern + HULLS.jet.at[2];
  assert.ok(high > 0.2 && high < 0.5 && high * churn.near < 0.08 && pump < 0);
  assert.ok(churn.rises[1] > 3 && jets.rises[1] > -pump && mound.rises[0] > -pump);
  assert.match(WAKE_SHADERS.vertex, /max\(heap - [\d.]+, 0\.0\) \* heapHigh\(/);
  assert.ok(Math.exp(-5 / Math.max(churn.lasts, mound.lasts)) < 0.05);
});

test('young foam lies in long streaks that carry the light of the low sun, old foam is an even lace with slopes of its own, and five reads are enough for both', () => {
  const { churn, lace } = WAKE, reads = (name: string): number => WAKE_SHADERS.fragment.split(`texture2D(${name},`).length - 1;
  assert.deepEqual([reads('tChurn'), reads('tFoam'), reads('tSpray')], [3, 2, 0]);
  assert.ok(SEA_TEXTURES.churn[1] >= SEA_TEXTURES.churn[0] * 4 && churn.long[1] > churn.long[0] * 4);
  assert.ok(lace.old[0] * FLOAT.speed > 10 && lace.old[1] < WAKE.core.lasts);
  assert.ok(lace.soft > 0.25 && churn.soft > 0.25);
});

test('dense foam never closes into one even white: threads that run with the wake open it and shade it, and it stays as bright as it was', () => {
  const { threads, churn, core } = WAKE, [wide, long] = threads.tile, lowest = -threads.order / 2, closes = 1 - threads.most - churn.soft / 2, usual = 1 - (threads.folds[0] + threads.folds[1]) / 2;
  assert.ok(lowest < closes - 0.1, 'also where the foam is thickest some of the threads lie open');
  assert.ok(core.foam[0] > threads.dense[1] && threads.dense[0] >= 0.5 && threads.deep < 0.5);
  assert.ok(Math.abs((threads.deep + (1 - threads.deep) * usual) * threads.gain - 1) < 0.06);
  assert.ok(long >= wide * 8 && long < churn.long[1] / 4, 'slim, and shorter than the streaks, so that no edge runs straight for long');
  const shifted = wide * threads.sweeps / long;
  assert.ok(shifted > 0.1 && shifted < 0.4, 'no thread lies beside its own repeat');
});

test('right behind the stern, where the picture is hardly blurred, the threads are broad soft folds and no thin grey veins', () => {
  const { soft, folds, deep, gain } = WAKE.threads, breadth = ([from, to]: readonly [number, number]): number => to - from;
  assert.ok(breadth(soft.folds) > breadth(folds) * 2 && soft.deep > deep && soft.until[0] > 1 && soft.until[1] < MEETS);
  assert.ok(Math.abs((soft.deep + (1 - soft.deep) / 2) * gain - 1) < 0.15);
  for (let share = 0; share <= 1; share += 0.1) assert.ok(THREE.MathUtils.lerp(soft.folds[0], folds[0], share) < THREE.MathUtils.lerp(soft.folds[1], folds[1], share));
});

test('thin foam and milky water lie in the dark gaps from the stern on, and the gaps stay visible beside the lanes', () => {
  const { thin, gap, light, hollow, aerated } = WAKE, { sun, sky } = CRAFT_LIGHT;
  assert.ok(thin.from[0] < 0 && thin.from[1] <= 0.3 && thin.until[0] >= 1 && thin.until[1] < MEETS);
  assert.ok(thin.most < 0.7 && thin.most > 0.4 && thin.airy <= 1 && gap.bare > 0.5);
  aerated.day.forEach((value, i) => assert.ok(value > (hollow.day[i] ?? 1) * 2 && value < light.white * ((sky.day[i] ?? 0) * light.under + (sun.day[i] ?? 0) * 0.2) / 2));
});

test('the foam in full sun stays well below white, its folds are darker, and it shares the blur of the sea it lies on', () => {
  const { white, most, shade, dull } = WAKE.light, { sun, sky } = CRAFT_LIGHT, lit = sun.day.map((value, i) => white * WAKE.threads.gain * (value * most + (sky.day[i] ?? 0))), folds = sky.day.map((value) => white * value * shade);
  assert.ok(Math.max(...lit) < 0.6 && Math.max(...folds) < Math.min(...lit) / 5 && dull < 1);
  const [wake] = buildWakes(craftUniforms(createCraftTrail(), createSeaTextures())), material = wake?.material;
  assert.ok(material instanceof THREE.ShaderMaterial && material.blendEquationAlpha === THREE.AddEquation && material.blendAlpha === LIES_ON_WATER.blendAlpha);
});

test('the near side of a bow wave hides its far side, and no two wakes lie at one height', () => {
  const wakes = buildWakes(craftUniforms(createCraftTrail(), createSeaTextures()));
  assert.ok(wakes.every(({ material }) => material instanceof THREE.ShaderMaterial && material.depthWrite && material.side === THREE.DoubleSide));
  assert.ok(RING.lift > WAKE.lift && RING.lift < WAKE.lift + WAKE.apart);
  for (const { vertex } of [WAKE_SHADERS, RING_SHADERS]) assert.ok(vertex.includes(`float(uBody) * ${WAKE.apart} `));
});

test('the crest of a bow wave is wider than a column of the ribbon where it begins', () => {
  const column = (WAKE.arms.from + WAKE.room[0]) * 2 / WAKE.columns, slimmest = WAKE.arms.wide[0] * 0.62;
  assert.ok(slimmest > column, String([slimmest, column]));
});
