import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GridPrograms, linkGrid } from './grid-programs.ts';

test('the grid can start linking when the car finishes loading after the road', async () => {
  const car = Promise.resolve().then(() => ({ root: new THREE.Group() })), light = { sun: new THREE.DirectionalLight(), environment: new THREE.CubeTexture(), fog: new THREE.FogExp2(0xffffff) };
  const linked: THREE.Scene[] = [], start = (grid: THREE.Scene): void => { linked.push(grid); };
  const ready = linkGrid(car, light, new THREE.Group(), new THREE.Group(), start);
  assert.equal(linked.length, 0);
  await ready;
  assert.equal(linked.length, 1);
  await linkGrid(Promise.reject(new Error('model unavailable')), light, new THREE.Group(), new THREE.Group(), start);
  assert.equal(linked.length, 1);
});

test('opening links the mounted lighting and visible materials without moving or showing the car', () => {
  const live = new THREE.Scene(), car = new THREE.Group(), lamps = new THREE.Group(), ground = new THREE.Group();
  const sun = new THREE.DirectionalLight(), environment = new THREE.CubeTexture(), fog = new THREE.FogExp2(0xffffff);
  const paint = new THREE.Mesh(), glass = new THREE.Mesh(), road = new THREE.Mesh(), beam = new THREE.SpotLight(), lamp = new THREE.PointLight();
  sun.visible = car.visible = glass.visible = false;
  car.add(paint, glass, beam);
  ground.add(road);
  lamps.add(lamp);
  live.add(sun, car);
  const grid = new GridPrograms({ sun, environment, fog }, lamps, ground, car);
  const lights: THREE.Light[] = [], materials: THREE.Mesh[] = [];
  grid.traverseVisible((part) => { if (part instanceof THREE.Light) lights.push(part); });
  grid.traverse((part) => { if (part instanceof THREE.Mesh) materials.push(part); });
  assert.equal(grid.environment, environment);
  assert.equal(grid.fog, fog);
  assert.deepEqual(lights, [sun, beam, lamp]);
  assert.deepEqual(materials, [paint, road]);
  assert.deepEqual([sun.visible, car.visible, glass.visible], [false, false, false]);
  assert.equal(car.parent, live);
  assert.equal(sun.parent, live);
  assert.equal(paint.parent, car);
  assert.equal(ground.parent, null);
  assert.equal(lamps.parent, null);
});
