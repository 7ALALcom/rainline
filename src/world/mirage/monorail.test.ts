import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST, WIDTH } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldAt, foldPoint, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { DECK } from './fold-deck.ts';
import { foldSideFrame } from './fold-layout.ts';
import { STREET } from './fold-street.ts';
import { coarseLocator } from './ground-plan.ts';
import { MONORAIL, SHELL, SHELL_NOISE, windowBand } from './monorail.ts';
import { NIGHT } from './night.ts';

const CLEARANCE = { gap: 2, step: 0.5 };

test('the moving waterfront, loop and lower return clear the elevated train and its supporting rail', () => {
  const track = buildTrack(MIRAGE_COAST), locate = coarseLocator(track), frame = { x: 0, z: 0, nx: 1, nz: 0, tx: 0, tz: 1 };
  const roof = MONORAIL.rest + MONORAIL.body.tall, side = MONORAIL.lateral + MONORAIL.body.half;
  assert.equal(NIGHT.beam.lateral, MONORAIL.lateral);
  let nearest = Infinity;
  const measure = (x: number, y: number, z: number): void => {
    const { station } = locate(x, z);
    if (station < NIGHT.from || station > MONORAIL.last) return;
    const base = frameAlong(track, station, frame);
    const lateral = (x - base.x) * base.nx + (z - base.z) * base.nz;
    nearest = Math.min(nearest, Math.hypot(Math.max(0, lateral - side), Math.max(0, y - roof)));
  };
  for (let progress: number = FOLD.rise[0]; progress <= FOLD.sink[1]; progress += CLEARANCE.step) {
    const lift = foldLift(progress);
    for (let d = 0; d <= CROSSING.length; d += DECK.segment) {
      const at = foldAt(d);
      const deck = foldStreetFrame(track, at, 0, progress), verge = foldSideFrame(track, at, 0, progress, -1);
      for (const { point, normal, right, width } of [{ ...deck, width: WIDTH.wall + DECK.curb }, verge]) {
        const y = point.y + lift;
        if (y > roof + STREET.depth + CLEARANCE.gap) continue;
        const x = point.x - right.x * width, z = point.z - right.z * width;
        for (const up of [-STREET.depth, 0, DECK.height]) measure(x + up * normal.x, y + up * normal.y, z + up * normal.z);
      }
    }
  }
  for (let s: number = FOLD.to; s <= FOLD.recover; s += CLEARANCE.step) {
    const { x, y, z } = foldPoint(track, s, -WIDTH.wall - DECK.curb);
    measure(x, y, z);
  }
  assert.ok(Number.isFinite(nearest) && nearest >= CLEARANCE.gap, `${nearest.toFixed(2)} m to the train`);
});

test('the windows of the train show their whole picture, with its top at the roof and its foot at the stripe', () => {
  const band = windowBand(), at = band.getAttribute('position'), uv = band.getAttribute('uv'), heights = Array.from({ length: at.count }, (_, i) => at.getY(i)), middle = (Math.min(...heights) + Math.max(...heights)) / 2;
  assert.ok(Math.max(...heights) - Math.min(...heights) > 1.5 && Math.max(...heights) < MONORAIL.body.tall);
  heights.forEach((height, i) => assert.equal(uv.getY(i), height > middle ? 1 : 0));
  for (const side of [-1, 1]) {
    const along = heights.map((_, i) => i).filter((i) => Math.sign(at.getX(i)) === side).map((i) => uv.getX(i));
    assert.deepEqual([Math.min(...along), Math.max(...along)], [0, 1]);
  }
});

test('the dirt and the joints of the train are written as shader numbers and lie on its shell', () => {
  const text = SHELL_NOISE + SHELL, { soot, joint, band, body, long, window: { bays } } = MONORAIL;
  assert.doesNotMatch(text, /NaN|undefined|Infinity/);
  assert.doesNotMatch(text, /(?<![\w.])\d+(?![\w.])/);
  assert.ok(soot.skirt[0] < soot.skirt[1] && soot.sill[1] < soot.sill[0] && soot.eave[0] < soot.eave[1] && soot.eave[1] < body.tall && band[0] < band[1]);
  for (const [i, door] of joint.doors.entries()) assert.ok(Math.abs(door - (0.5 - (1.5 + i * 4) / bays) * long * 0.97) < 0.1, `${door}`);
});
