import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST, roadLift, WIDTH } from '../../../sim/mirage/course.ts';
import { buildTrack, frameAlong } from '../../../sim/track.ts';
import { AQUEDUCT, coreSheet, fillCore, mayArrive, ownBeds, restFor, ruinPlace, ruinPlants, shareOut, type RuinNote } from './aqueduct.ts';
import { OPEN } from './aqueduct-losses.ts';
import { dressKit } from './aqueduct-stones.ts';
import { faceAt, wearKit } from './aqueduct-wear.ts';
import { DRESS, PLANT_ROW, type Dress, type DressNote } from './dress.ts';
import type { FloraAssets, SpeciesName } from './flora.ts';
import { loadKit, type Kit } from './kit.ts';
import { openPack, type Pack } from './pack.ts';

const CAR_SPACE = 4.5;

globalThis.fetch = async (path) => new Response(readFileSync(`public/${String(path)}`));
await MeshoptDecoder.ready;
function open<Note>(path: string): Pack<Note> {
  const file = readFileSync(`public/${path}`);
  return openPack<Note>(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), MeshoptDecoder);
}

interface Corner {
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const quiet = (): Promise<void> => Promise.resolve();
const cornersOf = (name: string, geometry: THREE.BufferGeometry): Corner[] => { const at = geometry.getAttribute('position'); return Array.from({ length: at.count }, (_, i) => ({ name, x: at.getX(i), y: at.getY(i), z: at.getZ(i) })); };
const track = buildTrack(MIRAGE_COAST), place = ruinPlace(track), note = JSON.parse(readFileSync(`public/${AQUEDUCT.folder}/aqueduct.json`, 'utf8')) as RuinNote, stones = await dressKit(await loadKit(`${AQUEDUCT.folder}/aqueduct.bin`), quiet);
await wearKit(stones, quiet);
const corners = [...stones].flatMap(([name, meshes]) => meshes.flatMap(({ geometry }) => cornersOf(name, geometry))), filled = await fillCore(note.core, stones, quiet);

function clearOfTheRoad({ name, x, y }: Corner): void {
  const { wide, tall, low, over } = AQUEDUCT.clear, side = Math.abs(x), where = `${name} at ${x.toFixed(2)}, ${y.toFixed(2)}`;
  if (y > low && y < CAR_SPACE) assert.ok(side > wide, where);
  if (y >= CAR_SPACE && y < tall) assert.ok(side > WIDTH.wall, where);
  if (y > low && side < over) assert.ok(y > tall, where);
}

test('the piers stand outside the walls the car slides along, and no stone hangs into the arch', () => {
  const { wide, tall, over } = AQUEDUCT.clear;
  assert.ok(wide > WIDTH.wall + 0.4 && over * 2 >= 17 && tall >= 8);
  assert.deepEqual([...new Set(corners.map(({ name }) => name))].sort(), ['far', 'near', 'rubble']);
  corners.forEach(clearOfTheRoad);
});

test('the rubble and the lining behind the stones stay out of the arch and behind the face of the wall', () => {
  const inside = cornersOf('core', filled), { aOpen, normal } = filled.attributes, index = filled.getIndex();
  assert.ok(aOpen && normal && index && aOpen.count === inside.length && normal.count === inside.length);
  const open = Array.from({ length: aOpen.count }, (_, i) => aOpen.getX(i)), [panels = 0, lining = 0] = [OPEN.panel, OPEN.lining].map((kind) => open.filter((one) => one === kind).length);
  assert.ok(panels === note.core.length * 4 && lining > 2000 && open.length - panels - lining > 2000, `${panels} ${lining} of ${open.length}`);
  assert.ok(index.count / 3 < 10000, `${index.count / 3} triangles`);
  inside.forEach(clearOfTheRoad);
  for (const { x, y, z } of inside) assert.ok(z >= 0 && z < faceAt(y) - 0.02, `${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}`);
  for (let i = 0; i < index.count; i++) assert.ok(index.getX(i) < inside.length);
});

test('the ruin joins the road only where it lies behind the driver, never in view', () => {
  const spot = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, ruin = { ...frameAlong(track, AQUEDUCT.station, { ...spot }) }, wide = Math.cos(70 * Math.PI / 180);
  let metres = 0;
  for (let station = 0; station < track.length; station += 5) {
    if (!mayArrive(station)) continue;
    metres += 5;
    const car = frameAlong(track, station, { ...spot }), x = ruin.x - car.x, z = ruin.z - car.z;
    assert.ok((x * car.tx + z * car.tz) / Math.hypot(x, z) < wide, `in view from ${station}`);
  }
  assert.ok(metres > 1000, String(metres));
  for (const station of [1200, 1500, 1900, 2100, 2200]) assert.ok(!mayArrive(station), String(station));
});

test('the ruin fades in within a second even while the clock stands still', () => {
  assert.ok(AQUEDUCT.fadeFrames >= 30 && AQUEDUCT.fadeFrames <= 60 * AQUEDUCT.fadeSeconds);
});

test('a film never waits for the ruin slice by slice, a race lets every frame through', async () => {
  for (const filmed of [true, false]) {
    let passed = false;
    setTimeout(() => { passed = true; });
    await restFor(filmed)();
    assert.equal(passed, !filmed);
  }
});

test('the near and the far model of the ruin share every pixel, and change over softly', () => {
  const near = new THREE.Vector2(), far = new THREE.Vector2(), [from, to] = AQUEDUCT.changes, metresPerFrame = 1.6;
  let last = 1, steepest = 0;
  for (let away = from - 20; away < to + 20; away += metresPerFrame) {
    shareOut(1, away, { near, far });
    assert.ok(near.x === 0 && near.y === far.x && far.y === 1, `no gap and no overlap at ${away}`);
    steepest = Math.max(steepest, last - near.y);
    assert.ok(near.y <= last);
    last = near.y;
  }
  assert.ok(last === 0 && steepest < 0.12, String(steepest));
  shareOut(1, from - 1, { near, far });
  assert.ok(near.y === 1 && far.x === far.y, 'close by only the near model is drawn');
  shareOut(0.4, to + 1, { near, far });
  assert.ok(near.x === near.y && far.x === 0 && far.y === 0.4, 'far away only the far model, as far as it has faded in');
});

test('the ruin crosses the road at a right angle, level with the tarmac', () => {
  const road = frameAlong(track, AQUEDUCT.station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }), middle = new THREE.Vector3().applyMatrix4(place), bay = new THREE.Vector3(20, 0, 0).applyMatrix4(place).sub(middle), back = new THREE.Vector3(0, 0, 6).applyMatrix4(place).sub(middle);
  assert.ok(Math.hypot(middle.x - road.x, middle.z - road.z) < 1e-6 && Math.abs(middle.y - roadLift(AQUEDUCT.station)) < 1e-6);
  assert.ok(Math.abs(bay.x * road.nx + bay.z * road.nz + 20) < 1e-6);
  assert.ok(Math.abs(back.x * road.tx + back.z * road.tz + 6) < 1e-6);
});

test('a sheet of rubble stands behind the stones and never sticks out of them', () => {
  const core = coreSheet(note.core), at = core.getAttribute('position'), index = core.getIndex(), front = new Map<string, number>(), cell = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
  assert.ok(index && note.core.length > 400 && note.core.length < 1000 && at.count === note.core.length * 4 && index.count === note.core.length * 6);
  for (const { name, x, y, z } of corners) if (name === 'near') front.set(cell(x, y), Math.max(front.get(cell(x, y)) ?? 0, z));
  const { wide, tall, low, over } = AQUEDUCT.clear;
  for (let corner = 0; corner < at.count; corner++) {
    const x = at.getX(corner), y = at.getY(corner), z = at.getZ(corner), side = Math.abs(x), where = `${x}, ${y}, ${z}`;
    assert.ok(z > 0.7 && z < 1.7, where);
    assert.ok(y < low || (side > wide || y > CAR_SPACE && side > WIDTH.wall || y > tall && (side > over || y > tall + 1)), where);
    const stone = front.get(cell(x, y));
    assert.ok(stone === undefined || stone > z, `${where} in front of ${stone}`);
  }
});

test('only real plants grow on the stones, and none over the road', () => {
  const names = new Set(open<DressNote>(DRESS.file).note.plants), { wide, tall } = AQUEDUCT.clear;
  assert.ok(note.plants.length > 200, String(note.plants.length));
  for (const [x, y, z, name, scale] of note.plants) {
    assert.ok(names.has(name), name);
    assert.ok([x, y, z].every(Number.isFinite) && scale > 0 && scale < 2, `${name} ${scale}`);
    assert.ok(y > tall || Math.abs(x) > wide, `${name} at ${x.toFixed(1)}, ${y.toFixed(1)}`);
  }
});

test('the plants of the ruin get their own rows', () => {
  const empty = new Float32Array(0), dress: Dress = { note: { rocks: [], plants: [], houses: [], paints: [], poles: [] }, rocks: empty, plants: empty, houses: empty, poles: empty }, made = ruinPlants(note.plants, place, dress), wide = Object.keys(PLANT_ROW).length;
  assert.equal(made.plants.length, note.plants.length * wide);
  assert.ok(made.plants.every(Number.isFinite));
  note.plants.forEach(([, , , name], row) => assert.equal(made.note.plants[made.plants[row * wide + PLANT_ROW.piece] ?? -1], name));
});

test('the beds of the ruin share the leaves of the coast but not its counts', () => {
  const geometry = new THREE.BoxGeometry(), kit: Kit = new Map([['grass-a', [{ material: 'grass', geometry }]]]), assets: FloraAssets = { sheets: new Map(), kits: new Map<SpeciesName, Kit>([['grass', kit]]) }, twin = ownBeds(assets).kits.get('grass')?.get('grass-a')?.[0]?.geometry;
  assert.ok(twin && twin !== geometry);
  assert.ok(twin.getAttribute('position') === geometry.getAttribute('position') && twin.getIndex() === geometry.getIndex());
});
