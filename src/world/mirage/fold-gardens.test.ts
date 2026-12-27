import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mock, test } from 'node:test';
import * as THREE from 'three';
import { MIRAGE_COAST } from '../../../sim/mirage/course.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { foldLots } from '../../../sim/mirage/fold-blocks.ts';
import { buildTrack } from '../../../sim/track.ts';
import { createMirageUniforms } from './finish.ts';
import { loadFlora } from './flora.ts';
import { planGardens } from './fold-garden-plan.ts';
import { buildFoldGardens, FOLD_GARDEN, hedgeShape } from './fold-gardens.ts';
import { foldMatrix } from './fold-layout.ts';
import { loadTown } from './town.ts';

const BUDGET = { draws: 16, triangles: 240000 } as const;

async function readAssets() {
  mock.method(globalThis, 'fetch', async (file: string) => new Response(new Uint8Array(readFileSync(`public/${file}`))));
  mock.method(THREE.ImageLoader.prototype, 'loadAsync', async (file: string) => ({ src: file }));
  try { return { town: await loadTown(), flora: await loadFlora() }; } finally { mock.restoreAll(); }
}

const assets = await readAssets(), track = buildTrack(MIRAGE_COAST), shared = createMirageUniforms(), plan = planGardens();
const homes = foldLots().map((site) => foldMatrix(track, site)), gardens = buildFoldGardens(track, assets, shared, homes);
const meshes = (): THREE.InstancedMesh[] => gardens.group.children.filter((child): child is THREE.InstancedMesh => child instanceof THREE.InstancedMesh);

function look(station: number): THREE.Vector3 {
  gardens.place(station);
  gardens.update(station);
  return new THREE.Vector3().setFromMatrixPosition(foldMatrix(track, { station, across: 0, facing: 1 }, station));
}

test('all gardens and roofs together stay within their share of the frame', () => {
  for (const station of [700, 800, FOLD.closed, 1000]) {
    look(station);
    const drawn = meshes().filter((mesh) => mesh.visible && mesh.count > 0);
    const triangles = drawn.reduce((sum, { geometry, count }) => sum + count * (geometry.getIndex()?.count ?? geometry.getAttribute('position').count) / 3, 0);
    assert.ok(drawn.length <= BUDGET.draws, `${drawn.length} draws`);
    assert.ok(triangles <= BUDGET.triangles, `${Math.round(triangles)} triangles at ${station}`);
    assert.ok(drawn.every((mesh) => !mesh.castShadow));
  }
});

test('each tree is drawn once, near ones finer than those across the sky, and it stands upright on its plot', () => {
  const car = look(FOLD.closed), matrix = new THREE.Matrix4(), up = new THREE.Vector3(), ground = new THREE.Vector3(), stand = new THREE.Vector3();
  const leaves = meshes().filter(({ name }) => name.endsWith('-leaf')), seen = leaves.reduce((sum, { count }) => sum + count, 0);
  assert.ok(seen >= plan.trees.length && seen <= plan.trees.length * 1.2, `${seen} of ${plan.trees.length}`);
  const sites = plan.anchors.map((site) => foldMatrix(track, site));
  for (const mesh of leaves) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix);
    up.setFromMatrixColumn(matrix, 1).normalize();
    stand.setFromMatrixPosition(matrix);
    const nearest = sites.reduce((best, site) => (ground.setFromMatrixPosition(site).distanceToSquared(stand) < best.away ? { site, away: ground.distanceToSquared(stand) } : best), { site: sites[0] ?? matrix, away: Infinity });
    assert.ok(up.dot(ground.setFromMatrixColumn(nearest.site, 1).normalize()) > 0.95);
    const away = stand.distanceTo(car), [mid, far] = FOLD_GARDEN.levels;
    assert.ok(mesh.name.includes(`-${mid.name}-`) ? away < mid.until * 1.3 : away > far.from);
  }
});

test('hedges are closed, rounded and narrower at the top', () => {
  const shape = hedgeShape(), position = shape.getAttribute('position'), normal = shape.getAttribute('normal');
  shape.computeBoundingBox();
  assert.deepEqual(shape.boundingBox?.min.toArray(), [-0.5, -0.5, -0.5]);
  let top = 0;
  for (let i = 0; i < position.count; i++) {
    assert.ok(Math.abs(Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) - 1) < 1e-4);
    if (position.getY(i) > 0.49) top = Math.max(top, Math.abs(position.getX(i)));
  }
  assert.ok(top < 0.45 && top > 0.35);
});

test('the skins read the town light of the curl and fade in with it', () => {
  for (const { material } of meshes()) {
    assert.ok(material instanceof THREE.MeshStandardMaterial);
    const shader = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader } as unknown as THREE.WebGLProgramParametersWithUniforms;
    material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
    assert.ok(shader.fragmentShader.includes('foldBounce(') && shader.fragmentShader.includes('uFoldPresence < 1.0'));
    assert.ok('uFoldPresence' in shader.uniforms);
  }
});
