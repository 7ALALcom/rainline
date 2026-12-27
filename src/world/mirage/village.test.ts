import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack } from '../../../sim/track.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { loadDress } from './dress.ts';
import { createMirageUniforms } from './finish.ts';
import { HARBOUR } from './harbour.ts';
import { loadKit } from './kit.ts';
import { LANDMARKS, type LandmarkSite, type LandmarkView } from './landmarks.ts';
import { KIT_FORMS, villageHouses } from './village-plan.ts';
import { PROPS, storeDoors, villageLamps } from './village-props.ts';
import { VILLAGE_SKIN } from './village-skin.ts';
import { STUFF } from './village-works.ts';
import { buildVillage, frontsOf, layStone, stoneMesh, VILLAGE_SHOW } from './village.ts';

const original = globalThis.fetch;
globalThis.fetch = async (url) => new Response(readFileSync(`public/${String(url)}`));
const [kit, dress] = await Promise.all([loadKit('mirage/houses/houses.bin'), loadDress()]);
globalThis.fetch = original;

function whole(): readonly [geometry: THREE.BufferGeometry, rests: number] {
  const steps = layStone(track, kit);
  let step = steps.next(), rests = 0;
  for (; !step.done; rests++) step = steps.next();
  return [step.value, rests];
}

const track = buildTrack(MIRAGE_COAST), [geometry, rests] = whole(), position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal'), tag = geometry.getAttribute('aTag');

test('the village is one sound mesh within its budget', () => {
  assert.ok(position.count % 3 === 0 && position.count / 3 < 34_000, `${position.count / 3} triangles`);
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < position.count; i += 3) {
    const area = b.fromBufferAttribute(position, i + 1).sub(a.fromBufferAttribute(position, i)).cross(c.fromBufferAttribute(position, i + 2).sub(a)).length() / 2;
    assert.ok(Number.isFinite(area));
    for (const corner of [i, i + 1, i + 2]) assert.ok(Math.hypot(normal.getX(corner), normal.getY(corner), normal.getZ(corner)) > 0.5, String(corner));
  }
});

test('the village is built in short steps, so the game never stops for it', () => {
  assert.ok(VILLAGE_SHOW.slice <= 3000 && rests >= position.count / VILLAGE_SHOW.slice + 16, String(rests));
});

test('faces look the way they are wound, so none is dark on its lit side', () => {
  const [a, b, c, way] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  let wrong = 0;
  for (let i = 0; i < position.count; i += 3) {
    b.fromBufferAttribute(position, i + 1).sub(a.fromBufferAttribute(position, i)).cross(c.fromBufferAttribute(position, i + 2).sub(a));
    way.set(0, 0, 0);
    for (const corner of [i, i + 1, i + 2]) way.add(c.fromBufferAttribute(normal, corner));
    if (b.length() > 1e-4 && b.dot(way) < 0) wrong++;
  }
  assert.equal(wrong, 0);
});

test('corners and steps lose light of the sky, never paint, and only boats carry a beat', () => {
  let dim = 0;
  for (let i = 0; i < tag.count; i++) {
    const stone = tag.getX(i) <= STUFF.slab, held = tag.getW(i);
    assert.ok(stone ? held > VILLAGE_SKIN.shade.least - 1 && held <= 0 : held >= 0 && held < 1, String(held));
    if (held < -0.25) dim++;
  }
  assert.ok(dim > 500 && dim < tag.count * 0.3, String(dim));
});

test('the quay lamps light the stone beside them and leave the rest dark', () => {
  let lit = 0, most = 0;
  const lamps = villageLamps(track).map(({ at }) => at);
  for (let i = 0; i < tag.count; i++) {
    const glow = tag.getY(i), near = Math.min(...lamps.map(([x, y, z]) => Math.hypot(x - position.getX(i), y - position.getY(i), z - position.getZ(i))));
    assert.ok(glow >= 0 && glow <= VILLAGE_SHOW.spill.most + 1e-6);
    if (near > VILLAGE_SHOW.spill.reach) assert.equal(glow, 0);
    if (glow > 0.2) lit++;
    most = Math.max(most, glow);
  }
  assert.ok(most > 0.4 && lit > tag.count * 0.01 && lit < tag.count * 0.35, `${most} ${lit / tag.count}`);
});

test('the stone is drawn in the water, casts a shadow and stays out of the wet road', () => {
  const mesh = stoneMesh(geometry, track, kit, dress, createMirageUniforms(), { value: 0 });
  assert.ok(mesh.castShadow && mesh.receiveShadow && mesh.layers.isEnabled(UNREFLECTED_LAYER) && mesh.layers.isEnabled(WATER_LAYER) && !mesh.layers.isEnabled(0));
  assert.ok(mesh.material instanceof THREE.MeshStandardMaterial && mesh.material.vertexColors && mesh.material.map && mesh.material.normalMap);
});

test('doors find their wall, and a house that is missing has none', () => {
  const fronts = frontsOf(kit), none = frontsOf(new Map());
  assert.ok(fronts.bays(6).length > 0 && Number.isFinite(fronts.wall(6, 0, 4)));
  assert.ok(none.bays(6).length === 0 && !Number.isFinite(none.wall(6, 0, 4)));
});

test('no shutter, balcony or wall comes through the doors of the boat stores', () => {
  const fronts = frontsOf(kit), { wide, tall, frame, step } = PROPS.doors, reach = wide / 2 + frame;
  let doors = 0;
  for (const house of villageHouses(track)) for (const { middle, wall, front } of storeDoors(house, fronts)) {
    const floor = house.ground - house.y, form = KIT_FORMS[house.kind], where = `${house.station} at ${middle.toFixed(2)}`;
    assert.ok(fronts.foremost(house.kind, [middle - reach, middle + reach], [floor, floor + tall + frame]) < front - step * 2, where);
    assert.ok(front - wall < 0.3 && form && middle - reach > -form.left && middle + reach < form.right, where);
    doors++;
  }
  assert.ok(doors >= 9, String(doors));
});

test('the village waits for the first picture, fades in within two seconds and rests while the car is in the tunnel', () => {
  assert.ok(LANDMARKS.includes(buildVillage));
  const { group, overlays, update } = buildVillage({ track, shared: createMirageUniforms(), stage: { drawnSize: () => ({ width: 1920, height: 1080 }), settleIn: () => Promise.resolve() } } as unknown as LandmarkSite), look = (station: number): void => update({ dt: 1 / 60, night: 0, station } as LandmarkView);
  assert.deepEqual(overlays, [group]);
  assert.equal(group.children.length, 1);
  look((HARBOUR.hidden[0] + HARBOUR.hidden[1]) / 2);
  assert.ok(!group.visible);
  look(1850);
  assert.ok(group.visible);
  assert.ok(VILLAGE_SHOW.fadeFrames >= 30 && VILLAGE_SHOW.fadeFrames <= 60 * VILLAGE_SHOW.fadeSeconds && VILLAGE_SHOW.fadeSeconds < 2);
  assert.ok(new Set(Object.values(STUFF)).size === 6);
});
