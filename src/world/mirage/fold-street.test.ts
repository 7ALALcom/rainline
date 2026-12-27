import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldLamps, foldWidth } from '../../../sim/mirage/fold-blocks.ts';
import { CROSSING, foldAt, foldLength, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import { buildTrack } from '../../../sim/track.ts';
import { planCity } from './city.ts';
import { createMirageUniforms } from './finish.ts';
import { foldMatrix, foldSideFrame } from './fold-layout.ts';
import { buildFoldStreet, foldSheet, STREET } from './fold-street.ts';
import { partMatrix } from './parts.ts';
import { planRetaining } from './retaining.ts';

const track = buildTrack(MIRAGE_COAST);

test('the rising street and returning overhang clear the existing city walls and roof fixtures', () => {
  const city = planCity(track), bank = planRetaining(track, city.walls), grid = new Map<number, THREE.Vector3[]>();
  const bin = (n: number) => Math.floor(n / 8), key = (x: number, y: number, z: number) => (x * 1024 + y) * 1024 + z;
  const vertex = new THREE.Vector3(), placement = new THREE.Matrix4();
  const corner = (): void => {
    if (vertex.y < 0) return;
    const id = key(bin(vertex.x), bin(vertex.y), bin(vertex.z));
    const cell = grid.get(id);
    if (cell) cell.push(vertex.clone());
    else grid.set(id, [vertex.clone()]);
  };
  for (const { positions } of [city.walls, city.trim, bank.stone]) for (let i = 0; i < positions.length; i += 3) {
    vertex.fromArray(positions, i);
    corner();
  }
  for (const part of [...city.stone, ...city.metal, ...city.round, ...bank.parts, ...bank.iron, ...bank.lamps]) {
    partMatrix(part, placement);
    for (const side of [-0.5, 0.5]) for (const end of [-0.5, 0.5]) for (const up of [-0.5, 0.5]) {
      vertex.set(side, up, end).applyMatrix4(placement);
      corner();
    }
  }
  let checked = 0;
  const margin = STREET.run + STREET.depth;
  for (let s: number = FOLD.rise[1]; s <= FOLD.sink[0]; s += 2) for (let length = 0; length < CROSSING.length; length += STREET.run) for (const side of [-1, 0, 1]) {
    const at = foldAt(length);
    const { point, forward, normal, right, width: wide } = side ? foldSideFrame(track, at, 0, s, side) : { ...foldStreetFrame(track, at, 0, s), width: STREET.join };
    const y = point.y + foldLift(s);
    if (y < -margin) continue;
    const dx = wide * Math.abs(right.x) + margin, dz = wide * Math.abs(right.z) + margin;
    for (let ix = bin(point.x - dx); ix <= bin(point.x + dx); ix++) for (let iz = bin(point.z - dz); iz <= bin(point.z + dz); iz++) for (let iy = bin(y - margin); iy <= bin(y + margin); iy++) {
      const cell = grid.get(key(ix, iy, iz));
      if (!cell) continue;
      checked++;
      for (const p of cell) {
        vertex.set(p.x - point.x, p.y - y, p.z - point.z);
        const across = vertex.dot(right);
        if (Math.abs(across) > wide || side && across * side < STREET.join || Math.abs(vertex.dot(forward)) > STREET.run) continue;
        const up = vertex.dot(normal);
        assert.ok(up > BLOCKS.walk || up < -STREET.depth, `city at ${p.toArray()} touches street ${length} at progress ${s}`);
      }
    }
  }
  assert.ok(checked > 0);
});

test('the paving and retaining walls use the city scans, release them and light occupied windows only after dusk', async (t) => {
  t.mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (src: string) => ({ src }));
  const town = new THREE.Texture(), { mesh } = buildFoldStreet(track, createMirageUniforms(), town);
  let released = false;
  town.addEventListener('dispose', () => { released = true; });
  const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  Reflect.apply(mesh.material.onBeforeCompile, mesh.material, [shader, null]);
  assert.equal(shader.uniforms['tWallTown']?.value, town);
  assert.match(shader.fragmentShader, /textureGrad\(tWallTown,/);
  assert.match(shader.vertexShader, /vFoldGlow = aFoldGlow/);
  assert.match(shader.fragmentShader, /dot\(vFoldGlow,/);
  await Promise.resolve();
  let disposed = 0;
  for (const [slot, channel] of Object.entries({ tFoldStone: 'diff', tFoldRelief: 'nor_gl', tFoldRough: 'rough' })) {
    const texture: unknown = shader.uniforms[slot]?.value;
    assert.ok(texture instanceof THREE.Texture);
    assert.deepEqual(texture.image, { src: `textures/sidewalk_${channel}.jpg` });
    assert.equal(texture.colorSpace, channel === 'diff' ? THREE.SRGBColorSpace : THREE.NoColorSpace);
    assert.ok(shader.fragmentShader.includes(`textureGrad(${slot}, slabUv`));
    texture.addEventListener('dispose', () => { disposed++; });
  }
  for (const [slot, channel] of Object.entries({ tWallStone: 'colour', tWallRelief: 'normal' })) {
    const texture: unknown = shader.uniforms[slot]?.value;
    assert.ok(texture instanceof THREE.Texture);
    assert.deepEqual(texture.image, { src: `mirage/city/blocks-${channel}.webp` });
    assert.equal(texture.colorSpace, channel === 'colour' ? THREE.SRGBColorSpace : THREE.NoColorSpace);
    assert.equal(texture.anisotropy, 16);
    assert.ok(shader.fragmentShader.includes(`textureGrad(${slot}, stoneUv`));
    texture.addEventListener('dispose', () => { disposed++; });
  }
  assert.match(shader.fragmentShader, /float evening = smoothstep\([^)]*uTurn\)/);
  assert.match(shader.fragmentShader, /\* evening \* occupied \* glass/);
  assert.doesNotMatch(shader.fragmentShader, /NaN|undefined|Infinity/);
  mesh.geometry.dispose();
  mesh.material.dispose();
  assert.equal(disposed, 5);
  assert.equal(released, false);
  town.dispose();
});

test('both retaining walls retreat into their kerbs as the street climbs and return on rewind', () => {
  const { geometry, update } = foldSheet(track);
  const wall = geometry.getAttribute('aGallery'), skirt = geometry.getAttribute('aSkirt'), uv = geometry.getAttribute('uv');
  const heights = (s: number): number[] => {
    update(s);
    let sea = 0, land = 0;
    for (let i = 0; i < wall.count; i++) {
      const size = wall.getX(i);
      if (!size) continue;
      assert.equal(skirt.getX(i), 1);
      assert.ok(!uv.getX(i) || uv.getX(i) === Math.abs(size));
      sea = Math.max(sea, -size);
      land = Math.max(land, size);
    }
    return [sea - STREET.depth, land - STREET.depth];
  };
  const initial = heights(FOLD.sweep[0]);
  assert.ok(initial.every((height, i) => height >= (i === 0 ? BLOCKS.seaRise[1] : BLOCKS.landRise[1])));
  let previous = initial;
  for (let s: number = FOLD.sweep[0]; s <= FOLD.sweep[1]; s++) {
    const current = heights(s);
    assert.ok(current.every((value, i) => value <= (previous[i] ?? 0) + 0.001));
    previous = current;
  }
  assert.ok(heights(FOLD.closed).every((height) => height < STREET.gallery.reveal[0]));
  assert.deepEqual(heights(FOLD.sweep[0]), initial);
  geometry.dispose();
});

test('the pools of light stay under every lantern on the approach, curl and return', () => {
  const { geometry, update } = foldSheet(track);
  const uv = geometry.getAttribute('uv'), apron = geometry.getAttribute('aSkirt'), glow = geometry.getAttribute('aFoldGlow');
  const lights = foldLamps().map((site) => {
    const at = foldLength(site.station);
    let sample = -1, distance = Infinity;
    for (let i = 0; i < uv.count; i++) {
      if (apron.getX(i) || uv.getX(i) * site.across < 0) continue;
      const away = Math.abs(uv.getY(i) - at);
      if (away < distance) { distance = away; sample = i; }
    }
    assert.ok(distance < STREET.run / 2);
    return { site, sample, distance };
  });
  const size = new THREE.Vector3();
  for (const progress of [FOLD.sweep[0], 700, 716, 725, 735, FOLD.closed, FOLD.sweep[0]]) {
    update(progress);
    for (const { site, sample, distance } of lights) {
      const power = size.setFromMatrixScale(foldMatrix(track, site, progress)).z ** 2;
      const value = Math.abs(site.across) === BLOCKS.lamp.offset ? glow.getX(sample) : glow.getY(sample);
      assert.ok(Math.abs(value - power * Math.exp(-STREET.lightFalloff * distance ** 2)) < 1e-5);
    }
  }
  geometry.dispose();
});

test('the flanking streets curl up and back with the main road, exposing the same sidewalks when rewound', () => {
  const { geometry, update } = foldSheet(track), position = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv'), skirt = geometry.getAttribute('aSkirt'), saved = Array.from(position.array);
  for (const progress of [FOLD.sweep[0], 695, 710, 736, 765, 875, FOLD.closed, 984, FOLD.release[1], FOLD.closed]) {
    update(progress);
    const normals = geometry.getAttribute('normal'), sides = new Set<number>(), expected = new Set<number>();
    for (let i = 0; i < uv.count; i++) {
      if (skirt.getX(i)) continue;
      const lateral = uv.getX(i), at = foldAt(uv.getY(i));
      const { point, normal, width } = foldSideFrame(track, at, lateral, progress);
      assert.ok(width <= foldWidth(lateral, point.y + foldLift(progress)) + 1e-6);
      if (width === BLOCKS.width) expected.add(Math.sign(lateral));
      const height = (position.getX(i) - point.x) * normal.x + (position.getY(i) - point.y) * normal.y + (position.getZ(i) - point.z) * normal.z;
      assert.ok(height > -0.001 && height < BLOCKS.walk + 0.001);
      assert.ok(Math.abs(lateral) >= STREET.join - 0.001 && Math.abs(lateral) <= width + 0.001);
      if (Math.abs(lateral) === BLOCKS.width) {
        sides.add(Math.sign(lateral));
        assert.ok(normals.getX(i) * normal.x + normals.getY(i) * normal.y + normals.getZ(i) * normal.z > 0);
      }
    }
    assert.deepEqual(sides, new Set([-1, 1]));
    assert.deepEqual(sides, expected);
    if (progress === FOLD.closed) assert.deepEqual(Array.from(position.array), saved);
  }
  geometry.dispose();
});
