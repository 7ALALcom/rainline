import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bombOver, bombs, BOMBS } from './space-bombs.ts';
import { boltPieces } from './space-bolts.ts';
import { ashRise, BURST, flashAt, FLASHES, lipAt } from './space-burst.ts';
import { voyageRoom } from '../../../sim/mirage/voyage.ts';

test('lightning strikes a few times, fades softly and is dark for most of the way', () => {
  let lit = 0, last = Array.from({ length: FLASHES }, () => 0);
  for (let v = BURST.shows[0]; v < BURST.shows[1]; v++) {
    const now = last.map((_, i) => flashAt(v, i));
    now.forEach((value, i) => assert.ok(value >= 0 && value <= 1 && Math.abs(value - (last[i] ?? 0)) < 0.32, `flash ${i} jumps at ${v}`));
    if (Math.max(...now) > 0.3) lit++;
    last = now;
  }
  assert.ok(lit > 20 && lit < (BURST.shows[1] - BURST.shows[0]) / 2, `${lit} m of lightning`);
  assert.deepEqual(last.map((_, i) => flashAt(BURST.shows[1], i)), last.map(() => 0));
});

test('the bolts stay on the wall of ash', () => {
  const pieces = boltPieces();
  assert.ok(pieces.length > 200 && pieces.length < 1600);
  for (const { from, to } of pieces) assert.ok(Math.min(from[2], to[2]) > voyageRoom(2620) + 2.7);
});

test('the craft leaves the ash behind on one side first', () => {
  const side = BURST.lip.turn, rises = (v: number): number => ashRise(BURST.starts + (v - BURST.shows[0]));
  assert.ok(lipAt(side) < lipAt(side + Math.PI) - 10);
  assert.ok(rises(2700) - rises(2600) < 80);
});

test('lava bombs fly past the craft and never through it', () => {
  const list = bombs(BOMBS.count.desktop);
  assert.ok(bombs(BOMBS.count.phone).length < list.length);
  for (const { out, size } of list) assert.ok(out - size * 1.5 > voyageRoom(2700) + 2.7, `a bomb flies ${out.toFixed(1)} m beside the way`);
  const beside = list.filter((bomb) => Array.from({ length: 40 }, (_, i) => bombOver(bomb, 2592 + i * 4)).some((over) => Math.abs(over) < 30));
  assert.ok(beside.length > list.length / 2, `${beside.length} bombs fly beside the craft`);
});
