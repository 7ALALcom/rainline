import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { freshParts } from '../../../sim/mirage/craft.ts';
import { HORIZON, streamLift, streamWidth } from '../../../sim/mirage/horizon.ts';
import { freshKit, voyageParts, voyageRoom } from '../../../sim/mirage/voyage.ts';
import { buildTrack } from '../../../sim/track.ts';
import { basisAt, freshBasis, type Realm } from './realm.ts';
import { BURST } from './space-burst.ts';
import { CURRENT } from './space-currents.ts';
import { deckCover } from './space-decks.ts';
import { ROCKET } from './space-rocket.ts';
import { STATION_AT } from './space-station.ts';
import { buildSpace } from './space.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const BUDGET = { draws: 120, triangles: 500_000 } as const, CAMERA = { back: 7.2, high: 2.05, look: 1.1, fov: 68 } as const, TRIP = { from: 2560, to: 4440 } as const, CLEAR = 5.5;
const PASSES = ['Space station', 'Rocket from the coast'];

globalThis.fetch = async (path) => new Response(readFileSync(`public/${String(path)}`));
Object.assign(globalThis, { self: globalThis });
THREE.ImageLoader.prototype.loadAsync = () => Promise.resolve({ width: 1, height: 1 } as HTMLImageElement);

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const { path } = trip, basis = freshBasis();

const heroLights = createVoyageUniforms();

async function build(light: boolean): Promise<Realm> {
  const steps = buildSpace({ path, light, uniforms: light ? createVoyageUniforms() : heroLights, picture: async () => new THREE.Texture(), environment: () => new THREE.Texture() });
  for (;;) {
    const step = await steps.next();
    if (step.done) return step.value;
  }
}

const realm = await build(false), small = await build(true), camera = new THREE.PerspectiveCamera(CAMERA.fov, 16 / 9, 0.3, 1600), craft = new THREE.Matrix4(), ahead = new THREE.Vector3(), aim = new THREE.Vector3(), parts = freshParts(), kit = freshKit();

function look(at: Realm, v: number, yaw = 0): void {
  const { point, left, up, forward } = basisAt(path, v, 'home', basis);
  ahead.copy(forward).applyAxisAngle(up, yaw);
  camera.position.copy(point).addScaledVector(ahead, -CAMERA.back).addScaledVector(up, CAMERA.high);
  camera.up.copy(up);
  camera.lookAt(aim.copy(point).addScaledVector(up, CAMERA.look));
  camera.updateMatrixWorld();
  camera.getWorldDirection(ahead);
  voyageParts(v, parts, kit);
  at.update({ v, half: 'home', dt: 1 / 60, seconds: v / 120, speed: 120, eye: camera.position, ahead, craft: craft.makeBasis(left, up, forward).setPosition(point), parts, kit });
  at.group.updateMatrixWorld(true);
}

const drawn = (root: THREE.Object3D): THREE.Object3D[] => {
  const frustum = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)), found: THREE.Object3D[] = [];
  root.traverseVisible((child) => { if ((child instanceof THREE.Mesh || child instanceof THREE.Points) && (!child.frustumCulled || frustum.intersectsObject(child))) found.push(child); });
  return found;
};
const trianglesOf = (part: THREE.Object3D): number => {
  if (!(part instanceof THREE.Mesh)) return 0;
  const geometry: THREE.BufferGeometry = part.geometry, copies = part instanceof THREE.InstancedMesh ? part.count : geometry instanceof THREE.InstancedBufferGeometry ? geometry.instanceCount : 1;
  return (geometry.index?.count ?? geometry.getAttribute('position').count) / 3 * copies;
};

test('space keeps to its budget of draws and triangles, whichever way the camera looks', () => {
  for (const [at, share] of [[realm, 1], [small, 0.5]] as const) for (let v: number = TRIP.from; v <= TRIP.to; v += 13) for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
    look(at, v, yaw);
    const seen = drawn(at.group), triangles = seen.reduce((sum, part) => sum + trianglesOf(part), 0);
    assert.ok(seen.length <= BUDGET.draws, `${seen.length} draws at ${v}, turned by ${yaw.toFixed(1)}`);
    assert.ok(triangles <= BUDGET.triangles * share, `${Math.round(triangles / 1000)}k triangles at ${v}, turned by ${yaw.toFixed(1)}`);
  }
});

test('the station and the rocket pass close to the craft and never touch it', () => {
  const corner = new THREE.Vector3(), whole = new THREE.Matrix4(), closest = new Map(PASSES.map((name) => [name, Infinity]));
  for (let v = ROCKET.shows[0] + 5; v < STATION_AT.shows[1]; v += 9) {
    look(realm, v);
    const { point, left, up, forward } = basisAt(path, v, 'home', basis), room = voyageRoom(v);
    for (const name of PASSES) realm.group.getObjectByName(name)?.traverseVisible((part) => {
      if (!(part instanceof THREE.Mesh) || !part.frustumCulled || !part.parent?.visible) return;
      const geometry: THREE.BufferGeometry = part.geometry, places = geometry.getAttribute('position'), copies = part instanceof THREE.InstancedMesh ? part.count : 1;
      for (let copy = 0; copy < copies; copy++) {
        whole.copy(part.matrixWorld);
        if (part instanceof THREE.InstancedMesh) {
          part.getMatrixAt(copy, whole);
          whole.premultiply(part.matrixWorld);
        }
        for (let i = copy % 11; i < places.count; i += 11) {
          corner.fromBufferAttribute(places, i).applyMatrix4(whole).sub(point);
          closest.set(name, Math.min(closest.get(name) ?? Infinity, Math.hypot(Math.max(0, Math.abs(corner.dot(left)) - room), corner.dot(up), corner.dot(forward))));
        }
      }
    });
  }
  for (const [name, apart] of closest) assert.ok(apart > CLEAR && apart < 40, `the ${name.toLowerCase()} comes ${apart.toFixed(1)} m near the craft`);
});

test('the light never jumps and never goes out', () => {
  const { light } = realm, sun = new THREE.Vector3();
  look(realm, TRIP.from);
  let { sunIntensity, environment, exposure } = light;
  sun.copy(light.sun);
  for (let v: number = TRIP.from + 1; v <= TRIP.to; v++) {
    look(realm, v);
    assert.ok(Math.abs(light.sunIntensity - sunIntensity) < 0.16 && Math.abs(light.environment - environment) < 0.05 && Math.abs(light.exposure - exposure) < 0.01, `the light jumps at ${v}`);
    if (light.sunIntensity > 0.4 && sunIntensity > 0.4) assert.ok(light.sun.angleTo(sun) < 0.05, `the light turns by ${light.sun.angleTo(sun).toFixed(3)} at ${v}`);
    assert.ok(light.from && light.to && light.share >= 0 && light.share <= 1 && light.environment >= 1);
    ({ sunIntensity, environment, exposure } = light);
    sun.copy(light.sun);
  }
});

test('the craft is lit from above and behind while the bright side of the earth goes by', () => {
  for (let v = 3580; v <= 3980; v += 10) {
    look(realm, v);
    const { up, forward } = basisAt(path, v, 'home', basis), { sun, sunIntensity } = realm.light;
    assert.ok(sun.dot(up) > 0.45 && sun.dot(forward) < -0.5 && sunIntensity > 4, `the sun stands ${sun.dot(up).toFixed(2)} above and ${(-sun.dot(forward)).toFixed(2)} behind at ${v}`);
  }
});

test('the ash goes while a cloud hides all of it', () => {
  assert.equal(deckCover(BURST.shows[1]), 1);
  assert.equal(deckCover(BURST.shows[1] + 3), 1);
});

test('the shake comes with the heat and stays small', () => {
  look(realm, 3900);
  assert.equal(realm.shake, 0);
  let most = 0;
  for (let v = 4000; v < 4440; v += 3) {
    look(realm, v);
    most = Math.max(most, realm.shake ?? 0);
  }
  assert.ok(most > 0.3 && most <= 0.4001, `it shakes by ${most.toFixed(2)}`);
});

test('the luminous paths follow both branches below the ship and their light clears on exit or reset', () => {
  const v = HORIZON.wide;
  look(realm, v);
  const trails = realm.group.getObjectByName('Tidal currents');
  assert.ok(trails instanceof THREE.Mesh && trails.visible);
  const verts: THREE.BufferAttribute = trails.geometry.getAttribute('position');
  const { point, up, left } = basisAt(path, v, 'home', basis);
  for (const side of [-1, 1]) {
    const base = (side < 0 ? 0 : verts.count / 2) + 2 * (v - CURRENT.from);
    const middle = new THREE.Vector3().fromBufferAttribute(verts, base).lerp(new THREE.Vector3().fromBufferAttribute(verts, base + 1), 0.5).sub(point);
    const x = side * streamWidth(v);
    assert.ok(Math.abs(middle.dot(left) - x) < 0.01);
    assert.ok(Math.abs(middle.dot(up) + CURRENT.under - streamLift(v, x)) < 0.01);
  }
  for (const station of [HORIZON.clears, HORIZON.arrives]) {
    look(realm, v);
    assert.ok(heroLights.uGlowColour.value.some(c => c.lengthSq() > 0));
    look(realm, station);
    assert.ok(heroLights.uGlowColour.value.every(c => c.lengthSq() === 0));
    assert.equal(trails.visible, false);
  }
});
