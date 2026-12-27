import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { ROAD } from '../road-material.ts';
import { lendPlateLight, PLATE_LIGHT, PLATE_LIGHT_PARS, plateLight, plateLit, type PlateGrid } from './plate-light.ts';

const LAP = 2595.6, LATERALS = [-12.5, -11, -7, -2.3, 0, 2.3, 7, 11, 12.5], STEP = 2, ROWS = 90, START = 1770;
const grid: PlateGrid = { from: [-12.5, START - LAP + 31.3], size: [2.5, 3.41], count: [10, 12] };
const dayAt = (lateral: number, station: number): number => 0.3 + lateral * 0.02 + (station - grid.from[1]) * 0.004, nightAt = (lateral: number, station: number): number => 0.6 - lateral * 0.03 - (station - grid.from[1]) * 0.002;

function laidRoad(): THREE.BufferGeometry {
  const surface = new THREE.BufferGeometry(), uv: number[] = [], day: number[] = [], night: number[] = [];
  for (let row = 0; row <= ROWS; row++) for (const lateral of LATERALS) {
    const station = START + row * STEP;
    uv.push(lateral / ROAD.tileMetres, station / ROAD.tileMetres);
    for (const [list, light] of [[day, dayAt], [night, nightAt]] as const) {
      const value = Math.round(Math.min(1, Math.max(0, light(lateral, station - LAP))) * PLATE_LIGHT.full);
      list.push(value, value >> 1, 7, 255 - value);
    }
  }
  surface.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  surface.setAttribute('aBakeDay', new THREE.BufferAttribute(Uint8Array.from(day), 4, true));
  surface.setAttribute('aBakeNight', new THREE.BufferAttribute(Uint8Array.from(night), 4, true));
  return surface;
}

test('every corner of a plate has the light of the tarmac below it, by day and at night', () => {
  const light = plateLight(grid), { data, width, height } = light.image;
  assert.ok(data instanceof Uint8Array && data.every((value) => value === PLATE_LIGHT.full), 'before the light is loaded a plate stands in the open');
  assert.deepEqual([width, height], [grid.count[0] + 1, (grid.count[1] + 1) * 2]);
  const version = light.version;
  lendPlateLight(light, { surface: laidRoad(), wide: LATERALS.length, lap: LAP }, grid);
  assert.ok(light.version > version);
  for (const [half, at] of [dayAt, nightAt].entries()) for (let j = 0; j <= grid.count[1]; j++) for (let i = 0; i <= grid.count[0]; i++) {
    const into = ((half * (grid.count[1] + 1) + j) * width + i) * PLATE_LIGHT.channels, meant = at(grid.from[0] + i * grid.size[0], grid.from[1] + j * grid.size[1]) * PLATE_LIGHT.full;
    assert.ok(Math.abs((data[into] ?? 0) - meant) <= 1.5, `${half} ${i} ${j}: ${data[into]} for ${meant}`);
    assert.ok(Math.abs((data[into + 1] ?? 0) - meant / 2) <= 1.5 && data[into + 2] === 7 && Math.abs((data[into + 3] ?? 0) - (PLATE_LIGHT.full - meant)) <= 1.5);
  }
});

test('two plates that touch share the light of their common edge', () => {
  const light = plateLight(grid);
  assert.equal(light.magFilter, THREE.LinearFilter);
  const text = plateLit(grid, 'held', 'vec3(1.0)');
  assert.match(text, /\+ 0\.5\) \/ vec2\(11\.0, 26\.0\);/);
  assert.ok(text.includes('plateSpot + vec2(0.0, 0.5)'), 'the night lies in the second half');
});

test('the shader text holds floats only, closes what it opens and lets a turning plate go', () => {
  const text = plateLit(grid, 'vRimHeld', 'vec3(1.4, 1.34, 1.32)');
  assert.deepEqual(text.match(/(?<![\w.])\d+(?![\w.\]])/g), null, text);
  assert.equal(text.split('(').length, text.split(')').length);
  assert.doesNotMatch(text, /undefined|NaN|\[object/);
  assert.ok(text.includes('float bakedShare = uBaked * vRimHeld;') && text.includes('bakedNight * vec3(1.4, 1.34, 1.32)'));
  for (const name of ['tPlateLight', 'uBaked', 'uDayTint']) assert.ok(PLATE_LIGHT_PARS.includes(` ${name};`), name);
});
