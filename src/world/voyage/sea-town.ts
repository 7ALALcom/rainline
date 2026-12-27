import * as THREE from 'three';
import { glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { freshSpot, type SeaBed } from './sea-bed.ts';
import { paced, type Pacer } from './sea-grid.ts';
import { freshHeap, heapGeometry, layHouse, layNave, layTower, TOWER, type Anchor, type Ground, type Heap, type HousePlan } from './sea-masonry.ts';
import { drawTube, freshPen, penGeometry } from './sea-pen.ts';
import { grownFinish, type SkinPictures } from './sea-skin.ts';
import type { Sea } from './sea-water.ts';

export const TOWN = {
  seed: 8861,
  runs: [136, 432],
  rows: [{ aside: [15.4, 20], every: [12.5, 19], skips: 0.12 }, { aside: [31, 41], every: [14, 25], skips: 0.24 }, { aside: [50, 66], every: [17, 32], skips: 0.34 }],
  thins: [285, 0.5],
  open: [{ v: [184, 232], across: [-60, -8] }, { v: [250, 276], across: [-70, 70] }, { v: [334, 372], across: [-44, -8] }, { v: [292, 436], across: [19, 80] }],
  tower: { v: 209, across: -19.4, turn: 0.16, lean: 0.03 },
  nave: { back: 14.4, aside: 0 },
  bell: { high: 20.4, size: 0.92, colour: [0.1, 0.135, 0.1], tilt: 0.32 },
  boat: { v: 352, across: -18, bow: 1.12, heel: 0.86, pitch: 0.07, size: 1.72, high: 1.3 },
  chunk: 48,
  grains: [1.12, 1.9, 2.2],
} as const;

export interface Placed {
  readonly v: number;
  readonly across: number;
  readonly turn: number;
  readonly plan: HousePlan;
}

const free = (v: number, across: number, reach: number): boolean => !TOWN.open.some(({ v: [from, to], across: [low, high] }) => v > from - reach && v < to + reach && across > low - reach * 0.6 && across < high + reach * 0.6);

export function planHouses(light = false): Placed[] {
  const random = seededRandom(TOWN.seed), placed: Placed[] = [];
  for (const side of [1, -1]) TOWN.rows.forEach(({ aside, every, skips }, row) => {
    let v: number = TOWN.runs[0] + random() * 9;
    while (v < TOWN.runs[1]) {
      const wide = between(random, 6.4, 11.5), deep = between(random, 5.4, 8.2), high = random() < 0.4 ? between(random, 5.6, 7.4) : between(random, 3.1, 4.7), across = side * (between(random, aside[0], aside[1]) + (row === 0 ? 0 : deep / 2)), drop = random(), turn = (random() - 0.5) * 0.5, gable = random() < 0.55 ? between(random, 1.6, 2.8) : 0, damage = between(random, 0.22, 0.86), seed = Math.floor(random() * 9000) + 11, grain = TOWN.grains[row] ?? 1;
      const away = v < TOWN.thins[0] ? skips : TOWN.thins[1];
      if (drop > away + (light ? 0.25 : 0) && free(v, across, wide / 2)) placed.push({ v, across, turn, plan: { wide, deep, high, gable, damage, seed, grain } });
      v += wide / 2 + between(random, every[0], every[1]) * 0.62;
    }
  });
  return placed;
}

const AXES = { x: new THREE.Vector3(), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3() } as const, lean = new THREE.Matrix4(), at = freshSpot(), ahead = freshSpot();

export function standOn(bed: SeaBed, v: number, across: number, turn: number, into: THREE.Matrix4, reach = 0): THREE.Matrix4 {
  bed.flat(v + 1, across, ahead);
  bed.flat(v, across, at);
  AXES.x.set(ahead.x - at.x, 0, ahead.z - at.z).normalize().applyAxisAngle(AXES.y, turn);
  AXES.z.crossVectors(AXES.x, AXES.y);
  let floor = bed.under(at.x, at.z, v);
  for (const [dx, dz] of [[-reach, -reach], [reach, -reach], [reach, reach], [-reach, reach]] as const) floor = Math.min(floor, bed.under(at.x + dx, at.z + dz, v));
  return into.makeBasis(AXES.x, AXES.y, AXES.z).setPosition(at.x, floor, at.z);
}

const STONE = `varying float vAbove;`;
export const RUIN_COLOUR = (much: string): string => `
  vec3 share = threeShares(skinFacing, 5.0);
  vec3 stone = rubbleWall(vVoyage, share);
  stone = overgrown(stone, vVoyage, share, ${much});
  diffuseColor.rgb = sandedFoot(stone, vVoyage, vAbove);`;

export const ruinFinish = (sea: Sea, pictures: SkinPictures): THREE.MeshStandardMaterial => grownFinish(sea, pictures, {
  key: 'ruin', vertexPars: 'attribute float aAbove; varying float vAbove;', vertex: 'vAbove = aAbove;', pars: STONE, colour: RUIN_COLOUR('0.52'),
});

export interface Town {
  readonly group: THREE.Group;
  readonly anchors: readonly Anchor[];
}

export function* buildHouses(sea: Sea, bed: SeaBed, pictures: SkinPictures, pacer: Pacer): Generator<void, Town> {
  const group = new THREE.Group(), anchors: Anchor[] = [], stone = ruinFinish(sea, pictures), heaps = new Map<number, Heap>(), place = new THREE.Matrix4();
  group.name = 'Drowned town';
  const groundNear = (v: number): Ground => (x, z) => bed.under(x, z, v), heapFor = (v: number): Heap => {
    const key = Math.floor((v - TOWN.runs[0]) / TOWN.chunk), held = heaps.get(key) ?? freshHeap();
    heaps.set(key, held);
    return held;
  };
  for (const { v, across, turn, plan } of planHouses(sea.light)) {
    yield* paced(layHouse(heapFor(v), plan, standOn(bed, v, across, turn, place, plan.deep / 2), groundNear(v)), pacer);
  }
  const { tower, nave } = TOWN, church = freshHeap();
  standOn(bed, tower.v, tower.across, tower.turn, place, 2).multiply(lean.makeRotationZ(tower.lean));
  yield* paced(layTower(church, place, 421, groundNear(tower.v)), pacer);
  yield* paced(layNave(church, place.clone().multiply(lean.makeTranslation(-nave.back, 0, nave.aside)), 433, groundNear(tower.v - nave.back)), pacer);
  heaps.set(-1, church);
  for (const heap of heaps.values()) {
    const mesh = new THREE.Mesh(yield* paced(heapGeometry(heap), pacer), stone);
    mesh.name = 'Drowned houses';
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    anchors.push(...heap.anchors);
    yield;
    pacer.rest();
  }
  group.add(buildBell(sea, pictures, place));
  return { group, anchors };
}

function buildBell(sea: Sea, pictures: SkinPictures, tower: THREE.Matrix4): THREE.Mesh {
  const { high, size, colour, tilt } = TOWN.bell, outline: readonly (readonly [number, number])[] = [[0.02, 0.98], [0.2, 0.97], [0.34, 0.9], [0.4, 0.76], [0.43, 0.5], [0.5, 0.26], [0.63, 0.08], [0.72, 0], [0.66, 0.02], [0.5, 0.2], [0.36, 0.5], [0.3, 0.8], [0.02, 0.86]];
  const pen = freshPen(), shape = new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x * size * 1.25, (y - 1) * size * 1.7)), 22), beam = TOWER.wide / 2;
  drawTube(pen, { points: [new THREE.Vector3(-beam, 0.16, 0), new THREE.Vector3(0, 0.2, 0.02), new THREE.Vector3(beam, 0.13, 0)], radii: [0.14, 0.15, 0.13], sides: 6 });
  const wood = penGeometry(pen), bell = new THREE.Mesh(shape, grownFinish(sea, pictures, { key: 'bell', colour: `vec3 share = threeShares(skinFacing, 5.0); diffuseColor.rgb = overgrown(${vector(colour)} * mix(0.6, 1.5, mottled(vVoyage / 1.1).b), vVoyage, share, 0.2); skinRough = 0.55;` }, { side: THREE.DoubleSide }));
  bell.applyMatrix4(tower.clone().multiply(lean.makeTranslation(0, high, 0)).multiply(new THREE.Matrix4().makeRotationX(tilt)));
  bell.castShadow = true;
  const holder = new THREE.Mesh(wood, bell.material);
  bell.add(holder);
  return bell;
}

export function* buildWreck(sea: Sea, bed: SeaBed, pictures: SkinPictures, shape: THREE.BufferGeometry, pacer: Pacer): Generator<void, THREE.Mesh> {
  const { v, across, bow, heel, pitch, size, high } = TOWN.boat, keel = new THREE.Vector3(Math.cos(bow) * Math.cos(pitch), Math.sin(pitch), -Math.sin(bow) * Math.cos(pitch)), mast = new THREE.Vector3(0, 1, 0).addScaledVector(keel, -keel.y).normalize().applyAxisAngle(keel, -heel), beam = new THREE.Vector3().crossVectors(mast, keel);
  const place = standOn(bed, v, across, 0, new THREE.Matrix4(), 2).multiply(lean.makeTranslation(0, high, 0)).multiply(new THREE.Matrix4().makeBasis(beam, mast, keel)).scale(new THREE.Vector3(size, size, size));
  const geometry = shape.clone(), points = geometry.getAttribute('position'), above = new Float32Array(points.count), corner = new THREE.Vector3();
  for (let i = 0; i < points.count; i++) {
    corner.fromBufferAttribute(points, i).applyMatrix4(place);
    above[i] = corner.y - bed.under(corner.x, corner.z, v);
    if (i % 24 !== 0 || !pacer.due()) continue;
    yield;
    pacer.rest();
  }
  geometry.setAttribute('aAbove', new THREE.BufferAttribute(above, 1));
  const mesh = new THREE.Mesh(geometry, grownFinish(sea, pictures, {
    key: 'wreck', vertexPars: 'attribute float aAbove; attribute vec4 _shade; varying float vAbove; varying vec4 vPaint;', vertex: 'vAbove = aAbove; vPaint = vec4(_shade.rgb * _shade.rgb, _shade.a);', pars: 'varying float vAbove; varying vec4 vPaint;',
    colour: `
  vec3 share = threeShares(skinFacing, 5.0), worn = mottled(vVoyage / 2.9), fine = mottled(vVoyage.yzx / 0.9);
  vec3 paint = mix(vPaint.rgb * vec3(0.36, 0.46, 0.5), vec3(0.17, 0.085, 0.04), smoothstep(0.36, 0.64, worn.g * 0.6 + fine.b * 0.4));
  diffuseColor.rgb = sandedFoot(overgrown(paint, vVoyage, share, 0.44), vVoyage, vAbove);`,
  }, { side: THREE.DoubleSide }));
  mesh.name = 'Sunken fishing boat';
  mesh.applyMatrix4(place);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}
