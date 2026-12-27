import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { decayed, fillSheet, OPEN, REJOINED, rejoined, RELAID, RUBBLE, rubbleBed, SCARS, type Bed, type Block } from './aqueduct-losses.ts';
import { faceAt, RUIN_WEAR } from './aqueduct-wear.ts';

const LAP = 0.05, NEAR = 0.05, SILL = 8.9, LAID = RELAID.map(([from, to, low, high]): Block => [from, to, low, high]), LOST = SCARS.flatMap(({ blocks }) => blocks), ALL = [...LAID, ...LOST];
const area = ([from, to, low, high]: Block): number => (to - from) * (high - low);
const apart = (a: Block, b: Block, lap: number = LAP): boolean => a[0] >= b[1] - lap || b[0] >= a[1] - lap || a[2] >= b[3] - lap || b[2] >= a[3] - lap;

test('few blocks are lost, in clusters, shallow and beside each other', () => {
  assert.ok(SCARS.length <= 3 && LAID.length > LOST.length * 4, 'most holes are closed again');
  for (const { deep, blocks } of SCARS) {
    assert.ok(deep <= 0.3 && blocks.length > 1 && blocks.reduce((sum, block) => sum + area(block), 0) < 5);
    for (const block of blocks) assert.ok(blocks.some((other) => other !== block && !apart(block, other, -NEAR)), block.join());
  }
});

test('no two blocks share a place, whether they are lost or laid again', () => {
  ALL.forEach((block, i) => {
    for (const other of ALL.slice(i + 1)) assert.ok(apart(block, other), `${block.join()} ${other.join()}`);
    assert.ok(block[1] - block[0] > 0.2 && block[3] - block[2] > 0.2);
  });
});

test('the rubble in a scar rises to the stones around it and is nowhere a hole', () => {
  SCARS.forEach((scar, turn) => {
    const { places, ways, open, corners } = rubbleBed(scar, turn), depths: number[] = [];
    assert.equal(places.length, ways.length);
    assert.equal(places.length, open.length * 3);
    assert.ok(corners.length % 3 === 0 && Math.max(...corners) < open.length);
    for (let i = 0; i < open.length; i++) {
      const x = places[i * 3] ?? 0, y = places[i * 3 + 1] ?? 0, back = faceAt(y) - (places[i * 3 + 2] ?? 0), beside = Math.min(...scar.blocks.map(([from, to, low, high]) => Math.hypot(Math.max(from - x, x - to, 0), Math.max(low - y, y - high, 0)))), long = Math.hypot(ways[i * 3] ?? 0, ways[i * 3 + 1] ?? 0, ways[i * 3 + 2] ?? 0);
      depths.push(back);
      assert.ok(back >= RUBBLE.rim - 1e-6 && back <= scar.deep + RUBBLE.bumps.most + RUBBLE.outside, String(back));
      if (beside > 0.03) assert.ok(back > 0.05 && back < 0.12, 'it ends just behind the stones that still stand');
      assert.ok(Math.abs(long - 1) < 1e-6 && (ways[i * 3 + 2] ?? 0) > 0.05);
    }
    const lit = depths.map((back, i) => ({ back, open: open[i] ?? 0 })).sort((a, b) => a.back - b.back);
    assert.ok(lit.every((one, i) => one.open <= (lit[i - 1]?.open ?? 1) + 1e-6), 'the deeper, the less light');
    assert.ok((lit[0]?.open ?? 0) > 0.9 && (lit.at(-1)?.open ?? 0) > 0.4 && (lit.at(-1)?.open ?? 1) < 0.6, 'the deepest rubble still catches light');
    assert.ok(Math.max(...depths) > scar.deep * 0.6 && Math.min(...depths) < scar.deep * 0.4);
  });
});

test('stones wear down towards a scar and not elsewhere', () => {
  for (const [from, to, low, high] of LOST) assert.equal(decayed((from + to) / 2, (low + high) / 2), 1);
  const edge = Math.min(...LOST.map(([from]) => from)), [, , low = 0, high = 0] = LOST.find(([from]) => from === edge) ?? [], beside = [0.2, 0.5, 0.8].map((away) => decayed(edge - away, (low + high) / 2));
  beside.forEach((share, i) => assert.ok(share > 0 && share < (beside[i - 1] ?? 1), beside.join()));
  assert.equal(decayed(edge - 1, (low + high) / 2), 0);
});

test('a block laid flush meets its neighbours, one that sits back keeps its shadow', () => {
  const sunk = RELAID.filter(([, , , , , back]) => back > 0.1);
  assert.ok(sunk.length > 5 && sunk.length < RELAID.length / 3, String(sunk.length));
  for (const [from, to, low, high, , back] of RELAID) for (const x of [from + 0.1, (from + to) / 2, to - 0.1]) assert.equal(rejoined(x, (low + high) / 2), back < 0.1, `${from} ${back}`);
  assert.ok(RELAID.every(([, , , , , back]) => back > 0 && Math.abs(back - REJOINED.back) > 0.005), 'none lies on the border of the two kinds');
  assert.ok(!rejoined(-60, 0));
});

test('no block, lost or laid again, opens into an arch, and no scar reaches its ring', () => {
  const [, , , window] = RUIN_WEAR.rings;
  for (const block of ALL) for (const ring of RUIN_WEAR.rings) {
    const [from, to, low, high] = block, [middle, spring, radius, deep] = ring;
    if (ring === window && high < SILL) continue;
    const away = Math.hypot(Math.max(from - middle, middle - to, 0), Math.max(low - spring, 0));
    assert.ok(away > (LOST.includes(block) && low > spring ? radius + deep : radius), `${block.join()} at ${middle}, ${spring}`);
  }
});

test('panels, rubble and lining become one sheet', () => {
  const core = new THREE.PlaneGeometry(1, 1), lining: Bed = { places: [0, 0, 5, 1, 0, 5, 1, 1, 5], ways: [0, 0, 1, 0, 0, 1, 0, 0, 1], open: [OPEN.lining, OPEN.lining, OPEN.lining], corners: [0, 1, 2] }, beds = [...SCARS.map(rubbleBed), lining], whole = fillSheet(core, beds), { position, normal, aOpen } = whole.attributes, index = whole.getIndex();
  assert.ok(position && normal && aOpen && index);
  let from = core.getAttribute('position').count, face = core.getIndex()?.count ?? 0;
  for (let i = 0; i < from; i++) assert.equal(aOpen.getX(i), OPEN.panel);
  for (const { places, ways, open, corners } of beds) {
    assert.deepEqual([...position.array.slice(from * 3, (from + open.length) * 3)], [...new Float32Array(places)]);
    assert.deepEqual([...normal.array.slice(from * 3, (from + open.length) * 3)], [...new Float32Array(ways)]);
    assert.deepEqual([...aOpen.array.slice(from, from + open.length)], [...new Float32Array(open)]);
    assert.deepEqual([...index.array.slice(face, face + corners.length)], corners.map((corner) => corner + from));
    from += open.length;
    face += corners.length;
  }
  assert.deepEqual([position.count, normal.count, aOpen.count, index.count], [from, from, from, face]);
});
