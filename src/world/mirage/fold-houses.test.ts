import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import sharp from 'sharp';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { buildTrack } from '../../../sim/track.ts';
import { REFLECTED_LAYER } from '../../render/reflection.ts';
import { fadeKeeps, fadeOf } from './crossfade.ts';
import { createMirageUniforms } from './finish.ts';
import { buildFoldHouses, foldFoundation, foldHouse } from './fold-houses.ts';
import { FOLD_LOT, foldMatrix } from './fold-layout.ts';
import { loadTown, TOWN, type TownAssets } from './town.ts';

const track = buildTrack(MIRAGE_COAST), lots = foldLots(), homes = lots.map((_, i) => foldHouse(i, lots.length));
const models = new Map(homes.map((house) => [house.name, house]));

async function readHouses(): Promise<TownAssets> {
  mock.method(globalThis, 'fetch', async (file: string) => new Response(new Uint8Array(readFileSync(`public/${file}`))));
  mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (file: string) => ({ src: file }));
  try { return await loadTown(); } finally { mock.restoreAll(); }
}

const assets = await readHouses();

test('the two pale bell towers are on the high street and the neighbouring homes have different silhouettes', () => {
  const churches = homes.flatMap(({ name }, i) => name === 'house-08' ? [lots[i]] : []);
  assert.equal(churches.length, 2);
  assert.deepEqual(new Set(churches.map((lot) => lot?.across)), new Set([-BLOCKS.rows[1], BLOCKS.rows[1]]));
  assert.ok(models.size >= 6 && homes.every(({ name }, i) => name !== homes[i - 1]?.name));
  assert.deepEqual(homes, lots.map((_, i) => foldHouse(i, lots.length)));
});

test('both versions of every house fit their lot, including the chimney and eaves, without shortening the original harbour foundations', () => {
  for (const { name, scale } of models.values()) for (const level of TOWN.levels) {
    const model = assets.kit.get(`${name}-${level.name}`)?.[0];
    assert.ok(model);
    const copy = foldFoundation(model.geometry);
    copy.computeBoundingBox();
    model.geometry.computeBoundingBox();
    assert.ok(copy.boundingBox && model.geometry.boundingBox);
    assert.equal(model.geometry.boundingBox.min.y, -7);
    const { min, max } = copy.boundingBox.clone().applyMatrix4(new THREE.Matrix4().makeScale(...scale));
    const { halfWidth, halfDepth, foundation, top } = FOLD_LOT;
    assert.ok(min.x >= -halfWidth && max.x <= halfWidth && min.z >= -halfDepth && max.z <= halfDepth, name);
    assert.ok(min.y >= Math.fround(foundation) && min.y < 0 && max.y < top && max.y > 10, name);
  }
});

test('the district reuses the detailed house atlas with linear tangent normals and varying green-channel roughness', async () => {
  const { map, normalMap, surface } = assets.near;
  assert.equal(map.colorSpace, THREE.SRGBColorSpace);
  assert.equal(normalMap.colorSpace, THREE.NoColorSpace);
  assert.equal(surface.colorSpace, THREE.NoColorSpace);
  for (const texture of [map, normalMap, surface, assets.far.map, assets.far.normalMap, assets.mask]) {
    assert.equal(texture.anisotropy, 16);
    assert.ok(texture.generateMipmaps && texture.minFilter === THREE.LinearMipmapLinearFilter);
    const source: unknown = texture.image;
    assert.ok(source && typeof source === 'object' && 'src' in source && typeof source.src === 'string');
    const image = sharp(`public/${source.src}`), { width, height } = await image.metadata();
    assert.ok(width >= 1024 && height >= 1024);
    if (texture === surface) {
      const green = await image.resize(64).extractChannel(1).raw().toBuffer();
      assert.ok(Math.max(...green) - Math.min(...green) > 20);
    }
  }
});

test('the same lots turn with the fold and retain their colours through the reflected detail transition, including when rewinding', () => {
  const shared = createMirageUniforms(), sites = lots.map(() => new THREE.Matrix4());
  const { group, update } = buildFoldHouses(assets, shared, sites);
  const lookup = new Map(homes.map(({ seed }, i) => [Math.fround(seed), i]));
  assert.equal(group.children.length, models.size * TOWN.levels.length);
  for (const station of [FOLD.sweep[0], 705, 730, 800, FOLD.closed, 1000, FOLD.release[1], FOLD.closed, 705, FOLD.sweep[0]]) {
    const sample = track.samples.find(({ s }) => s >= station);
    assert.ok(sample);
    shared.uWatch.value.set(sample.x, sample.z, 1, 0);
    lots.forEach((lot, i) => foldMatrix(track, lot, station, sites[i]));
    update();
    const seen = new Uint8Array(sites.length);
    for (const mesh of group.children) {
      assert.ok(mesh instanceof THREE.InstancedMesh && mesh.layers.isEnabled(REFLECTED_LAYER) && mesh.customDepthMaterial);
      const geometry: THREE.BufferGeometry = mesh.geometry;
      const paint = geometry.getAttribute('aPaint'), fade = geometry.getAttribute('aFade');
      for (let i = 0; i < mesh.count; i++) {
        const index = lookup.get(paint.getW(i)) ?? -1, site = sites[index], home = homes[index];
        assert.ok(site && home && mesh.name.startsWith(`fold-${home.name}-`));
        const actual = new THREE.Matrix4(), expected = site.clone().scale(new THREE.Vector3(...home.scale));
        mesh.getMatrixAt(i, actual);
        assert.deepEqual(actual.elements, expected.elements.map(Math.fround));
        assert.deepEqual([paint.getX(i), paint.getY(i), paint.getZ(i)], home.colour.map(Math.fround));
        const away = Math.hypot(actual.elements[12] - sample.x, actual.elements[14] - sample.z);
        if (fadeKeeps(fadeOf(fade.getX(i), fade.getY(i), away), 0.5)) seen[index] = (seen[index] ?? 0) + 1;
      }
    }
    assert.ok(seen.every((copies, i) => copies === (sites[i]?.determinant() ? 1 : 0)));
    if (station === FOLD.sweep[0]) assert.ok(seen.every((copies) => copies === 0));
    if (station === 705) assert.ok(seen.includes(1) && seen.includes(0));
    if (station >= 800) assert.ok(seen.every((copies) => copies === 1));
  }
});

test('the folded walls read the district probes and the light of their own windows without the harbour height map', () => {
  const shared = createMirageUniforms();
  const { group } = buildFoldHouses(assets, shared, [new THREE.Matrix4()]);
  for (const mesh of group.children) {
    assert.ok(mesh instanceof THREE.InstancedMesh && mesh.material instanceof THREE.MeshStandardMaterial);
    const uniforms: Record<string, THREE.IUniform> = {}, { vertexShader, fragmentShader } = THREE.ShaderLib.standard;
    const source = { uniforms, vertexShader, fragmentShader };
    Reflect.apply(mesh.material.onBeforeCompile, mesh.material, [source, null]);
    assert.equal(uniforms.tFoldLight, shared.tFoldLight);
    assert.equal(uniforms.tTownSurface?.value, assets.near.surface);
    assert.match(source.fragmentShader, /townGlow \* diffuseColor.rgb \* foldSill/);
    assert.doesNotMatch(source.fragmentShader, /tTownShade/);
  }
});
