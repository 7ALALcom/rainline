import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAUGES } from './gauges.ts';
import { SMUDGE, SMUDGE_DECLARE, SMUDGE_LAID, SMUDGE_PAPER } from './smudge.ts';

test('the dirt on the glass is dull and thin, so the figures stay readable through it', () => {
  const { colour, limit, film, rim, print, speck } = SMUDGE;
  assert.ok(Math.max(...colour) < 0.45 && colour[0] > colour[1] && colour[1] > colour[2]);
  assert.ok(film.most + rim.most + print.most > limit && limit <= 0.3 && speck.most < 0.7);
  assert.ok(speck.share < 0.35 && speck.size[1] < speck.cell / 4);
});

test('fingers touched the screen inside its frame, and most of them beside the gear', () => {
  const [wide, tall] = SMUDGE.screen;
  assert.ok(SMUDGE.prints.filter(([x]) => x > 0.6).length >= SMUDGE.prints.length / 2);
  for (const [x, y, turn, long] of SMUDGE.prints) {
    const across = SMUDGE.print.half * Math.hypot(Math.cos(turn), long * Math.sin(turn)), down = SMUDGE.print.half * Math.hypot(Math.sin(turn), long * Math.cos(turn));
    assert.ok(x * wide > across && (1 - x) * wide > across && y * tall > down * 0.8 && (1 - y) * tall > down * 0.8, `${x} ${y}`);
  }
});

test('the paper of a dial has yellowed in places and never turns darker than its shade', () => {
  const { old, fresh } = SMUDGE.paper;
  assert.ok(old[0] > old[1] && old[1] > old[2] && Math.min(...old) > GAUGES.paper.dark && fresh < 1.1);
});

test('the shader measures its steps before it branches and names nothing that is not a number', () => {
  for (const text of [SMUDGE_DECLARE, SMUDGE_LAID, SMUDGE_PAPER]) assert.doesNotMatch(text, /NaN|undefined|fwidth|dFdx|\bpatch\b|\bsample\b/);
});
