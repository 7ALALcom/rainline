import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { buildTrack } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { createMirageUniforms } from './finish.ts';
import { planPlates } from './ground.ts';
import type { LandmarkSite } from './landmarks.ts';
import { buildPlateSlabs, slabBase, slabField, slabMatrix, PLATE_SLABS } from './plate-slabs.ts';
import { planRims, platePhase, RIM_LANES, waveFront } from './road-plates.ts';
import { SLAB_SHAPE, slabShape } from './slab-shape.ts';
import { createTileField } from './tiles.ts';

const track = buildTrack(MIRAGE_COAST), plates = planPlates(track), rims = planRims(plates.length), field = slabField(plates, rims, slabShape(false), new THREE.MeshBasicMaterial()), tops = createTileField(plates, new THREE.MeshBasicMaterial(), 'peel');
const { trigger, from: starts, rate, flipMetres, until: ends } = PLATE_WAVE, lates = plates.map(({ station, delay }) => station + delay);
const first = trigger + (Math.min(...lates) - starts) / rate, last = trigger + (Math.max(...lates) + flipMetres - starts) / rate, during = (share: number): number => first + (last - first) * share;

test('a slab hangs under the very plate it belongs to, wherever that plate is in the air', () => {
  const slab = new THREE.Matrix4(), top = new THREE.Matrix4(), middle = new THREE.Vector3(), turned = new THREE.Quaternion(), size = new THREE.Vector3(), other = { middle: new THREE.Vector3(), turned: new THREE.Quaternion(), size: new THREE.Vector3() };
  for (const station of [0.2, 0.5, 0.8].map(during)) {
    let turning = 0;
    tops.update((tile) => platePhase(waveFront(station), tile));
    plates.forEach((plate, i) => {
      const phase = platePhase(waveFront(station), plate);
      if (phase < 0.1 || phase > 0.98) return;
      turning++;
      slabMatrix(plate, slabBase(plate), phase, slab).decompose(middle, turned, size);
      tops.mesh.getMatrixAt(i, top);
      top.decompose(other.middle, other.turned, other.size);
      assert.ok(middle.distanceTo(other.middle) < 1e-3 && turned.angleTo(other.turned) < 1e-2 && Math.abs(size.x - other.size.x) < 1e-3, `${station} ${i}`);
    });
    assert.ok(turning > 60, `${station} ${turning}`);
  }
});

test('only plates in motion have a body, and there is always room for them', () => {
  const { mesh } = field;
  let most = 0;
  for (let station = first - 10; station < last + 10; station += 1.3) {
    field.update(waveFront(station));
    const moving = plates.filter((plate) => { const phase = platePhase(waveFront(station), plate); return phase > 0 && phase < 1; }).length;
    assert.equal(mesh.visible ? mesh.count : 0, moving, String(station));
    most = Math.max(most, moving);
  }
  assert.ok(most > 80 && most < PLATE_SLABS.most, String(most));
  for (const station of [0, trigger, (last + ends) / 2, ends]) {
    field.update(waveFront(station));
    assert.ok(!mesh.visible, String(station));
  }
});

test('each body lies in the place of its own asphalt sheet and is broken along the same line', () => {
  for (const station of [0.1, 0.5, 0.85].map(during)) {
    field.update(waveFront(station));
    const { geometry, count } = field.mesh, stations = geometry.getAttribute('aStation'), places = geometry.getAttribute('aPlace'), known = new Set<number>();
    assert.ok(count > 20, String(count));
    for (let i = 0; i < count; i++) {
      const plate = plates.findIndex(({ place }) => place.every((value, k) => Math.abs(value - places.getComponent(i, k)) < 1e-3)), tile = plates[plate];
      assert.ok(tile && Math.abs(tile.station - stations.getX(i)) < 1e-3 && Math.abs(tile.station + tile.delay - stations.getY(i)) < 1e-3, String(i));
      known.add(plate);
      for (const name of RIM_LANES) for (let corner = 0; corner < 4; corner++) assert.equal(geometry.getAttribute(name).getComponent(i, corner), rims[name][plate * 4 + corner], `${name} ${i} ${corner}`);
    }
    assert.equal(known.size, count, 'no plate has two bodies');
  }
});

test('bodies, pieces and dust join the road after the first picture, and each of them shows only while the road breaks', async () => {
  const joined: THREE.Object3D[] = [], stage = { settleIn: (root: THREE.Object3D) => { joined.push(root); return Promise.resolve(); } }, metres = 0.8;
  const slabs = buildPlateSlabs({ track, shared: createMirageUniforms(), stage } as unknown as LandmarkSite), eye = new THREE.Vector3(), drive = (from: number, to: number): void => { for (let station = from; station < to; station += metres) slabs.update({ dt: 1 / 60, lap: 1, station, speed: 48, night: 0, dusk: 0, shelter: 0, yaw: 0, eye, car: eye }); };
  drive(first - 60, first - 60 + metres * 40);
  const early = joined.length;
  assert.equal(early, 0, 'the first pictures wait for nothing');
  drive(first - 20, first - 20 + metres * 9);
  await new Promise((done) => { setImmediate(done); });
  const [root] = joined, [body, pieces, dust] = root?.children ?? [];
  assert.ok(joined.length === 1 && root?.parent === slabs.group && body && pieces && dust);
  const shown = (): boolean[] => [body.visible, pieces.visible, dust.children.some(({ visible }) => visible)];
  drive(first - 9, first - 1);
  assert.deepEqual(shown(), [false, false, false]);
  drive(first - 1, during(0.6));
  assert.deepEqual(shown(), [true, true, true]);
  drive(during(0.6), last + 200);
  assert.deepEqual(shown(), [false, false, false]);
  assert.ok(body.castShadow && body.receiveShadow && pieces.receiveShadow);
  for (const { layers } of [body, pieces]) assert.ok(layers.isEnabled(UNREFLECTED_LAYER) && !layers.isEnabled(0), 'the wet road mirrors neither of them');
});

test('a body rises out of the road before it is seen, so it does not flicker through the asphalt', () => {
  const { until } = SLAB_SHAPE.sink, slab = new THREE.Matrix4(), top = new THREE.Matrix4(), height = (matrix: THREE.Matrix4): number => new THREE.Vector3().setFromMatrixPosition(matrix).y;
  assert.ok(until > 0.02 && until < 0.2, String(until));
  for (const phase of [0, until]) {
    tops.update(() => phase);
    plates.forEach((plate, i) => {
      tops.mesh.getMatrixAt(i, top);
      const below = height(top) - height(slabMatrix(plate, slabBase(plate), phase, slab));
      assert.ok(phase === 0 ? below > SLAB_SHAPE.rings[0].y + 0.01 : Math.abs(below) < 1e-3, `${i} ${phase} ${below}`);
    });
  }
});
