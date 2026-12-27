import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { ARCH } from './sea-arch.ts';
import { BED, freshSpot, roomAt, type SeaBed } from './sea-bed.ts';
import type { Pacer } from './sea-grid.ts';
import { cellOf, growthFinish, isCard, shapeFor, SPECIES, tintOf, type GrowthPictures, type Species } from './sea-growth.ts';
import type { Anchor } from './sea-masonry.ts';
import { drawBall, freshPen, penGeometry } from './sea-pen.ts';
import { grownFinish, type SkinPictures } from './sea-skin.ts';
import { planHouses, TOWN } from './sea-town.ts';
import type { Sea } from './sea-water.ts';

export const GARDENS = {
  seed: 7717,
  chunk: 52,
  heads: { from: 118, to: 446, every: 5.4, kinds: 3, detail: { full: [5, 3], light: [3, 2] }, wide: [1.1, 2.6], tall: [0.62, 1.15], great: { share: 0.2, wide: [2.8, 5.2], tall: [1, 1.7] }, aside: [8.4, 40], bend: 1.7, clear: 3.2, top: 11.5 },
  perHead: 34, perTown: 620,
  meadow: { tries: 7000, light: 2000, reach: 34 },
  loose: { tries: 520, reach: 26, gather: 8 },
  size: { brain: [0.7, 2], branch: [0.8, 1.7], plate: [0.6, 1.5], tubes: [0.6, 1.25], barrel: [0.7, 1.7], fan: [1.1, 3], feather: [0.7, 1.5], grass: [0.75, 1.5] } satisfies Record<Species, readonly [number, number]>,
  current: 0.9, sod: 1.75,
} as const;

export interface Head {
  readonly v: number;
  readonly across: number;
  readonly wide: number;
  readonly tall: number;
  readonly turn: number;
  readonly kind: number;
}

export interface Growth {
  readonly pose: THREE.Matrix4;
  readonly tint: number;
  readonly cell: number;
  readonly v: number;
}

const { heads, size } = GARDENS;
const within = (v: number, across: number, { v: [from, to], across: [low, high] }: { readonly v: readonly [number, number]; readonly across: readonly [number, number] }, reach: number): boolean => v > from - reach && v < to + reach && across > low - reach && across < high + reach;

export function planHeads(bed: SeaBed, path: (v: number) => number, light = false): Head[] {
  const random = seededRandom(GARDENS.seed), noise = gradientNoise(GARDENS.seed), houses = planHouses(light), spot = freshSpot(), placed: Head[] = [], kept = [{ v: [TOWN.tower.v - 24, TOWN.tower.v + 6], across: [-27, -13] }, { v: [ARCH.v - 7, ARCH.v + 7], across: [-50, 50] }, { v: [TOWN.boat.v - 11, TOWN.boat.v + 9], across: [TOWN.boat.across - 7, TOWN.boat.across + 7] }] as const;
  for (let v = heads.from; v < heads.to; v += heads.every * between(random, 0.35, 1.5) * (light ? 1.7 : 1)) {
    const side = random() < 0.5 + 0.35 * noise(v / 23, 1.7) ? 1 : -1, great = random() < heads.great.share, { wide: girth, tall: height } = great ? heads.great : heads, wide = between(random, girth[0], girth[1]), across = bed.roadAt(v) * 0.5 + side * lerp(heads.aside[0], heads.aside[1], random() ** heads.bend) + side * wide * 0.7;
    if (kept.some((zone) => within(v, across, zone, wide)) || houses.some((house) => Math.hypot(house.v - v, house.across - across) < Math.max(house.plan.wide, house.plan.deep) * 0.62 + wide * 0.8)) continue;
    const ground = bed.floor(v, across, spot).y, room = path(v) - ground - (Math.abs(across) < roomAt(v) + wide ? heads.clear : -heads.top), tall = Math.min(wide * between(random, height[0], height[1]), room / 1.5);
    if (tall > 0.4) placed.push({ v, across, wide, tall, turn: random() * 7, kind: (Math.floor(v / GARDENS.chunk) + (random() < 0.5 ? 0 : 1)) % heads.kinds });
  }
  return placed;
}

export function headShape(kind: number, [detail, lesser]: readonly [body: number, lumps: number]): THREE.BufferGeometry {
  const pen = freshPen(), random = seededRandom(GARDENS.seed + kind * 31), broad = gradientNoise(GARDENS.seed + kind), fine = gradientNoise(GARDENS.seed + kind + 50), lumps = 4;
  for (let i = 0; i < lumps; i++) {
    const turn = i * 2.2 + random(), out = i === 0 ? 0 : between(random, 0.32, 0.6), big = i === 0 ? 0.82 : between(random, 0.38, 0.6), up = i === 0 ? 0.42 : between(random, 0.16, 1.02), offset = kind * 9 + i * 3.7;
    drawBall(pen, i === 0 ? detail : lesser, ({ x, y, z }) => (1 + 0.36 * broad(x * 1.3 + offset, z * 1.3 + y * 1.1) + 0.15 * fine(x * 3.7 + offset, z * 3.7 - y * 2.9)) * (1 - 0.24 * smoothstep(-0.1, -0.8, y)), ({ y }) => y, new THREE.Matrix4().makeScale(big, big * between(random, 0.8, 1.1), big).setPosition(Math.cos(turn) * out, up, Math.sin(turn) * out));
  }
  return penGeometry(pen);
}

const standing = new THREE.Vector3(), upright = new THREE.Vector3(0, 1, 0), turned = new THREE.Quaternion(), leaning = new THREE.Quaternion(), grown = new THREE.Vector3(), place = new THREE.Vector3();

function growOn(anchor: Anchor, kind: Species, v: number, random: Random, share = 1): Growth {
  const [low, high] = size[kind], big = between(random, low, high) * share, follow = kind === 'fan' ? 0.62 : kind === 'plate' ? 0.35 : kind === 'grass' ? 0.12 : 0.8;
  standing.copy(upright).lerp(anchor.way, follow).normalize();
  leaning.setFromUnitVectors(upright, standing);
  turned.setFromAxisAngle(upright, kind === 'fan' || kind === 'feather' ? GARDENS.current + (random() - 0.5) * 1.1 + (random() < 0.5 ? Math.PI : 0) : random() * 7);
  const girth = kind === 'grass' ? big * GARDENS.sod : big;
  grown.set(girth * between(random, 0.82, 1.2), big * between(random, 0.8, 1.25), girth * between(random, 0.82, 1.2));
  place.copy(anchor.at).addScaledVector(anchor.way, -0.05 * big);
  return { pose: new THREE.Matrix4().compose(place, leaning.multiply(turned), grown), tint: random(), cell: isCard(kind) ? cellOf(kind, random()) : 0, v };
}

function speciesFor(rise: number, random: Random): Species {
  const pick = random();
  if (rise > 0.72) return pick < 0.22 ? 'branch' : pick < 0.4 ? 'brain' : pick < 0.54 ? 'plate' : pick < 0.68 ? 'tubes' : pick < 0.76 ? 'barrel' : pick < 0.88 ? 'fan' : 'feather';
  if (rise > 0.1) return pick < 0.38 ? 'fan' : pick < 0.54 ? 'tubes' : pick < 0.68 ? 'plate' : pick < 0.8 ? 'brain' : pick < 0.88 ? 'branch' : 'feather';
  return pick < 0.62 ? 'fan' : pick < 0.8 ? 'tubes' : 'feather';
}

export type Beds = Map<Species, Growth[]>;

export function* plant(sea: Sea, bed: SeaBed, planned: readonly Head[], shapes: readonly THREE.BufferGeometry[], poses: readonly THREE.Matrix4[], town: readonly Anchor[], vOf: (at: THREE.Vector3) => number, pacer: Pacer): Generator<void, Beds> {
  const random = seededRandom(GARDENS.seed + 9), beds: Beds = new Map(SPECIES.map((kind) => [kind, []])), at = new THREE.Vector3(), way = new THREE.Vector3(), spot = freshSpot(), thin = sea.light ? 0.5 : 1;
  const add = (kind: Species, anchor: Anchor, v: number, share = 1): void => { beds.get(kind)?.push(growOn(anchor, kind, v, random, share)); };
  for (const [i, { v, wide }] of planned.entries()) {
    const pose = poses[i], shape = shapes[planned[i]?.kind ?? 0];
    if (!pose || !shape) continue;
    const points = shape.getAttribute('position'), facing = shape.getAttribute('normal'), count = GARDENS.perHead * thin * clamp(wide / 2.2, 0.4, 2);
    for (let k = 0; k < count; k++) {
      const pick = Math.floor(random() * points.count);
      at.fromBufferAttribute(points, pick);
      if (at.y < 0.18) continue;
      at.applyMatrix4(pose);
      way.fromBufferAttribute(facing, pick).transformDirection(pose);
      if (way.y > -0.35) add(speciesFor(way.y, random), { at, way, above: 1 }, v, clamp(wide / 2.6, 0.55, 1.35));
    }
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  const wanted = Math.round(GARDENS.perTown * thin), stride = town.length / Math.max(1, wanted);
  for (let k = 0; k < Math.min(wanted, town.length); k++) {
    const anchor = town[Math.min(town.length - 1, Math.floor((k + random()) * stride))];
    if (anchor && anchor.above > 0.5) add(speciesFor(anchor.way.y, random), anchor, vOf(anchor.at), 0.72);
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  const gather = gradientNoise(GARDENS.seed + 3);
  for (let k = 0; k < GARDENS.loose.tries * thin; k++) {
    const v = between(random, 122, 446), side = random() < 0.5 ? -1 : 1, across = side * lerp(BED.road.half + 1.4, GARDENS.loose.reach, random() ** 1.6);
    if (gather(v / GARDENS.loose.gather, across / GARDENS.loose.gather) < 0.12) continue;
    const { x, y, z } = bed.floor(v, across, spot);
    add(speciesFor(1, random), { at: at.set(x, y, z), way: way.set(0, 1, 0), above: 0 }, v, 0.75);
  }
  yield;
  pacer.rest();
  for (let k = 0; k < (sea.light ? GARDENS.meadow.light : GARDENS.meadow.tries); k++) {
    const v = between(random, 112, 440), across = (random() < 0.5 ? -1 : 1) * lerp(BED.road.half + 1.2, GARDENS.meadow.reach, random() ** 1.35);
    if (bed.meadow(v, across) < 0.35 + 0.5 * random()) continue;
    const { x, y, z } = bed.floor(v, across, spot);
    add('grass', { at: at.set(x, y, z), way: way.set(0, 1, 0), above: 0 }, v);
    if (!pacer.due()) continue;
    yield;
    pacer.rest();
  }
  return beds;
}

export interface Gardens {
  readonly solid: THREE.Group;
  readonly thin: THREE.Group;
}

export function* buildGardens(sea: Sea, bed: SeaBed, pictures: SkinPictures & GrowthPictures, town: readonly Anchor[], path: (v: number) => number, pacer: Pacer): Generator<void, Gardens> {
  const solid = new THREE.Group(), thin = new THREE.Group(), planned = planHeads(bed, path, sea.light), detail = sea.light ? heads.detail.light : heads.detail.full, shapes: THREE.BufferGeometry[] = [], spot = freshSpot(), poses = planned.map(({ v, across, wide, tall, turn }) => {
    const { x, y, z } = bed.floor(v, across, spot);
    return new THREE.Matrix4().compose(new THREE.Vector3(x, y - tall * 0.12, z), new THREE.Quaternion().setFromAxisAngle(upright, turn), new THREE.Vector3(wide, tall, wide));
  });
  solid.name = 'Coral heads';
  thin.name = 'Fans and weeds';
  for (let kind = 0; kind < heads.kinds; kind++) {
    shapes.push(headShape(kind, detail));
    yield;
  }
  const rock = grownFinish(sea, pictures, { key: 'head', colour: `
  vec3 share = threeShares(skinFacing, 4.0);
  vec3 stone = rubbleWall(vVoyage * 0.43 + 1.7, share) * vec3(0.74, 0.7, 0.6);
  diffuseColor.rgb = overgrown(stone, vVoyage, share, 0.92) * mix(0.45, 1.0, smoothstep(-0.7, 0.3, skinFacing.y));` });
  const chunkOf = (v: number): number => Math.floor(v / GARDENS.chunk), chunks = [...new Set(planned.map(({ v }) => chunkOf(v)))];
  for (const chunk of chunks) for (const [kind, shape] of shapes.entries()) {
    const own = poses.filter((_, i) => planned[i]?.kind === kind && chunkOf(planned[i]?.v ?? 0) === chunk);
    if (own.length === 0) continue;
    const mesh = new THREE.InstancedMesh(shape, rock, own.length);
    own.forEach((pose, k) => { mesh.setMatrixAt(k, pose); });
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    mesh.name = 'Coral heads';
    solid.add(mesh);
  }
  yield;
  pacer.rest();
  const vOf = (at: THREE.Vector3): number => {
    let v = 285;
    for (const near of [180, 285, 390]) {
      const found = bed.beside(at.x, at.z, near);
      if (Math.abs(found.across) < 95 && found.v > BED.from + 1 && found.v < BED.lip.at + 11) v = found.v;
    }
    return v;
  };
  const beds = yield* plant(sea, bed, planned, shapes, poses, town, vOf, pacer), colour = new THREE.Color();
  yield;
  pacer.rest();
  for (const [kind, all] of beds) {
    const shape = shapeFor(kind), finish = growthFinish(sea, kind, pictures), parts = new Map<number, Growth[]>();
    for (const one of all) {
      const held = parts.get(chunkOf(one.v)) ?? [];
      held.push(one);
      parts.set(chunkOf(one.v), held);
    }
    yield;
    for (const own of parts.values()) {
      const geometry = isCard(kind) ? shape.clone() : shape, mesh = new THREE.InstancedMesh(geometry, finish, own.length);
      if (isCard(kind)) geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(new Float32Array(own.map(({ cell }) => cell)), 1));
      own.forEach(({ pose, tint }, k) => {
        mesh.setMatrixAt(k, pose);
        mesh.setColorAt(k, colour.setRGB(...tintOf(kind, tint)));
      });
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.name = `${kind} garden`;
      (isCard(kind) ? thin : solid).add(mesh);
    }
    yield;
    pacer.rest();
  }
  return { solid, thin };
}
