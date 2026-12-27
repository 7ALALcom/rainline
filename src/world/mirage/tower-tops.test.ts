import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { ROOF_SIGNS } from './roof-signs.ts';
import { shellsOf } from './tower-seats.ts';
import { planTops, TOPS } from './tower-tops.ts';

const plan = planCity(buildTrack(MIRAGE_COAST)), { walls, raised } = plan, tops = planTops(plan), { solid, from, share, seats } = tops, at = (list: ArrayLike<number>, i: number): number => list[i] ?? 0;
const owners = raised.map((tower) => {
  const { site, until } = tower, shells = shellsOf(walls, tower), roof = Math.max(...Array.from({ length: until.walls - tower.from.walls }, (_, i) => at(walls.positions, (tower.from.walls + i) * 3 + 1)));
  return { tower, site, roof, ledge: shells[1]?.low ?? roof, reach: Math.hypot(site.width, site.depth) * 0.75 + 4 };
});
const ownerOf = (i: number) => owners.find(({ site, reach, tower: { top } }) => Math.hypot(at(solid.positions, i * 3) - site.x, at(solid.positions, i * 3 + 2) - site.z) < reach && at(seats, i * 3 + 1) === Math.fround(site.base + site.buried) && at(seats, i * 3 + 2) === Math.fround(top));

test('every top stands on the roof of its own tower and nothing hangs in the air', () => {
  for (let i = 0; i < solid.count; i++) {
    const owner = ownerOf(i), y = at(solid.positions, i * 3 + 1);
    assert.ok(owner, `corner ${i} belongs to no tower`);
    assert.ok(y > owner.ledge - 0.01 && y < owner.roof + 34, `${owner.tower.kind}: ${y} above ${owner.roof}`);
  }
  assert.ok([...solid.positions, ...solid.normals, ...solid.uvs].every(Number.isFinite));
});

test('most towers end in something else than a flat box, and the red lamp of a mast stays the highest point', () => {
  const crowned = new Set<unknown>(), highest = new Map<unknown, number>();
  for (let i = 0; i < solid.count; i++) {
    const owner = ownerOf(i);
    if (!owner) continue;
    crowned.add(owner.tower);
    highest.set(owner.tower, Math.max(highest.get(owner.tower) ?? 0, at(solid.positions, i * 3 + 1)));
  }
  assert.ok(crowned.size >= raised.filter(({ kind }) => kind !== 'slant').length, `${crowned.size} of ${raised.length}`);
  for (const [x, y, z] of plan.beacons) for (const { tower, site } of owners) if (Math.hypot(site.x - x, site.z - z) < 0.01) assert.ok((highest.get(tower) ?? 0) < y + 0.5, `${tower.kind}: ${highest.get(tower)} over a lamp at ${y}`);
});

test('the light of a top comes from the side of the tower it looks to', () => {
  assert.equal(from.length, solid.count);
  assert.equal(share.length, solid.count);
  for (let i = 0; i < solid.count; i += 7) {
    const lender = from[i] ?? 0, dot = [0, 1, 2].reduce((sum, k) => sum + at(solid.normals, i * 3 + k) * at(walls.normals, lender * 3 + k), 0), owner = ownerOf(i);
    assert.ok(owner && lender >= owner.tower.from.walls && lender < owner.tower.until.walls);
    if (at(solid.normals, i * 3 + 1) > -0.5) assert.ok(dot > 0.6, `${owner.tower.kind} ${dot}`);
  }
});

test('the letters on the roofs keep their room', () => {
  for (const { word, right, left, roof, tall } of ROOF_SIGNS) {
    const long = Math.hypot(right[0] - left[0], right[1] - left[1]), way = [(right[0] - left[0]) / long, (right[1] - left[1]) / long] as const;
    for (let i = 0; i < solid.count; i++) {
      const x = at(solid.positions, i * 3) - left[0], z = at(solid.positions, i * 3 + 2) - left[1], along = x * way[0] + z * way[1], off = Math.abs(x * way[1] - z * way[0]), y = at(solid.positions, i * 3 + 1);
      assert.ok(along < 0 || along > long || off > 1.2 || off < 0.0001 && y < roof || y < roof || y > roof + tall + 4, `${word}: ${off.toFixed(2)} m at ${y.toFixed(1)}`);
    }
  }
});

test('the tops stay cheap and out of the baked light', () => {
  assert.ok(solid.count > 3000 && solid.count < 24_000, String(solid.count));
  assert.match(readFileSync('tools/mirage-plan.ts', 'utf8'), /UNBAKED = \[[^\]]*TOPS\.name/);
  assert.equal(seats.length, solid.count * 3);
  assert.ok(TOPS.clear > 3);
});
