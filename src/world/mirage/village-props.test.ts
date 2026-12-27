import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { Solid } from './solid.ts';
import { edgeAt, KIT_FORMS, quayAt, spotAt, VILLAGE, villageHouses } from './village-plan.ts';
import { beaconAt, dressVillage, PROPS, storeDoors, villageLamps, villageLights, type HouseFronts } from './village-props.ts';
import { moleLine, STUFF, WORKS } from './village-works.ts';

const track = buildTrack(MIRAGE_COAST), houses = villageHouses(track), solid = new Solid(), bay = { side: 0, storey: 1, low: -3, high: -2, sill: 0.9, head: 2.3, shut: false, leaved: true } as const, fronts: HouseFronts = { bays: () => [bay], wall: () => 4, foremost: () => 4 };
const pieces: number[] = [];
for (const steps = dressVillage(solid, track, fronts); !steps.next().done;) pieces.push(solid.count);

function inHouse(x: number, z: number, room: number): boolean {
  return houses.some(({ kind, yaw, ...house }) => {
    const form = KIT_FORMS[kind], dx = x - house.x, dz = z - house.z, across = dx * Math.cos(yaw) - dz * Math.sin(yaw), deep = dx * Math.sin(yaw) + dz * Math.cos(yaw);
    return form ? across > -form.left + 0.45 - room && across < form.right - 0.45 + room && deep > -form.back + 0.45 - room && deep < form.front - 0.45 + room : false;
  });
}

test('everything on the quay has sound faces and stays cheap', () => {
  const { positions, normals, tags, colours, count } = solid;
  assert.ok(positions.every(Number.isFinite) && normals.every(Number.isFinite) && colours.every((one) => one >= 0 && one <= 1));
  for (let i = 0; i < count; i++) assert.ok(Math.hypot(normals[i * 3] ?? 0, normals[i * 3 + 1] ?? 0, normals[i * 3 + 2] ?? 0) > 0.5, String(i));
  for (let i = 0; i < count; i++) assert.ok([STUFF.block, STUFF.paint, STUFF.cloth, STUFF.glass].some((stuff) => stuff === tags[i * 4]) && tags[i * 4 + 3] === 0, String(i));
  assert.ok(count / 3 < 12_500, `${count / 3} triangles`);
});

test('the quay is dressed a piece at a time', () => {
  const laid = [...pieces, solid.count].map((corners, i) => corners - (pieces[i - 1] ?? 0));
  assert.ok(laid.length > 6 && laid.every((corners) => corners > 0 && corners < solid.count / 2), laid.join(' '));
});

test('every light hangs in a real lamp that stands on the ground, outside the houses', () => {
  const lamps = villageLamps(track), lights = villageLights(track);
  assert.equal(lights.length, lamps.length + 1);
  lamps.forEach(({ at: [x, y, z], foot, tall }, i) => {
    const { progress, lateral } = locate(track, x, z, null), light = lights[i];
    assert.ok(light && light.at[0] === x && light.at[1] === y && light.at[2] === z);
    assert.ok(tall > 2.5 && Math.abs(y - foot - tall) < 1e-9 && foot >= quayAt(progress) - 0.05);
    assert.ok(lateral > edgeAt(progress) + 0.6 && !inHouse(x, z, 0.3), `lamp ${i}`);
  });
  const [x, y, z] = beaconAt(track), { to } = moleLine(track), last = lights.at(-1);
  assert.ok(x === to[0] && z === to[1] && y > SEA_LEVEL + 1.5 && last && last.at[1] - y > 4);
});

test('nothing on the quay stands in a wall, over the edge, in the slip or in anything else', () => {
  const { bollards, lamps, heaps, heap, crates, pots, canopies, canopy } = PROPS, { from, until } = VILLAGE.slip;
  const spots: readonly (readonly [string, number, number, number])[] = [
    ...bollards.stations.map((station) => ['bollard', station, bollards.in, 0.25] as const), ...lamps.stations.map((station) => ['lamp', station, lamps.in, 0.2] as const), ...heaps.map(([station]) => ['heap', station, heap.in, 0.9] as const),
    ...crates.stations.map((station) => ['crates', station + 0.7, crates.in, 0.5] as const), ...pots.spots.map(([station, inside]) => ['pot', station, inside, 0.35] as const), ...canopies.map(({ station }) => ['canopy', station, canopy.in, 1.2] as const),
  ];
  for (const [i, [name, station, inside, room]] of spots.entries()) {
    const [x, z] = spotAt(track, station, edgeAt(station) + inside);
    assert.ok(inside >= room && !inHouse(x, z, room * 0.8) && (station < from - 1 || station > until + 1), `${name} at ${station}`);
    for (const [other, at, off, wide] of spots.slice(i + 1)) {
      const [ox, oz] = spotAt(track, at, edgeAt(at) + off);
      assert.ok(Math.hypot(ox - x, oz - z) > (room + wide) * 0.85, `${name} at ${station} touches ${other} at ${at}`);
    }
  }
});

test('the doors of the boat stores sit on the wall at the height of the quay', () => {
  const stores = houses.filter(({ row, ground, y }) => row === 'front' && ground - y > 1.6);
  assert.ok(stores.length >= 5, String(stores.length));
  for (const { x, z, yaw, ground } of stores) {
    const middle = -2.5, out = 4 + WORKS.plinth.proud + PROPS.doors.proud, px = x + middle * Math.cos(yaw) + out * Math.sin(yaw), pz = z - middle * Math.sin(yaw) + out * Math.cos(yaw);
    let found = false;
    for (let i = 0; i < solid.count && !found; i++) found = Math.hypot((solid.positions[i * 3] ?? 0) - px, (solid.positions[i * 3 + 2] ?? 0) - pz) < 0.4 && Math.abs((solid.positions[i * 3 + 1] ?? 0) - ground) < 0.05;
    assert.ok(found, `no door at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
});

test('a store door stands in front of shutters and plinth, and never where a balcony or a half open shutter is', () => {
  const store = houses.find(({ row, ground, y }) => row === 'front' && ground - y > 1.6), { proud, most, step, wide, frame } = PROPS.doors, at = (middle: number): typeof bay => ({ ...bay, low: middle - 0.5, high: middle + 0.5 }) as typeof bay;
  assert.ok(store && proud > step * 2);
  assert.deepEqual(storeDoors(store, { ...fronts, foremost: () => 4.1 }), [{ middle: -2.5, wall: 4, front: 4.1 + proud }]);
  assert.deepEqual(storeDoors(store, { ...fronts, foremost: () => 4 + most }), []);
  assert.deepEqual(storeDoors(store, { ...fronts, wall: () => Number.NEGATIVE_INFINITY, foremost: () => Number.NEGATIVE_INFINITY }), []);
  assert.deepEqual(storeDoors(store, { ...fronts, bays: () => [at(2.6), at(0), at(-2.6)] }).map(({ middle }) => middle), [-2.6, 2.6]);
  assert.equal(storeDoors(store, { ...fronts, bays: () => [at(0), at(wide + frame)] }).length, 1);
});
