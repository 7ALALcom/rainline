import assert from 'node:assert/strict';
import test from 'node:test';
import { lerp, mod } from '../../../sim/math.ts';
import { COURSE_METRES, courseHeight, MIRAGE_COAST, STATION, WIDTH } from '../../../sim/mirage/course.ts';
import { edgeLineAt } from '../../../sim/mirage/lanes.ts';
import { LOOSE_GROUND, looseShare } from '../../../sim/mirage/loose-ground.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import { SWELL } from '../../../sim/mirage/swell.ts';
import { buildTrack } from '../../../sim/track.ts';
import { GROUND } from './ground.ts';
import { VERGE } from './ground-plan.ts';
import { ROAD_WEAR_BODY } from './road-wear.ts';
import { groundBeside, looseBeside, SHOULDER, shoulderEdge, shoulderStrips } from './shoulder.ts';
import { waysOf } from './way-deck.ts';

const track = buildTrack(MIRAGE_COAST), line = planRaceLine(track), lineAt = (station: number): number => line.offsetAt(mod(station, track.length));

test('The ground grows in from the verge and back out to it, without a jump in the edge of the asphalt', () => {
  for (const span of SHOULDER.spans) {
    const edgeAt = shoulderEdge(span, lineAt), verge = VERGE.from + SHOULDER.grain;
    assert.ok(Math.abs(edgeAt(span.from) - verge) < 1e-9 && Math.abs(edgeAt(span.until) - verge) < 1e-9);
    for (let station = span.from; station < span.until; station += 0.5) assert.ok(Math.abs(edgeAt(station + 0.5) - edgeAt(station)) < 0.16, `${station}`);
    assert.equal(looseShare(span, (span.from + span.until) / 2), 1);
  }
});

test('Asphalt is left beside the painted line, and wherever the racing line runs wide', () => {
  for (const span of SHOULDER.spans) {
    const edgeAt = shoulderEdge(span, lineAt);
    for (let station = span.from; station <= span.until; station++) {
      const edge = edgeAt(station);
      assert.ok(edge > edgeLineAt(station, span.side) + GROUND.lineWidth / 2 + 0.3, `${station}: ${edge}`);
      assert.ok(edge >= span.side * lineAt(station) + SHOULDER.clear - 1e-9 && edge <= VERGE.from + SHOULDER.grain + 1e-9, `${station}: ${edge}`);
    }
  }
});

test('The ground stays clear of the slip road, the curling plates and the tunnel', () => {
  const paved = waysOf(track).bridge.track.relief?.paved;
  assert.ok(paved);
  for (const { side, from, until } of SHOULDER.spans) {
    for (let station = from; station <= until; station += 2) for (let lateral = 7; lateral <= WIDTH.wall; lateral += 0.9) assert.equal(paved(mod(station, COURSE_METRES), side * lateral), false, `${station}: ${lateral}`);
    assert.ok(until < SWELL.from || from > COURSE_METRES && until < COURSE_METRES + STATION.tunnelFrom);
    assert.ok(from > STATION.shoreFrom + SHOULDER.grows);
  }
});

test('The strips lie on the road, crests included, and face up', () => {
  const strips = shoulderStrips(track), place = strips.getAttribute('position'), normal = strips.getAttribute('normal'), uv = strips.getAttribute('uv'), across = strips.getAttribute('aAcross');
  const wide = SHOULDER.shares.length + SHOULDER.covers.length + 1;
  assert.equal(across.count, place.count);
  let row = 0;
  for (const span of SHOULDER.spans) {
    const { side, from, until } = span, edgeAt = shoulderEdge(span, lineAt);
    for (const last = row + Math.ceil((until - from) / SHOULDER.step); row <= last; row++) {
      const station = uv.getY(row * wide), edge = edgeAt(station), at = Array.from({ length: wide }, (_, k) => row * wide + (side > 0 ? k : wide - 1 - k));
      SHOULDER.shares.forEach((share, k) => {
        const i = at[k] ?? 0, away = lerp(edge - SHOULDER.under, VERGE.from, share);
        const road = courseHeight(mod(station, COURSE_METRES), side * away, 0), over = place.getY(i) - road;
        assert.ok(Math.abs(across.getX(i) - (away + VERGE.from + SHOULDER.grain - edge)) < 1e-3, `${station}: ${across.getX(i)}`);
        assert.ok(over > 0.005 && over < 0.02, `${station}: ${over}`);
        assert.ok(normal.getY(i) > 0.9, `${station}: ${normal.getY(i)}`);
      });
      const reach = at.map((i) => across.getX(i));
      assert.ok(reach.every((metres, k) => k === 0 || metres > (reach[k - 1] ?? 0)), `${station}`);
      assert.ok((reach[0] ?? 0) < VERGE.from, `${station}: the strip starts under the edge it shows`);
      assert.ok((reach[wide - 1] ?? 0) > VERGE.from + 1.5, `${station}`);
    }
  }
  assert.equal(row * wide, place.count);
});

test('The wheels raise dust where the drawn ground lies, give or take the wander of its edge', () => {
  assert.ok(Math.abs(LOOSE_GROUND.verge - VERGE.from - SHOULDER.grain) < 1e-9);
  for (const span of SHOULDER.spans) {
    const edgeAt = shoulderEdge(span, lineAt), wander = SHOULDER.wanders.reduce((sum, [, metres]) => sum + metres / 2, 0);
    for (let station = span.from + SHOULDER.grows; station < span.until - SHOULDER.grows; station += 3) assert.ok(edgeAt(station) > span.edge - wander, `${station}`);
  }
});

test('On the sea side the ground follows the verge that is already there', () => {
  assert.equal(groundBeside(-1, VERGE.from), VERGE.lift);
  assert.equal(groundBeside(-1, 11.6), 0.03);
  assert.ok(Math.abs(groundBeside(-1, 12) - 0.04) < 1e-9);
  assert.equal(groundBeside(-1, 20), -0.06);
});

test('Dust lies on the asphalt beside the loose ground only', () => {
  const sides = looseBeside('across', 'along');
  assert.ok(ROAD_WEAR_BODY.includes(looseBeside('wearAt.x', 'wearAt.y')));
  assert.equal(sides.split('smoothstep(').length - 1, SHOULDER.spans.length * 2);
});
