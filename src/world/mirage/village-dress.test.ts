import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { buildTrack, locate } from '../../../sim/track.ts';
import { HOUSE_ROW, loadDress, PLANT_ROW } from './dress.ts';
import type { LandNote } from './land.ts';
import { openPack } from './pack.ts';
import { TOWN_PAINT } from './town-paint.ts';
import { TOWN_SKIN } from './town-skin.ts';
import { loneHouses } from './town.ts';
import { inBuilt, underHouse, VILLAGE_DRESS, villageDress, villageGreen, villagePaint } from './village-dress.ts';
import { quayAt, spotAt, terraceAt, VILLAGE, villageHouses } from './village-plan.ts';

const original = globalThis.fetch;
globalThis.fetch = async (url) => new Response(readFileSync(`public/${String(url)}`));
const dress = await loadDress();
globalThis.fetch = original;

const track = buildTrack(MIRAGE_COAST), made = villageDress(track, dress), houses = villageHouses(track), houseWide = Object.keys(HOUSE_ROW).length, plantWide = Object.keys(PLANT_ROW).length;

test('the houses of the town keep their rows, and the village follows behind them', () => {
  assert.deepEqual(made.houses.subarray(0, dress.houses.length), dress.houses);
  assert.equal(made.houses.length, dress.houses.length + houses.length * houseWide);
  assert.equal(made.own?.length, houses.length);
  houses.forEach(({ kind, x, y, z }, i) => {
    const at = dress.houses.length + i * houseWide, read = (field: keyof typeof HOUSE_ROW): number => made.houses[at + HOUSE_ROW[field]] ?? Number.NaN;
    assert.ok(read('piece') === kind && Math.abs(read('x') - x) < 1e-4 && Math.abs(read('y') - y) < 1e-4 && Math.abs(read('z') - z) < 1e-4);
    assert.ok(read('seed') >= 0 && read('seed') < 1 && dress.note.paints[read('paint')]);
  });
});

test('no house of the town loses its neighbours or gains any, and no house of the village stands alone', () => {
  const before = loneHouses(dress.houses), after = loneHouses(made.houses);
  assert.deepEqual(after.slice(0, before.length), before);
  assert.ok(after.slice(before.length).every((lone) => !lone));
});

test('every house of the village has a paint of the town and shutters of its own', () => {
  const paints = villagePaint(track);
  for (const { wash, hue, sunk } of paints) assert.ok(TOWN_PAINT.washes[wash] && hue >= 0 && hue < TOWN_SKIN.shutters.colours.length && sunk > -0.06);
  houses.forEach(({ wash }, i) => assert.equal(TOWN_PAINT.washes[paints[i]?.wash ?? -1]?.name, wash));
  assert.ok(new Set(paints.map(({ hue }) => hue)).size >= 6);
});

test('only the plants under the quay, the terrace and the houses give way', () => {
  const covered = underHouse(houses), green = villageGreen(track, dress.note.plants), kept = made.plants.length - green.length, gone = (dress.plants.length - kept) / plantWide;
  assert.ok(gone > 40 && gone < 160, String(gone));
  assert.equal(kept % plantWide, 0);
  for (let row = 0; row < kept; row += plantWide) {
    const x = made.plants[row + PLANT_ROW.x] ?? 0, z = made.plants[row + PLANT_ROW.z] ?? 0;
    if (Math.hypot(x + 330, z - 190) > 160) continue;
    const { progress, lateral } = locate(track, x, z, null);
    assert.ok(!inBuilt(progress, lateral) && !covered(x, z), `a plant at ${progress.toFixed(0)}, ${lateral.toFixed(1)}`);
  }
});

test('the new trees and climbers root in the ground of the village', () => {
  const green = villageGreen(track, dress.note.plants);
  const built = VILLAGE.trees.length + VILLAGE.climbers.length;
  assert.equal(green.length, (built + VILLAGE.slope.length) * plantWide);
  for (let row = 0; row < built * plantWide; row += plantWide) {
    const station = green[row + PLANT_ROW.station] ?? 0, y = green[row + PLANT_ROW.y] ?? 0, name = dress.note.plants[green[row + PLANT_ROW.piece] ?? -1] ?? '';
    assert.ok(/^(umbrella|cypress|olive|agave|lucida|bougain)-/.test(name), name);
    assert.ok([quayAt(station), terraceAt(station)].some((ground) => ground - y > 0.02 && ground - y < 0.3), `${name} at ${station}`);
  }
});

test('the plants on the slope root in the hill', async () => {
  await MeshoptDecoder.ready;
  const land = openPack<LandNote>(new Uint8Array(readFileSync('public/mirage/coast/land.bin')).buffer, MeshoptDecoder), { half, cells, low, high } = land.note, packed = land.part('vertices'), green = villageGreen(track, dress.note.plants), built = VILLAGE.trees.length + VILLAGE.climbers.length;
  VILLAGE.slope.forEach(([kind, station, lateral, , y], i) => {
    const [px, pz] = spotAt(track, station, lateral), near: number[] = [];
    for (let at = 0; at < packed.length; at += 4) {
      const x = (packed[at] ?? 0) * half * 2 / cells - half, z = (packed[at + 2] ?? 0) * half * 2 / cells - half;
      if (Math.hypot(x - px, z - pz) < 4.5) near.push(low + (packed[at + 1] ?? 0) / 65535 * (high - low));
    }
    assert.ok(near.length > 1 && y > Math.min(...near) - 0.4 && y < Math.max(...near) + 0.4, `${kind} at ${station}: ${y} in ${Math.min(...near).toFixed(2)} to ${Math.max(...near).toFixed(2)}`);
    assert.ok(Math.abs((green[(built + i) * plantWide + PLANT_ROW.y] ?? 0) + VILLAGE_DRESS.green.sunk - y) < 1e-4);
  });
});
