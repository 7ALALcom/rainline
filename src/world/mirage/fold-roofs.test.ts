import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import * as THREE from 'three';
import { foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { PIECE } from './fold-garden-plan.ts';
import { foldHouse } from './fold-houses.ts';
import { dressRoof, lieOn, ROOFS, roofOf } from './fold-roofs.ts';
import { loadTown, type TownAssets } from './town.ts';

async function readHouses(): Promise<TownAssets> {
  mock.method(globalThis, 'fetch', async (file: string) => new Response(new Uint8Array(readFileSync(`public/${file}`))));
  mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (file: string) => ({ src: file }));
  try { return await loadTown(); } finally { mock.restoreAll(); }
}

const town = await readHouses(), lots = foldLots();
const roofs = lots.map((_, site) => {
  const { name, scale } = foldHouse(site, lots.length), shape = town.kit.get(`${name}-far`)?.[0]?.geometry;
  assert.ok(shape);
  shape.computeBoundingBox();
  const { min, max } = shape.boundingBox ?? new THREE.Box3(), half = [Math.max(max.x, -min.x) * scale[0], Math.max(max.z, -min.z) * scale[2]] as const, roof = roofOf(shape, scale);
  return { name, roof, half, pieces: dressRoof(roof, half, site) };
});

test('a ray from above finds the ridge of a gabled roof, its slopes and nothing beside the eaves', () => {
  const gable = new THREE.BufferGeometry(), at = [-3, 6, -4, 3, 6, -4, 3, 9, 0, -3, 6, -4, 3, 9, 0, -3, 9, 0, -3, 6, 4, -3, 9, 0, 3, 9, 0, -3, 6, 4, 3, 9, 0, 3, 6, 4];
  const wound = at.flatMap((_, i) => (i % 9 === 0 ? [...at.slice(i, i + 3), ...at.slice(i + 6, i + 9), ...at.slice(i + 3, i + 6)] : []));
  const read = (corners: readonly number[]) => roofOf(gable.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)), [1, 1, 1]);
  const find = [read(at), read(wound)].find((roof) => roof(0, 1));
  assert.ok(find);
  assert.ok(Math.abs((find(0, 0)?.y ?? 0) - 9) < 1e-6 && Math.abs((find(1, -2)?.y ?? 0) - 7.5) < 1e-6 && Math.abs((find(-1, 2)?.y ?? 0) - 7.5) < 1e-6);
  assert.equal(find(0, 4.2), null);
  assert.equal(find(3.4, 0), null);
});

test('every house of the curl carries its own fittings, and all of them sit on the roof', () => {
  const looks = new Set<string>();
  for (const { roof, pieces, name } of roofs) {
    assert.ok(pieces.length >= 4 && pieces.length < 40, `${name} ${pieces.length}`);
    const spot = new THREE.Vector3(), foot = new THREE.Vector3();
    for (const { at, kind } of pieces) {
      spot.setFromMatrixPosition(at);
      const under = roof(spot.x, spot.z);
      assert.ok(under, `${name} ${kind}`);
      foot.set(0, -0.5, 0).applyMatrix4(at);
      const above = foot.sub(new THREE.Vector3(spot.x, under.y, spot.z)).dot(under.normal);
      assert.ok(above < (kind === PIECE.glass || kind === PIECE.cells ? 0.06 : ROOFS.deck.posts + 0.2), `${name} ${kind} ${above}`);
    }
    looks.add(pieces.map(({ kind }) => kind).join(''));
  }
  assert.ok(looks.size > roofs.length / 3);
});

test('skylights and solar panels lie in the slope of the roof, and only some skylights are lit', () => {
  let lit = 0, dark = 0;
  for (const { roof, pieces } of roofs) for (const { at, kind, glow } of pieces) {
    if (kind !== PIECE.glass && kind !== PIECE.cells) continue;
    const spot = new THREE.Vector3().setFromMatrixPosition(at), up = new THREE.Vector3().setFromMatrixColumn(at, 1).normalize();
    assert.ok(up.dot(roof(spot.x, spot.z)?.normal ?? new THREE.Vector3()) > 0.999);
    if (kind === PIECE.glass) glow > 0 ? lit++ : dark++;
  }
  assert.ok(lit > 20 && dark > 20, `${lit} ${dark}`);
});

test('a terrace and its shade stand only where the roof is flat', () => {
  const terraces = new Set(roofs.flatMap(({ name, pieces }) => (pieces.some(({ kind }) => kind === PIECE.wood) ? [name] : [])));
  assert.deepEqual([...terraces].sort(), ['house-06', 'house-13']);
  const lies = lieOn(new THREE.Vector3(0, 1, 0));
  assert.ok(Math.abs(lies.determinant() - 1) < 1e-9);
  assert.deepEqual(dressRoof(roofs[0]?.roof ?? (() => null), roofs[0]?.half ?? [1, 1], 0).length, roofs[0]?.pieces.length);
});

test('every cap lies on its chimney', () => {
  const { cap } = ROOFS.stack, size = new THREE.Vector3(), below = new THREE.Vector3();
  let caps = 0;
  for (const { pieces } of roofs) pieces.forEach(({ at }, i) => {
    const under = pieces[i - 1]?.at;
    size.setFromMatrixScale(at);
    if (!under || Math.abs(size.x - cap[0]) > 1e-6 || Math.abs(size.y - cap[1]) > 1e-6) return;
    below.setFromMatrixScale(under);
    assert.ok(Math.abs((at.elements[13] ?? 0) - size.y / 2 - ((under.elements[13] ?? 0) + below.y / 2)) < 1e-6);
    caps++;
  });
  assert.ok(caps > 20, `${caps}`);
});
