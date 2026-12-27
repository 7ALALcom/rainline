import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING } from '../../../sim/mirage/fold-ride.ts';
import { FOLD_SLABS, FOLD_SLABS_LAID, slabChance } from './fold-slabs.ts';

const chance = new Function('x', 'y', `const { sin } = Math, fract = (value) => value - Math.floor(value); return ${slabChance('x', 'y')};`) as (x: number, y: number) => number;
const wide = Math.ceil(BLOCKS.width / FOLD_SLABS.size[0]), long = Math.ceil(CROSSING.length / FOLD_SLABS.size[1]);

test('every slab of the pavement shows its own piece of the photo, so no stain comes back in a row', () => {
  const pieces = new Set<string>();
  let last = 0, change = 0, count = 0, sum = 0;
  for (let x = -wide; x < wide; x++) for (let y = 0; y < long; y++) {
    const own = chance(x, y);
    pieces.add(`${own.toFixed(2)} ${chance(y, x).toFixed(2)}`);
    change += Math.abs(own - last);
    sum += own;
    count++;
    last = own;
  }
  assert.ok(pieces.size > count * 0.5, `${pieces.size} pieces for ${count} slabs`);
  assert.ok(change / count > 0.3 && Math.abs(sum / count - 0.5) < 0.02, `${change / count} ${sum / count}`);
});

test('the shifted pieces are read with the steps of the whole pavement, so no slab gets a blurred rim', () => {
  assert.equal(FOLD_SLABS_LAID.match(/textureGrad\(tFold\w+, slabUv, slabDx, slabDy\)/g)?.length, 3);
  assert.doesNotMatch(FOLD_SLABS_LAID, /texture2D|dFdx\(slab|dFdy\(slab/);
});

test('rain darkens the pavement less than the road beside it', () => {
  const { dry, damp } = FOLD_SLABS.tint;
  damp.forEach((share, k) => assert.ok(share > 0.6 && share < 0.8 && (dry[k] ?? 0) * share < 1));
});
