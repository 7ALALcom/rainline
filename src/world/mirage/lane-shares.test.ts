import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { laneCentreAt, narrowBeside, narrowMiddle } from '../../../sim/mirage/lanes.ts';
import { besideShare, laneWidth, middleShare } from './lane-shares.ts';
import { ROAD_WEAR, ROAD_WEAR_BODY } from './road-wear.ts';

const run = (glsl: string, across: number, along: number): number => Number(new Function('smoothstep', 'across', 'along', `return ${glsl};`)((from: number, to: number, at: number) => smoothstep(from, to, at), across, along));

test('The wear of the road narrows where its painted lines do', () => {
  for (let station = 1780; station <= 2360; station += 4) {
    assert.ok(Math.abs(run(middleShare('along'), 0, station) - narrowMiddle(station)) < 1e-9, `${station}`);
    for (const side of [1, -1] as const) assert.ok(Math.abs(run(besideShare('across', 'along'), side, station) - narrowBeside(station, side)) < 1e-9, `${station}`);
  }
  assert.ok(ROAD_WEAR_BODY.includes(middleShare('wearAt.y')) && ROAD_WEAR_BODY.includes(besideShare('wearAt.x', 'wearAt.y')));
});

test('The wheel tracks lie where the traffic drives, on three lanes and on two', () => {
  const spanAt = (narrowed: number): number => Number(new Function('mix', 'narrowed', `return ${laneWidth('narrowed')};`)(lerp, narrowed));
  assert.ok(Math.abs(spanAt(0) - ROAD_WEAR.lane) < 1e-9);
  for (let station = 1780; station <= 2360; station += 4) {
    const narrowed = narrowMiddle(station), span = spanAt(narrowed);
    assert.ok(Math.abs(span * (1 - narrowed / 2) - laneCentreAt(station)) < (narrowed > 0 && narrowed < 1 ? 0.06 : 1e-9), `${station}`);
  }
  assert.ok(ROAD_WEAR_BODY.includes(laneWidth('laneNarrow')));
});
