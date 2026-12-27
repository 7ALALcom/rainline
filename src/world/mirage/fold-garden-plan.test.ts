import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldLength } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { GARDENS, gardenPlots, PIECE, planGardens, streetTreePlaces, yardAt, yardIndex } from './fold-garden-plan.ts';
import { FOLD_LOT, foldMatrix, foldPresence, foldSideFrame, foldStretch } from './fold-layout.ts';
import { STREET } from './fold-street.ts';

const track = buildTrack(MIRAGE_COAST), plots = gardenPlots(), plan = planGardens(), kerb = STREET.edge + STREET.kerb;

test('every garden lies between two houses, clear of the pavement, the side streets and the crossings', () => {
  assert.ok(plots.length >= 32);
  for (const { side, row, from, to } of plots) {
    const { middle, half } = GARDENS.bands[row];
    assert.ok(middle - half > GARDENS.street.lateral + GARDENS.planter[2] / 2 && middle + half < BLOCKS.width);
    assert.ok(Math.abs(middle - BLOCKS.side) - half > kerb);
    for (const at of BLOCKS.crossings) assert.ok(at - BLOCKS.middle > to + kerb - 1e-9 || at - BLOCKS.middle < from - kerb + 1e-9);
    for (const house of BLOCKS.houses) for (const p of [-house, house]) if (side < 0 || house <= BLOCKS.land) assert.ok(p - FOLD_LOT.halfWidth > to || p + FOLD_LOT.halfWidth < from);
  }
});

test('no two large gardens in a row are alike, and each kind of garden is found on both sides of the road', () => {
  const kinds = new Map<string, Set<string>>();
  for (const { side, row, from, to, yard } of plots) {
    const at = (from + to) / 2;
    assert.equal(yard, yardAt(side, row, at));
    if (Math.abs(at) < GARDENS.yards.from) assert.equal(yard, null);
    else {
      assert.ok(yard);
      const row8 = kinds.get(`${yardIndex(side, row, at)}`) ?? new Set();
      assert.ok(!row8.has(yard));
      kinds.set(`${yardIndex(side, row, at)}`, row8.add(yard));
    }
  }
  assert.equal(kinds.size, 8);
  for (const side of [-1, 1]) assert.ok(new Set(plots.flatMap((plot) => (plot.side === side && plot.yard ? [plot.yard] : []))).size >= 4);
});

test('what stands in a garden keeps its place on the ground when the town hangs overhead', () => {
  let checked = 0;
  for (const { anchor, at } of [...plan.trees, ...plan.pieces, ...plan.hedges]) {
    const site = plan.anchors[anchor];
    assert.ok(site);
    const along = foldLength(site.station) + site.facing * at[0], lateral = site.across - site.facing * at[2];
    assert.ok(Math.abs(lateral) < BLOCKS.width && Math.abs(lateral) > BLOCKS.narrow);
    if (Math.abs(along - BLOCKS.middle) > 50) continue;
    const { point, normal } = foldSideFrame(track, foldAt(along), lateral), bend = foldStretch(track, site, plan.spans[anchor] ?? 1, FOLD.closed), stands = new THREE.Vector3(at[0] * bend, at[1], at[2]).applyMatrix4(foldMatrix(track, site, FOLD.closed));
    const ground = new THREE.Vector3(point.x, point.y, point.z).addScaledVector(new THREE.Vector3(normal.x, normal.y, normal.z), BLOCKS.walk + at[1]);
    assert.ok(stands.distanceTo(ground) < 0.2, `${along} ${lateral} ${stands.distanceTo(ground)}`);
    checked++;
  }
  assert.ok(checked > 60);
});

test('street trees stand on the pavement and leave the lamps and crossings free', () => {
  for (const side of [-1, 1] as const) {
    const places = streetTreePlaces(side);
    assert.ok(places.length >= 16);
    for (const p of places) {
      assert.ok(BLOCKS.lamp.stones.every((stone) => Math.abs(Math.abs(p) - stone) >= GARDENS.street.clear));
      assert.ok(BLOCKS.crossings.every((at) => Math.abs(p - (at - BLOCKS.middle)) - GARDENS.planter[0] / 2 > STREET.crossing));
    }
  }
  assert.ok(GARDENS.street.lateral - GARDENS.planter[2] / 2 > STREET.join && GARDENS.street.lateral + GARDENS.planter[2] / 2 < BLOCKS.pavement);
});

test('nothing stands in the water of a pool', () => {
  const pools = plots.filter(({ yard }) => yard === 'pool');
  assert.ok(pools.length >= 3);
  for (const { anchor, at, ...rest } of [...plan.trees, ...plan.pieces]) {
    const site = plan.anchors[anchor];
    assert.ok(site);
    const p = foldLength(site.station) - BLOCKS.middle + site.facing * at[0], lateral = Math.abs(site.across) - at[2], wide = 'size' in rest ? Math.min(rest.size[0], rest.size[2]) / 2 : 0;
    for (const { side, row, from, to } of pools) {
      const { middle } = GARDENS.bands[row], [along, out] = GARDENS.pool.half;
      if (side === Math.sign(site.across) && !('species' in rest) && Math.abs(p - (from + to) / 2) < along + wide) assert.ok(Math.abs(lateral - middle) > out);
    }
  }
});

test('the ground is wide enough for every garden from the first sight of the town to its last', () => {
  for (const [i, site] of plan.anchors.entries()) {
    const at = foldLength(site.station), span = plan.spans[i] ?? 0, reach = Math.abs(site.across) + (Math.abs(site.across) === GARDENS.rim.lateral ? GARDENS.rim.thick / 2 : GARDENS.bands.find(({ middle }) => middle === Math.abs(site.across))?.half ?? 0);
    for (let station: number = FOLD.rise[0] + 1; station < FOLD.sink[1]; station += 7) {
      if (foldPresence(station) <= 0) continue;
      for (const end of [-span, span]) assert.ok(foldSideFrame(track, foldAt(at + end), site.across, station).width >= reach, `${site.across} ${at + end} ${station}`);
    }
  }
  assert.ok(plan.pieces.every(({ kind }) => Object.values(PIECE).includes(kind)));
});
