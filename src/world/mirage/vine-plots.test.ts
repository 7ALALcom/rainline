import assert from 'node:assert/strict';
import { test } from 'node:test';
import { roadLift } from '../../../sim/mirage/course.ts';
import { PLANT_ROW, type Dress } from './dress.ts';
import { glslNumber as n } from './glsl.ts';
import { LAND } from './ground-plan.ts';
import { onPath, PLOT_GLSL, standing, VINE_PLOTS, vineRow, withVinePlots, type Plot } from './vine-plots.ts';

const wide = Object.keys(PLANT_ROW).length, empty = new Float32Array(0), NAMES = ['cypress-a', 'vine-a', 'grass-a', 'grass-b', 'grass-c', 'scrub-a', 'scrub-b', 'olive-a', 'olive-b'];
const heightOf = (station: number, line: number): number => LAND.terraceTop + roadLift(station) + line * VINE_PLOTS.rise;
const share = (at: number, by: number): number => at * by % 1;

function planted(): Dress {
  const rows: number[] = [];
  const put = (piece: number, station: number, line: number, seed: number): void => {
    const row = new Array<number>(wide).fill(0);
    for (const [field, value] of [['piece', piece], ['x', station], ['y', heightOf(station, line)], ['z', line * 2], ['scale', 0.8], ['station', station], ['seed', seed], ['lean', 0.02]] as const) row[PLANT_ROW[field]] = value;
    rows.push(...row);
  };
  put(0, 90, 0, 0.5);
  for (let line = 1; line <= VINE_PLOTS.rows; line++) for (let at = 0; at < 120; at++) put(1, LAND.terracesFrom + at * 1.2, line, share(at * 17 + line * 113, 0.6180339887));
  put(0, 300, 0, 0.25);
  return { note: { rocks: [], plants: NAMES, houses: [], paints: [], poles: [] }, rocks: empty, plants: Float32Array.from(rows), houses: empty, poles: empty };
}

const before = planted(), after = withVinePlots(before);
interface Grown {
  readonly name: string;
  readonly station: number;
  readonly line: number;
  readonly scale: number;
  readonly lean: number;
  readonly place: string;
}
const rowsOf = ({ plants }: Dress): Grown[] => Array.from({ length: plants.length / wide }, (_, i) => {
  const value = (field: keyof typeof PLANT_ROW): number => plants[i * wide + PLANT_ROW[field]] ?? 0;
  return { name: NAMES[value('piece')] ?? '', station: value('station'), line: vineRow(value('station'), value('y')), scale: value('scale'), lean: value('lean'), place: [value('x'), value('y'), value('z'), value('yaw'), value('seed')].join() };
});
const wellInside = ([from, to, low, high]: Plot) => ({ station, line }: Grown): boolean => station > from + VINE_PLOTS.ragged / 2 && station < to - VINE_PLOTS.ragged / 2 && line >= low && line <= high;

test('a vine knows its terrace wherever the road rises', () => {
  for (const station of [106, 150, 201, 249]) for (const line of [1, 8, 17]) assert.equal(vineRow(station, heightOf(station, line) + 0.2), line);
});

test('the vineyard has gaps, young vines, fallow terraces and a path, and vines still rule', () => {
  const grown = rowsOf(after), vines = grown.filter(({ name }) => name === 'vine-a'), young = vines.filter(({ scale }) => scale < 0.5), old = rowsOf(before).filter(({ name }) => name === 'vine-a');
  assert.ok(vines.length > old.length * 0.55 && vines.length < old.length * 0.85, `${vines.length} of ${old.length}`);
  assert.ok(young.length > old.length * 0.06 && young.length < old.length * 0.3, String(young.length));
  assert.ok(grown.every(({ station, line, name }) => !name.startsWith('vine') || !onPath(station, line)));
  assert.equal(grown.filter(({ name }) => name.startsWith('olive')).length, VINE_PLOTS.olives.length);
  assert.ok(grown.length < rowsOf(before).length, 'never more plants than before');
  assert.ok(vines.filter(({ lean }) => lean > 0.05).length > vines.length * 0.15);
});

test('a fallow plot carries grass and scrub in place of vines, a replanted one only small vines', () => {
  const [was, is] = [rowsOf(before), rowsOf(after)];
  for (const plot of VINE_PLOTS.fallow) {
    const there = is.filter(wellInside(plot)), once = was.filter(wellInside(plot)).length, grass = there.filter(({ name }) => name.startsWith('grass')).length, scrub = there.filter(({ name }) => name.startsWith('scrub')).length;
    assert.ok(there.every(({ name }) => !name.startsWith('vine')), plot.join());
    assert.ok(grass > once * 0.35 && scrub > 0 && grass > scrub * 2 && there.length < once * 0.95, `${plot.join()}: ${grass} ${scrub} of ${once}`);
  }
  for (const plot of VINE_PLOTS.young) {
    const there = is.filter(wellInside(plot));
    assert.ok(there.length > 20 && there.every(({ name, scale }) => name === 'vine-a' && scale < 0.5), plot.join());
  }
});

test('no two plots share ground', () => {
  const plots: readonly Plot[] = [...VINE_PLOTS.fallow, ...VINE_PLOTS.young];
  plots.forEach(([from, to, low, high], i) => {
    assert.ok(from < to && low <= high && from >= LAND.terracesFrom - 10 && to <= LAND.terracesTo + 10 && low >= 1 && high <= VINE_PLOTS.rows, plots[i]?.join());
    for (const other of plots.slice(i + 1)) assert.ok(from >= other[1] || other[0] >= to || low > other[3] || other[2] > high, `${plots[i]?.join()} ${other.join()}`);
  });
});

test('the path climbs from the lowest terrace to the highest without a break', () => {
  const stations = Array.from({ length: 1500 }, (_, i) => LAND.terracesFrom + i * 0.1);
  for (let line = 1; line < VINE_PLOTS.rows; line++) assert.ok(stations.some((station) => onPath(station, line) && onPath(station, line + 1)), String(line));
  for (const line of [1, VINE_PLOTS.rows]) assert.ok(stations.filter((station) => onPath(station, line)).length > 30, String(line));
});

test('no terrace is the twin of the one above it', () => {
  const kinds = (line: number): string => Array.from({ length: 48 }, (_, at) => standing(LAND.terracesFrom + at * 3, line, 0.3)).join();
  for (let line = 1; line < VINE_PLOTS.rows; line++) assert.notEqual(kinds(line), kinds(line + 1), String(line));
});

test('every other plant stays where it was, and a dress without vines is untouched', () => {
  const [first, last] = [rowsOf(after)[0], rowsOf(after).at(-1)], places = new Set(rowsOf(before).map(({ place }) => place)), kept = rowsOf(after).filter(({ name }) => name === 'vine-a');
  assert.ok(kept.every(({ place }) => places.has(place)), 'no vine moves');
  assert.ok(kept.every(({ scale }) => scale < 0.5 || Math.abs(scale - 0.8) < 1e-6), 'a grown vine keeps its size');
  assert.deepEqual([first?.name, first?.station, last?.name, last?.station], ['cypress-a', 90, 'cypress-a', 300]);
  const bare: Dress = { ...before, plants: before.plants.slice(0, wide) };
  assert.equal(withVinePlots(bare), bare);
});

test('the ground knows the same plots, in whole and plain shader text', () => {
  const { up, soft } = VINE_PLOTS.ground, { path } = VINE_PLOTS;
  for (const [from, to, low, high] of [...VINE_PLOTS.fallow, ...VINE_PLOTS.young]) for (const edges of [`plotAt.y - ${n(from)}, ${n(to)} - plotAt.y`, `plotAt.x - ${n(+(low - up[0]).toFixed(2))}, ${n(+(high + up[1]).toFixed(2))} - plotAt.x`]) assert.ok(PLOT_GLSL.found.includes(edges), edges);
  for (const edge of up) assert.ok(edge > soft[1] && edge + soft[1] < 1, 'a plot covers the steps of its own rows whole and none of the next');
  assert.ok(PLOT_GLSL.found.includes(`abs(vTerrace.y - ${n(path.from)} - ${n(path.per)} * vTerrace.x + plotStray) / ${n(path.half)}`));
  for (const text of [PLOT_GLSL.vertex.body, PLOT_GLSL.found, PLOT_GLSL.worn]) {
    assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.])/g), null, text);
    assert.equal(text.split('(').length, text.split(')').length);
    assert.doesNotMatch(text, /undefined|NaN|\[object|pow\(/);
  }
});
