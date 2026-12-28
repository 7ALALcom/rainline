import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { freshFrame, type VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { voyageRoom } from '../../../sim/mirage/voyage.ts';
import { buildTrack } from '../../../sim/track.ts';
import { BED, createSeaBed, freshSpot, roomAt, TRENCH, type Spot } from './sea-bed.ts';

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const path: VoyagePath = trip.path, bed = createSeaBed(path), frame = freshFrame();

const line = Array.from({ length: 670 - 40 }, (_, i) => {
  const { point } = path.frame(40 + i, 'down', frame);
  return { v: 40 + i, x: point[0] ?? 0, y: point[1] ?? 0, z: point[2] ?? 0 };
});
const nearest = ({ x, y, z }: Spot, from: number, to: number): { apart: number; v: number } => line.reduce((best, at) => {
  const apart = at.v < from || at.v > to ? Infinity : Math.hypot(at.x - x, at.y - y, at.z - z);
  return apart < best.apart ? { apart, v: at.v } : best;
}, { apart: Infinity, v: 0 });

test('the bottom keeps 7 to 13 metres below the level flight', () => {
  for (let v = 150; v <= 440; v += 3) {
    const { point } = path.frame(v, 'down', frame), y = point[1] ?? 0;
    for (let across = -voyageRoom(v) - BED.craft; across <= voyageRoom(v) + BED.craft; across += 1.5) {
      const clear = y - bed.floor(v, across, freshSpot()).y;
      assert.ok(clear > 7 && clear < 13.5, `${clear.toFixed(1)} m of water under ${v} at ${across}`);
    }
  }
});

test('the banks stay square to the route through rolls and never fold back at either edge', () => {
  const a = freshSpot(), b = freshSpot();
  for (let v = 30; v < BED.lip.at; v++) {
    const { point, forward } = path.frame(v, 'down', frame);
    for (const across of [-BED.wide, BED.wide]) {
      bed.flat(v, across, a);
      bed.flat(v + 1, across, b);
      assert.ok(Math.abs((a.x - (point[0] ?? 0)) * (forward[0] ?? 0) + (a.z - (point[2] ?? 0)) * (forward[2] ?? 0)) < 0.001);
      assert.ok((b.x - a.x) * (forward[0] ?? 0) + (b.z - a.z) * (forward[2] ?? 0) > 0, `fold at ${v}, ${across}`);
    }
  }
});

test('the foot of a building maps back to the same sand when the sub banks', () => {
  const spot = freshSpot();
  for (let v = 130; v < 433; v += 3) for (const across of [-32, -18, 18, 32]) {
    const { x, y, z } = bed.floor(v, across, spot), near = v + 3;
    assert.ok(Math.abs(bed.under(x, z, near) - y) < 0.05, `foundation at ${v}, ${across}`);
  }
});

test('nothing of the bottom reaches into the room of the craft', () => {
  for (let v = 40; v < 446; v += 4) for (let across = -60; across <= 60; across += 3) {
    const at = bed.floor(v, across, freshSpot()), { apart, v: close } = nearest(at, 40, 660);
    assert.ok(apart > (Math.abs(across) < roomAt(v) ? 7 : roomAt(close) - 1), `the floor at ${v}, ${across} comes ${apart.toFixed(1)} m near ${close}`);
  }
});

test('the reef edge falls away behind the craft as it tips over', () => {
  for (let across = -40; across <= 40; across += 4) for (let down = 0; down <= BED.fall.deep; down += 3) {
    const { apart, v } = nearest(bed.fall(across, down, freshSpot()), 440, 664);
    assert.ok(apart > Math.min(roomAt(v), 7.4), `the cliff at ${across}, ${down} m down comes ${apart.toFixed(1)} m near ${v}`);
  }
});

test('the trench closes in on both sides and never touches the craft', () => {
  for (let v = TRENCH.from; v <= TRENCH.to; v += 2) for (let i = 0; i < 48; i++) {
    const { apart, v: close } = nearest(bed.wall(v, i / 48 * Math.PI * 2, freshSpot()), 446, 669);
    assert.ok(apart >= roomAt(close) - 0.2, `the wall at ${v} comes ${apart.toFixed(1)} m near ${close}`);
  }
  for (const side of [0, Math.PI]) {
    assert.ok(bed.radius(500, side) > 45 && bed.radius(600, side) < 24 && bed.radius(640, side) < 17);
  }
});

test('the bed runs on without a jump, and gently beside the road', () => {
  const a = freshSpot(), b = freshSpot(), rise = (v: number, across: number, step: number): number => Math.abs(bed.floor(v, across, a).y - bed.floor(v + step, across, b).y);
  for (let v = 0; v < 440; v += 1.7) for (const across of [-90, -60, -30, -12, 0, 4, 12, 25, 50, 80]) {
    assert.ok(rise(v, across, 0.02) < 0.16, `a jump of ${rise(v, across, 0.02).toFixed(2)} m at ${v}, ${across}`);
    if (Math.abs(across) <= 25) assert.ok(rise(v, across, 0.5) < 0.45, `the sand climbs ${rise(v, across, 0.5).toFixed(2)} m in half a metre at ${v}, ${across}`);
  }
  assert.ok(Math.abs(bed.shelf + 227.2) < 0.5);
});
