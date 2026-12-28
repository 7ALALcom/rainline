import assert from 'node:assert/strict';
import test from 'node:test';
import { buildTrack, frameAlong } from '../track.ts';
import { MIRAGE_COAST } from './course.ts';
import { createWays, SEA_LEVEL } from './sky-way.ts';
import { freshFrame, halfOf, type Half } from './voyage-path.ts';
import { MARK, PACE, ROOM, realmAt, smoothAt, VOYAGE, voyageKind, voyagePace, voyageRoom, voyageSeconds, voyageShare } from './voyage.ts';
import { createVoyageWay } from './voyage-way.ts';

const main = buildTrack(MIRAGE_COAST), sky = createWays(main).sky, way = createVoyageWay(main, sky), { path } = way, frame = freshFrame(), next = freshFrame();
const dot = (a: Float64Array, b: Float64Array): number => (a[0] ?? 0) * (b[0] ?? 0) + (a[1] ?? 0) * (b[1] ?? 0) + (a[2] ?? 0) * (b[2] ?? 0);

test('the path leaves the sea and comes back to the slipway exactly where the flat line does', () => {
  const flat = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  for (const [v, y] of [[0, path.heights.from], [VOYAGE.metres, path.heights.to]] as const) {
    const { x, z, tx, tz } = frameAlong(way.track, VOYAGE.dives + v, flat);
    path.frame(v, halfOf(v), frame);
    assert.ok(Math.hypot((frame.point[0] ?? 0) - x, (frame.point[1] ?? 0) - y, (frame.point[2] ?? 0) - z) < 0.05, `${v}: ${[...frame.point].map((n) => n.toFixed(2)).join(' ')}`);
    assert.ok((frame.forward[0] ?? 0) * tx + (frame.forward[2] ?? 0) * tz > 0.995, `${v}`);
  }
  assert.equal(path.heights.from, SEA_LEVEL);
});

test('every metre of the path moves one metre on, with square axes and no sudden bend', () => {
  for (const [half, from, to] of [['down', 0, VOYAGE.centre + VOYAGE.past], ['home', VOYAGE.centre - VOYAGE.past, VOYAGE.metres]] as const satisfies readonly (readonly [Half, number, number])[]) {
    for (let v: number = from; v < to; v++) {
      path.frame(v, half, frame);
      path.frame(v + 1, half, next);
      const metres = Math.hypot((next.point[0] ?? 0) - (frame.point[0] ?? 0), (next.point[1] ?? 0) - (frame.point[1] ?? 0), (next.point[2] ?? 0) - (frame.point[2] ?? 0));
      assert.ok(metres > 0.93 && metres < 1.13, `${half} ${v}: ${metres.toFixed(3)} m`);
      assert.ok(Math.abs(dot(frame.left, frame.up)) < 0.01 && Math.abs(dot(frame.left, frame.forward)) < 0.01 && Math.abs(dot(frame.up, frame.forward)) < 0.01, `${half} ${v}`);
      const bend = Math.acos(Math.min(1, dot(frame.forward, next.forward))) * 180 / Math.PI;
      assert.ok(bend < 1.4, `${half} ${v}: ${bend.toFixed(2)} degrees in a metre`);
    }
  }
});

test('the drill banks through two switchbacks and enters the geode and lava rooms on axis', () => {
  for (const [start, end] of [[790, 892], [2300, 2402]] as const) {
    assert.ok(dot(path.frame(start, halfOf(start), frame).forward, path.frame(end, halfOf(end), next).forward) < Math.cos(Math.PI / 4));
  }
  for (const [start, end] of [MARK.crystals, MARK.lava]) {
    for (let v = start; v <= end; v++) assert.ok((path.frame(v, 'down', frame).forward[1] ?? 0) < -0.999);
  }
});

test('the centre of the earth is a straight run on both sides, so the change of frames cannot show', () => {
  for (const half of ['down', 'home'] as const) {
    const heading = freshFrame();
    path.frame(VOYAGE.centre, half, heading);
    for (let v = VOYAGE.centre - 60; v <= VOYAGE.centre + 60; v += 5) assert.ok(dot(path.frame(v, half, frame).forward, heading.forward) > 0.999, `${half} ${v}`);
    assert.ok(Math.abs(heading.forward[1] ?? 0) > 0.999, `${half} is vertical`);
  }
  assert.ok((path.frame(VOYAGE.centre, 'down', frame).forward[1] ?? 0) < 0 && (path.frame(VOYAGE.centre, 'home', next).forward[1] ?? 0) > 0);
});

test('the trip takes about a minute and its share of the lap never outruns the road', () => {
  assert.ok(voyageSeconds() > 55 && voyageSeconds() < 72, `${voyageSeconds()}`);
  assert.ok(way.metres / voyageSeconds() < 52, `${way.metres / voyageSeconds()} m/s of race`);
  assert.equal(voyageShare(0), 0);
  assert.ok(Math.abs(voyageShare(VOYAGE.metres) - 1) < 1e-9);
  assert.ok(Math.abs(way.raced(VOYAGE.dives) - sky.toMain(VOYAGE.dives)) < 0.01);
  assert.ok(Math.abs(way.raced(VOYAGE.dives + VOYAGE.metres) - main.length - sky.toMain(VOYAGE.lands)) < 0.01);
});

test('pace and room follow their marks without overshooting', () => {
  for (const [keys, read] of [[PACE, voyagePace], [ROOM, voyageRoom]] as const) {
    const values = keys.map(([, value]) => value), least = Math.min(...values), most = Math.max(...values);
    for (const [at, value] of keys) assert.ok(Math.abs(read(at) - value) < 1e-9);
    for (let v = 0; v <= VOYAGE.metres; v += 3) assert.ok(read(v) >= least - 1e-9 && read(v) <= most + 1e-9);
  }
  assert.equal(smoothAt([[0, 1], [1, 3]], 2), 3);
});

test('each stretch has its vehicle and its world', () => {
  assert.deepEqual([0, 100, 900, 3000, 4800].map(voyageKind), ['boat', 'sub', 'drill', 'ship', 'plane']);
  assert.deepEqual([100, 900, 3000, 4800].map(realmAt), ['sea', 'earth', 'space', 'home']);
  assert.ok(MARK.under < MARK.reef && MARK.edge < MARK.shaft && MARK.bites < MARK.crystals[0] && MARK.crystals[1] < MARK.lava[0] && MARK.lava[1] < MARK.core[0] && MARK.core[1] < MARK.bursts && MARK.space < MARK.falls);
});
