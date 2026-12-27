import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { createCourseDrive } from '../../../sim/mirage/course-drive.ts';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import type { CraftParts } from '../../../sim/mirage/craft.ts';
import { halfOf } from '../../../sim/mirage/voyage-path.ts';
import { freshKit } from '../../../sim/mirage/voyage.ts';
import { buildTrack } from '../../../sim/track.ts';
import { buildEarth } from './earth.ts';
import { basisAt, freshBasis, type Realm, type RealmTools } from './realm.ts';
import { createVoyageUniforms } from './voyage-light.ts';

const trip = (await createCourseDrive(buildTrack(MIRAGE_COAST), true)).prime();
if (!trip) throw new Error('the course has no voyage');
const { path } = trip, WAYS = 64 * 32, way = new THREE.Vector3(0, 1, 0), colour = new THREE.Color();

async function build(light: boolean): Promise<{ readonly realm: Realm; readonly steps: number[] }> {
  const tools: RealmTools = {
    path, light, uniforms: createVoyageUniforms(),
    picture: () => Promise.resolve(new THREE.Texture()),
    environment(paint) {
      for (let i = 0; i < WAYS; i++) paint(way, colour);
      return new THREE.Texture();
    },
  };
  const steps: number[] = [], maker = buildEarth(tools);
  for (;;) {
    const from = performance.now(), step = await maker.next();
    steps.push(performance.now() - from);
    if (step.done) return { realm: step.value, steps };
  }
}

const PARTS: CraftParts = { wheels: 0, tail: 0, wings: 0, jet: 0, hull: 0, deck: 0 };
const camera = new THREE.PerspectiveCamera(80, 16 / 9, 0.2, 4000), sight = new THREE.Frustum(), craft = new THREE.Matrix4(), here = freshBasis(), ball = new THREE.Sphere();

function seen({ group, update }: Realm, v: number): { draws: number; triangles: number } {
  const half = halfOf(v), { point, left, up, forward } = basisAt(path, v, half, here), all = { draws: 0, triangles: 0 };
  craft.makeBasis(left, up, forward).setPosition(point);
  camera.position.copy(point).addScaledVector(forward, -9).addScaledVector(up, 2.6);
  camera.up.copy(up);
  camera.lookAt(camera.position.clone().add(forward));
  camera.updateMatrixWorld();
  sight.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  update({ v, half, dt: 1 / 60, seconds: v / 80, speed: 80, eye: camera.position, ahead: forward, craft, parts: PARTS, kit: freshKit() });
  group.updateMatrixWorld();
  group.traverseVisible((object) => {
    if (!(object instanceof THREE.Mesh) || !object.layers.test(camera.layers)) return;
    const shape: THREE.BufferGeometry = object.geometry, copies = object instanceof THREE.InstancedMesh ? object.count : shape instanceof THREE.InstancedBufferGeometry ? shape.instanceCount : 1;
    if (object.frustumCulled) {
      const bound = object instanceof THREE.InstancedMesh ? object.boundingSphere : shape.boundingSphere;
      if (bound && !sight.intersectsSphere(ball.copy(bound).applyMatrix4(object.matrixWorld))) return;
    }
    all.draws++;
    all.triangles += (shape.index ? shape.index.count : shape.getAttribute('position').count) / 3 * copies;
  });
  return all;
}

const STEP = /smoothstep\(\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s*,/g;

function shadersOf({ group }: Realm): string[] {
  const texts = new Set<string>();
  group.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    const materials: THREE.Material[] = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      const own = material instanceof THREE.ShaderMaterial, { vertexShader, fragmentShader } = own ? material : THREE.ShaderLib.standard, shader = { uniforms: {}, vertexShader, fragmentShader };
      if (!own) Reflect.apply(material.onBeforeCompile, material, [shader, null]);
      texts.add(shader.vertexShader).add(shader.fragmentShader);
    }
  });
  return [...texts];
}

test('no finished shader steps from a higher edge to a lower one', async (told) => {
  const { realm } = await build(false), shaders = shadersOf(realm), steps = shaders.flatMap((text) => [...text.matchAll(STEP)]);
  told.diagnostic(`${shaders.length} shaders with ${steps.length} steps`);
  assert.ok(shaders.length > 20 && steps.length > 60);
  assert.deepEqual(steps.filter(([, from, to]) => Number(from) >= Number(to)).map(([step]) => step), []);
  realm.dispose();
});

test('the earth stays inside its budget all the way and has fewer pieces on small devices', async (told) => {
  const full = await build(false), small = await build(true), most = { draws: 0, triangles: 0, drawsAt: 0, trianglesAt: 0 };
  let less = 0;
  for (let v = 664; v < 2566; v += 6) {
    const { draws, triangles } = seen(full.realm, v);
    assert.ok(draws > 0, `something shows at ${v}`);
    if (draws > most.draws) Object.assign(most, { draws, drawsAt: v });
    if (triangles > most.triangles) Object.assign(most, { triangles, trianglesAt: v });
    less = Math.max(less, seen(small.realm, v).triangles);
  }
  const slow = full.steps.map((step, i) => ({ step, i })).sort((a, b) => b.step - a.step).slice(0, 6).map(({ step, i }) => `${step.toFixed(1)} ms at ${i}`);
  told.diagnostic(`most ${most.draws} draws at ${most.drawsAt}, ${Math.round(most.triangles)} triangles at ${most.trianglesAt}, small ${Math.round(less)}; ${full.steps.length} steps, longest ${slow.join(', ')}`);
  assert.ok(most.draws <= 120 && most.triangles <= 500_000);
  assert.ok(less < most.triangles * 0.8);
  full.realm.dispose();
  small.realm.dispose();
});
