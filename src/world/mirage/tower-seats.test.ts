import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { FACADE } from './facade.ts';
import { RHYTHM } from './facade-rhythm.ts';
import { STYLE_NAMES, STYLES } from './facade-styles.ts';
import { freeStoreys, litFromLedge, seatParts, seatsOf, seatTowers, seatTrim, shellsOf, storeyOf, TOWER_SEATS } from './tower-seats.ts';

const track = buildTrack(MIRAGE_COAST), plan = planCity(track), { walls, raised } = plan, seats = seatTowers(raised, walls, new Float32Array(walls.count * 3)), part = (value: number): number => value - Math.floor(value);

test('every tower knows its street and its top, and the houses of the street keep the seats they had', () => {
  let covered = 0;
  for (const { from, until, site, top } of raised) {
    covered += until.walls - from.walls;
    for (let i = from.walls; i < until.walls; i += 97) assert.deepEqual([seats[i * 3 + 1], seats[i * 3 + 2]], [Math.fround(site.base + site.buried), Math.fround(top)]);
  }
  const first = raised[0]?.from.walls ?? 0, given = seatTowers(raised, walls, new Float32Array(walls.count * 3).fill(7));
  assert.ok(first > 0 && covered === walls.count - first);
  assert.ok(given.slice(0, first * 3).every((value) => value === 7));
});

test('a tower with storeys of its own still ends on a whole storey', () => {
  let free = 0;
  for (const tower of raised) for (const shell of shellsOf(walls, tower)) {
    const count = shell.tall / storeyOf(shell), { storey } = STYLES[STYLE_NAMES[Math.round(shell.style)] ?? 'stone'];
    assert.ok(Math.abs(count - Math.round(count)) < 1e-6 && storeyOf(shell) > storey * 0.8 && storeyOf(shell) < storey * 1.35, `${shell.tall} ${storeyOf(shell)}`);
    assert.equal(Math.abs(seats[shell.first * 3] ?? 0) > 1, freeStoreys(tower));
    if (freeStoreys(tower)) free++;
  }
  assert.ok(free > raised.length / 2);
});

test('no two neighbours share a grid of windows', () => {
  const grids = raised.map((tower) => {
    const shell = shellsOf(walls, tower).reduce((tallest, one) => one.tall > tallest.tall ? one : tallest);
    const { seed, style } = shell, glazed = STYLE_NAMES[style] === 'curtain' || STYLE_NAMES[style] === 'ribbon', name = STYLE_NAMES[style] ?? 'stone', spacing = part(seed * 47.9);
    const pairs = glazed ? (spacing < RHYTHM.pairs ? 2 : 1) : spacing < RHYTHM.slender.share ? 0.5 : name === 'deco' && spacing > RHYTHM.broad ? 2 : 1;
    return { x: tower.site.x, z: tower.site.z, wide: STYLES[name].bay * pairs, high: freeStoreys(tower) ? storeyOf(shell) : STYLES[name].storey, jamb: glazed ? 0 : part(seed * 811), sill: part(seed * 71.3), light: part(seed * 37.7) };
  });
  const twins: string[] = [];
  let neighbours = 0;
  grids.forEach((a, i) => grids.slice(i + 1).forEach((b) => {
    if (Math.hypot(a.x - b.x, a.z - b.z) > 70) return;
    neighbours++;
    if (Math.abs(a.wide - b.wide) < 0.1 && Math.abs(a.high - b.high) < 0.1 && Math.abs(a.jamb - b.jamb) < 0.15 && Math.abs(a.sill - b.sill) < 0.15 && Math.abs(a.light - b.light) < 0.15) twins.push(JSON.stringify([a, b]));
  }));
  assert.ok(neighbours > 100);
  assert.deepEqual(twins, []);
});

test('floodlights stand on the ledges of some tall stone towers, and the lowest tier has none', () => {
  let lit = 0;
  for (const tower of raised) shellsOf(walls, tower).forEach((shell, tier) => {
    const flooded = (seats[shell.first * 3] ?? 0) < 0;
    assert.equal(flooded, tier > 0 && litFromLedge(tower, shell.seed));
    if (flooded) {
      lit++;
      assert.ok(tower.site.storeys > TOWER_SEATS.lit.above && (tower.kind === 'deco' || tower.kind === 'block'));
    }
  });
  assert.ok(lit > 12 && lit < raised.length, String(lit));
});

test('ribs, slabs and rings carry the street and the top of the tower they belong to', () => {
  const standing = seatParts(raised, plan), trim = seatTrim(raised, plan.trim.count);
  for (const { from, until, site, top } of raised) {
    for (const one of plan.stone.slice(from.stone, until.stone)) {
      const [ledge = 0, , ground, high] = standing.get(one) ?? [];
      assert.deepEqual([ground, high], [site.base + site.buried, top]);
      assert.ok(one.glow ? Math.abs(ledge - one.y + one.size[1] / 2) < 1e-9 : ledge === 0);
    }
    if (until.trim > from.trim) assert.equal(trim[from.trim * 3 + 1], Math.fround(site.base + site.buried));
  }
  assert.equal(plan.stone.filter((one) => standing.has(one)).length, raised.reduce((sum, { from, until }) => sum + until.stone - from.stone, 0));
});

test('a copied corner brings its seat along', () => {
  const some = Float32Array.from([1, 2, 3, 4, 5, 6]);
  assert.deepEqual([...seatsOf([1, 0, 1], some)], [4, 5, 6, 1, 2, 3, 4, 5, 6]);
  assert.ok(FACADE.nearTag > 0);
});
