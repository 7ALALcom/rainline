import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldAt, foldCross, lowerStation } from '../../../sim/mirage/fold-ride.ts';
import { TURN } from '../../../sim/mirage/world.ts';
import { LAMPS } from './finish.ts';
import { duskLamps, fixtureShare, NIGHT } from './night.ts';
import { WEATHERING } from './weathering.ts';

const BAKED_AT = 1560;
const SWEEP = { step: 0.5, margin: 0.55, headroom: 2.4, sign: [6.1, 8.9], board: 0.2 } as const;

test('the folding road and its outer lanes clear the street lights and gantries before driving back underneath', () => {
  const fixtures: { at: number; low: number; high: number }[] = NIGHT.gantries.map((station) => ({ at: station + SWEEP.board, low: SWEEP.sign[0], high: SWEEP.sign[1] }));
  for (let at: number = LAMPS.streetFrom; at < FOLD.recover; at += LAMPS.streetSpacing) {
    if (at >= NIGHT.from) fixtures.push({ at, low: NIGHT.lamp.height, high: NIGHT.lamp.height });
  }
  for (let progress: number = FOLD.rise[1]; progress <= FOLD.sink[1]; progress += SWEEP.step) {
    const lift = foldLift(progress);
    for (let d = 0; d < CROSSING.length; d += SWEEP.step) {
      const { along, y } = foldCross(foldAt(d), progress), level = y + lift;
      if (level < 0 || level > SWEEP.sign[1] + SWEEP.margin) continue;
      for (const { at, low, high } of fixtures) {
        if (Math.abs(along - at) > SWEEP.margin || level > high + SWEEP.margin || level + SWEEP.headroom < low) continue;
        assert.equal(fixtureShare(progress, at), 0, `fixture ${at} at ${progress}`);
      }
    }
    for (const { at } of fixtures) if (progress >= FOLD.to && Math.abs(lowerStation(progress) - at) <= SWEEP.margin) {
      assert.equal(fixtureShare(progress, at), 1, `fixture ${at} missing on return`);
    }
  }
  for (const { at } of fixtures) assert.equal(fixtureShare(BAKED_AT, at), 1);
});

test('street lamps are out in the last sun, wake while it goes down and burn fully all night', () => {
  assert.equal(duskLamps(TURN.nightFrom), 0);
  assert.equal(duskLamps(TURN.nightTo), 1);
  assert.equal(duskLamps(BAKED_AT), 1);
  let before = 0;
  for (let station: number = TURN.nightFrom; station <= TURN.nightTo; station++) {
    const now = duskLamps(station);
    assert.ok(now >= before && now - before < 0.03, `${station}`);
    before = now;
  }
});

test('the joints of the high rail lie where two pieces meet, clear of its pillars, and no lift line crosses rail or pillar head', () => {
  const { beam } = NIGHT, { lifts } = WEATHERING.cast, half = 0.85, away = (at: number, from: number, every: number): number => Math.abs((((at - from) / every + 0.5) % 1 + 1) % 1 - 0.5) * every;
  for (let post = 16; post < 600; post += beam.every) assert.ok(away(post, beam.from + beam.metres / 2, beam.metres) > half + 0.1, `${post}`);
  for (const [low, top] of [[beam.y - beam.depth / 2, beam.y + beam.depth / 2 + 0.14], [beam.y - 2.1, beam.y - 0.9]] as const) for (let y = low; y <= top; y += 0.01) assert.ok(away(y, lifts.from, lifts.every) > 0.02, y.toFixed(2));
});

test('the glass of a lamp that is out is grey and far darker than its light', () => {
  const { glass } = NIGHT.dusk;
  assert.ok(Math.max(...glass) - Math.min(...glass) < 0.05);
  for (const { colour } of [NIGHT.lamp, NIGHT.bulb]) assert.ok(Math.min(...colour) > Math.max(...glass) * 3);
});
