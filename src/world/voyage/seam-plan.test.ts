import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARK, VOYAGE } from '../../../sim/mirage/voyage.ts';
import { inWhite, SEAMS, seamShare } from './seam-plan.ts';

test('a cover closes and opens without a jump', () => {
  for (const seam of SEAMS) {
    let last = seamShare(seam, seam.at - seam.before);
    assert.equal(last, 0);
    for (let v = seam.at - seam.before; v <= seam.at + seam.after; v += 0.5) {
      const share = seamShare(seam, v);
      assert.ok(Math.abs(share - last) < 0.04, `${seam.kind} at ${v} m`);
      last = share;
    }
    assert.equal(last, 0);
    assert.equal(seamShare(seam, seam.at), 1);
  }
});

test('the instruments step back in the white of the core and of the clouds, nowhere else', () => {
  assert.ok(inWhite(VOYAGE.centre) && inWhite(MARK.wings));
  for (const v of [null, 0, MARK.bites, MARK.crystals[0], MARK.lava[0], MARK.core[0], MARK.core[1], MARK.bursts, MARK.space, MARK.glides, VOYAGE.metres]) assert.ok(!inWhite(v), `${v} m`);
});
