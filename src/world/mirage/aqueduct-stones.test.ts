import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { decayed, REJOINED, RELAID, SCARS, type Relaid } from './aqueduct-losses.ts';
import { arrises, courseOf, courseShare, courseShift, dressKit, freeEdges, layStones, rejoin, runsOf, STONES } from './aqueduct-stones.ts';
import { broken, faceAt, RUIN_WEAR, type Ring } from './aqueduct-wear.ts';
import { AQUEDUCT } from './aqueduct.ts';
import { loadKit } from './kit.ts';

globalThis.fetch = async (path) => new Response(readFileSync(`public/${String(path)}`));

const bare = await loadKit(`${AQUEDUCT.folder}/aqueduct.bin`), counts = new Map([...bare].map(([name, meshes]) => [name, meshes.map(({ geometry }) => ({ corners: geometry.getAttribute('position').count, faces: (geometry.getIndex()?.count ?? 0) / 3 }))]));
const quiet = (): Promise<void> => Promise.resolve();
let rests = 0;
const kit = await dressKit(bare, () => { rests++; return Promise.resolve(); });

const quad = (...corners: readonly (readonly [number, number, number])[]): number[] => corners.flat();
const median = (values: readonly number[]): number => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;

interface Face {
  readonly x: number;
  readonly y: number;
  readonly size: readonly [number, number];
  readonly kept: readonly [number, number];
  readonly reach: number;
  readonly worn: number;
  readonly tone: number;
  readonly front: number;
}

function facesOf(geometry: THREE.BufferGeometry): Face[] {
  const { position, normal, aStone, aKind } = geometry.attributes, index = geometry.getIndex();
  assert.ok(position && normal && aStone && aKind && index);
  return runsOf(index.array, position.count).flatMap(({ from, to }): Face[] => {
    const box = new THREE.Box3(), marks = new THREE.Box2(), way = new THREE.Vector3(), spot = new THREE.Vector3(), mark = new THREE.Vector2();
    for (let v = from; v < to; v++) {
      box.expandByPoint(spot.fromBufferAttribute(position, v));
      marks.expandByPoint(mark.set(aStone.getX(v), aStone.getY(v)));
      way.add(spot.fromBufferAttribute(normal, v));
    }
    if (way.normalize().z < 0.97 || marks.max.x === marks.min.x) return [];
    return [{ x: (box.min.x + box.max.x) / 2, y: (box.min.y + box.max.y) / 2, size: [box.max.x - box.min.x, box.max.y - box.min.y], kept: [aStone.getZ(from), aStone.getW(from)], reach: Math.min(-marks.min.x, marks.max.x, -marks.min.y, marks.max.y), worn: aKind.getZ(from), tone: aKind.getX(from), front: box.max.z }];
  });
}
const walls = ['near', 'far'].map((name) => ({ name, faces: (kit.get(name) ?? []).flatMap(({ geometry }) => facesOf(geometry)) }));

test('stones that share no corner are told apart', () => {
  assert.deepEqual(runsOf([0, 1, 2, 0, 2, 3, 4, 5, 6, 7, 9, 8], 10), [{ from: 0, to: 4 }, { from: 4, to: 7 }, { from: 7, to: 10 }]);
});

test('only a corner of the wall counts as a free edge, a joint between two flat stones does not', async () => {
  const places = new Float32Array([...quad([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]), ...quad([1, 0, 1], [2, 0, 1], [2, 1, 1], [1, 1, 1]), ...quad([2, 0, 1], [2, 0, 0], [2, 1, 0], [2, 1, 1])]), ways = new Int8Array(36);
  for (let v = 0; v < 12; v++) ways.set(v < 8 ? [0, 0, 127] : [127, 0, 0], v * 3);
  const sharp = await arrises({ places, ways, count: 12 }, [{ from: 0, to: 4 }, { from: 4, to: 8 }, { from: 8, to: 12 }], quiet);
  assert.deepEqual([...sharp], [0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 1]);
});

test('a stone belongs to one course over its whole length, and courses are of different heights', () => {
  const { at } = STONES.lines, heights = at.slice(1).map((line, i) => line - (at[i] ?? 0));
  assert.ok(heights.every((high) => high > 0.45 && high < 0.85), heights.join());
  assert.ok(new Set(heights.map((high) => high.toFixed(1))).size >= 3);
  assert.equal(courseOf(0, -60, 0), 0);
  assert.equal(courseOf(0, 60, 0), at.length);
  for (let x = -60; x < 36; x += 1.1) {
    let last = -1;
    for (let y = -18; y < 18; y += 0.05) {
      const course = courseOf(x, y, 0);
      assert.ok(course >= last && course - last <= 1 || last < 0, `${x}, ${y}`);
      last = course;
    }
  }
});

test('the joint between two courses is no ruled line, and the top of a block belongs to the course below it', () => {
  for (const line of [10, 20, 40, 50]) {
    const heights = Array.from({ length: 24 }, (_, i) => {
      const x = -60 + i * 3;
      let y = -19;
      while (courseOf(x, y, 0) <= line) y += 0.005;
      assert.equal(courseOf(x, y + 0.05, 1), line);
      assert.equal(courseOf(x, y - 0.05, -1), line + 1);
      return y;
    }), spread = Math.max(...heights) - Math.min(...heights);
    assert.ok(spread > 0.08 && spread < 0.25, `${line} ${spread}`);
  }
});

test('courses rise and fall along the wall, but never at an opening, a scar or the broken end', () => {
  let most = 0;
  for (let x = -60; x < 12; x += 0.7) for (let y = -10; y < 17; y += 0.7) most = Math.max(most, Math.abs(courseShift(x, y, courseOf(x, y, 0))[1]));
  assert.ok(most > 0.1 && most < 0.3, String(most));
  for (const [middle, spring, radius] of RUIN_WEAR.rings) for (let turn = 0; turn <= 12; turn++) assert.equal(courseShare(middle + Math.cos(turn / 12 * Math.PI) * radius, spring + Math.sin(turn / 12 * Math.PI) * radius), 0);
  for (const { blocks } of SCARS) for (const [from, to, low, high] of blocks) assert.equal(courseShare((from + to) / 2, (low + high) / 2), 0);
  assert.equal(courseShare(35, 5), 0);
  assert.deepEqual([3.3, 10, 18.6].map((y) => courseShare(-45, y)), [0, 1, 0], 'the ledges at the foot of the arch and below the deck stay level');
});

test('the upright joints of one course do not stand over those of the next', () => {
  const moved = Array.from({ length: 40 }, (_, i) => -60 + i * 0.6).flatMap((x) => [20, 21, 40, 41].map((course) => Math.abs(courseShift(x, 10, course)[0] - courseShift(x, 10, course + 1)[0])));
  assert.ok(mean(moved) > 0.1 && Math.max(...moved) < 0.7, `${mean(moved)} ${Math.max(...moved)}`);
});

test('a block laid back into the wall has no free edge, a stone beside a hole keeps it', () => {
  const flush = RELAID.find(([, , , , , back]) => back < REJOINED.back), sunk = RELAID.find(([, , , , , back]) => back > REJOINED.back), sharp = new Uint8Array([1, 1, 1, 1]);
  assert.ok(flush && sunk);
  const [from, , low] = flush, [left, right, bottom, top] = sunk, high = (bottom + top) / 2;
  rejoin(sharp, [from, low, faceAt(low), from, low, faceAt(low) - 1, (left + right) / 2, high, faceAt(high), 0, 40, 0]);
  assert.deepEqual([...sharp], [0, 1, 1, 1]);
});

test('on the real wall the stones around a block laid flush have no free edge, those around a deeper one keep theirs', async () => {
  const [first] = bare.get('near') ?? [];
  assert.ok(first);
  const { geometry, runs } = await layStones(first.geometry, runsOf(first.geometry.getIndex()?.array ?? [], first.geometry.getAttribute('position').count), RELAID, quiet), places = geometry.getAttribute('position'), near = 0.04;
  const free = (sharp: Uint8Array): readonly [flush: number, sunk: number] => {
    const found: [number, number] = [0, 0];
    for (let v = 0; v < places.count; v++) {
      const x = places.getX(v), y = places.getY(v);
      if (sharp[v] !== 1 || places.getZ(v) < faceAt(y) - 0.1) continue;
      for (const [from, to, low, high, , back] of RELAID) if (x > from - near && x < to + near && y > low - near && y < high + near) found[back < REJOINED.back ? 0 : 1]++;
    }
    return found;
  };
  const [holes, closed] = [free(await arrises({ places: places.array as Float32Array, ways: geometry.getAttribute('normal').array as Int8Array, count: places.count }, runs, quiet)), free(await freeEdges(geometry, runs, quiet))];
  assert.ok(holes[0] > 30 && closed[0] === 0, `flush ${holes[0]} ${closed[0]}`);
  assert.ok(closed[1] > 10 && closed[1] > holes[1] * 0.8, `sunk ${holes[1]} ${closed[1]}`);
});

test('a lost block is laid again with a stone of the wall, in the size of its hole', async () => {
  const meshes = bare.get('near') ?? [], [first] = meshes;
  assert.ok(first);
  const { geometry } = first, count = geometry.getAttribute('position').count, runs = runsOf(geometry.getIndex()?.array ?? [], count), block = [0, 1.3, 8, 8.6, 0.4, 0.03] as const, laid = await layStones(geometry, runs, [block], quiet);
  const [added] = laid.runs.slice(runs.length), places = laid.geometry.getAttribute('position');
  assert.ok(added && added.from === count && added.to === places.count && added.tone === block[4]);
  const box = new THREE.Box3();
  for (let v = added.from; v < added.to; v++) box.expandByPoint(new THREE.Vector3().fromBufferAttribute(places, v));
  for (const [is, wanted] of [[box.min.x, block[0]], [box.max.x, block[1]], [box.min.y, block[2]], [box.max.y, block[3]]] as const) assert.ok(Math.abs(is - wanted) < 1e-4, `${is} ${wanted}`);
  assert.ok(Math.abs(box.max.z - faceAt(8.3) + block[5]) < 0.07);
  const deeper = await layStones(geometry, runs, [[0, 1.3, 8, 8.6, 0.4, 0.2]], quiet), spots = deeper.geometry.getAttribute('position'), front = Math.max(...Array.from({ length: added.to - added.from }, (_, i) => spots.getZ(added.from + i)));
  assert.ok(Math.abs(box.max.z - front - 0.17) < 1e-4, `${box.max.z} ${front}`);
});

test('holes of one size are filled with different stones', async () => {
  const [first] = bare.get('near') ?? [];
  assert.ok(first);
  const { geometry } = first, runs = runsOf(geometry.getIndex()?.array ?? [], geometry.getAttribute('position').count), holes = [0, 2, 4, 6].map((from): Relaid => [from, from + 1.3, 8, 8.6, 0.4, 0.03]), laid = await layStones(geometry, runs, holes, quiet), uv = laid.geometry.getAttribute('uv');
  assert.equal(new Set(laid.runs.slice(runs.length).map(({ from }) => `${uv.getX(from)} ${uv.getY(from)}`)).size, holes.length);
});

test('every stone knows where on it a point lies and how long and high it is', () => {
  for (const { name, faces } of walls) {
    assert.ok(faces.length > 1500 && faces.every(({ reach }) => reach > 0.999), `${name} ${faces.length}`);
    for (const axis of [0, 1] as const) {
      const share = median(faces.map(({ size, kept }) => Math.abs(kept[axis]) * STONES.reach * 2 / size[axis]));
      assert.ok(share > 0.9 && share < 1.1, `${name} ${axis} ${share}`);
    }
  }
});

test('every arch has a ring of dressed stones, and nothing else in the wall is dressed', () => {
  const { first, every, y: spring, radius, deep } = RUIN_WEAR.small, small = Array.from({ length: 24 }, (_, at): Ring => [first + every * at, spring, radius, deep]), away = ({ x, y }: Face, [middle, foot, inner, thick]: Ring): number => (y > foot ? Math.abs(Math.hypot(x - middle, y - foot) - inner - thick / 2) / thick : Infinity);
  for (const { name, faces } of walls) {
    const dressed = faces.filter(({ worn }) => worn < STONES.worn.least - 0.01);
    for (const ring of [...RUIN_WEAR.rings, ...small.slice(0, 14)]) assert.ok(dressed.filter((face) => away(face, ring) < 0.3).length >= 6, `${name} ${ring.join()}`);
    assert.ok(dressed.every((face) => [...RUIN_WEAR.rings, ...small].some((ring) => away(face, ring) < 0.6)), name);
  }
});

test('the far model closes a scar with a dark block, the near one leaves the place to the rubble', () => {
  for (const { name, faces } of walls) for (const [from, to, low, high] of SCARS.flatMap(({ blocks }) => blocks)) {
    const there = faces.filter(({ x, y, front }) => x > from && x < to && y > low && y < high && front > faceAt(y) - 0.5);
    assert.ok(name === 'near' ? there.length === 0 : there.length === 1 && there.every(({ tone }) => tone < 0.1), `${name} ${from}, ${low}: ${there.length}`);
  }
});

test('the stubs that stuck out of the wall are sunk into it, and its courses are really shifted', () => {
  const { spots, reach } = STONES.bosses;
  for (const name of ['near', 'far']) {
    const [was, is] = [bare, kit].map((from) => from.get(name)?.[0]?.geometry.getAttribute('position'));
    assert.ok(was && is);
    const out = (places: typeof was): number => { let count = 0; for (let v = 0; v < places.count; v++) if (places.getZ(v) > faceAt(places.getY(v)) + 0.15 && spots.some(([x, y]) => Math.abs(places.getX(v) - x) < reach && Math.abs(places.getY(v) - y) < reach)) count++; return count; };
    assert.ok(out(was) >= spots.length * 4 && out(is) === 0, `${name} ${out(was)} ${out(is)}`);
    let along = 0, up = 0, still = 0;
    for (let v = 0; v < was.count; v++) {
      const x = Math.abs(is.getX(v) - was.getX(v)), y = Math.abs(is.getY(v) - was.getY(v));
      if (courseShare(was.getX(v), was.getY(v)) > 0) [along, up] = [Math.max(along, x), Math.max(up, y)];
      else if (name === 'far') still = Math.max(still, x, y);
    }
    assert.ok(along > 0.25 && up > 0.15 && still < 1e-4, `${name} ${along} ${up} ${still}`);
  }
});

test('some long blocks are drawn as two, short ones never', () => {
  for (const { name, faces } of walls) {
    const cut = faces.filter(({ kept }) => Math.min(...kept) < 0);
    assert.ok(cut.length > faces.length * 0.05 && cut.length < faces.length * 0.25, `${name} ${cut.length}`);
    for (const { kept } of cut) for (const half of kept) assert.ok(half > 0 || -half * STONES.reach > 0.65, `${name} ${half}`);
  }
});

test('stones are worn most at the broken end and round a scar', () => {
  for (const { name, faces } of walls) {
    const [calm = 1, end = 0, scar = 0] = [({ x, y }: Face) => x < -40 && y < 17, ({ x, y }: Face) => broken(x, y) > 0.7, ({ x, y }: Face) => decayed(x, y) > 0.7].map((wanted) => mean(faces.filter(wanted).map(({ worn }) => worn)));
    assert.ok(calm > 0.15 && calm < 0.45 && end > 0.65 && scar > 0.65, `${name} ${calm} ${end} ${scar}`);
  }
});

test('the stones of the ruin differ in tone and joint, and are dressed in small slices of work', () => {
  assert.deepEqual([...kit.keys()].sort(), ['far', 'near', 'rubble']);
  assert.ok(rests > 100, String(rests));
  for (const [name, meshes] of kit) meshes.forEach(({ geometry }, i) => {
    const { position, aStone, aKind } = geometry.attributes, before = counts.get(name)?.[i], faces = (geometry.getIndex()?.count ?? 0) / 3;
    assert.ok(position && aStone && aKind && before);
    assert.ok(aStone.count === position.count && aKind.count === position.count && aStone.normalized && aKind.normalized);
    assert.ok([...position.array].every(Number.isFinite), name);
    assert.ok(name === 'rubble' ? faces === before.faces : faces > before.faces && faces < before.faces * 1.03, `${name} ${before.faces} ${faces}`);
    const tones = new Set<number>(), open = new Set<number>();
    for (let v = 0; v < aKind.count; v += 7) { tones.add(aKind.getX(v)); open.add(aKind.getW(v)); }
    assert.ok(tones.size > 30, `${name} has ${tones.size} tones`);
    if (name !== 'rubble') assert.ok(open.size > 20, `${name} has ${open.size} joints`);
  });
});
