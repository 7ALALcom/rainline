import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { seededRandom } from '../random.ts';

export const MASONRY = {
  cell: [0.56, 0.42],
  thick: 0.62,
  jitter: [0.085, 0.055, 0.05],
  sunk: 1.7,
  tuck: 0.07,
  worn: { broad: 4.6, fine: 1.35 },
} as const;

export type Flat = readonly [x: number, z: number];

export interface Opening {
  readonly from: number;
  readonly to: number;
  readonly low: number;
  readonly high: number;
  readonly arched?: boolean;
}

export interface WallPlan {
  readonly from: Flat;
  readonly to: Flat;
  readonly thick?: number;
  readonly low?: number;
  readonly grain?: number;
  readonly openings?: readonly Opening[];
  top(along: number, length: number): number;
}

export interface Anchor {
  readonly at: THREE.Vector3;
  readonly way: THREE.Vector3;
  readonly above: number;
}

export type Ground = (x: number, z: number) => number;

export interface Heap {
  readonly places: number[];
  readonly normals: number[];
  readonly above: number[];
  readonly index: number[];
  readonly anchors: Anchor[];
}

export const freshHeap = (): Heap => ({ places: [], normals: [], above: [], index: [], anchors: [] });

const noise = gradientNoise(7331);
const hash = (a: number, b: number, c: number): number => {
  const t = Math.imul(a * 374761393 + b * 668265263 ^ c * 1274126177, 1103515245);
  return ((t ^ (t >>> 15)) >>> 0) / 2147483648 - 1;
};

const within = ({ from, to, low, high, arched = false }: Opening, s: number, y: number): boolean => {
  if (s < from || s > to || y < low) return false;
  if (!arched) return y < high;
  const middle = (from + to) / 2, half = (to - from) / 2, spring = high - half;
  return y < spring || Math.hypot(s - middle, y - spring) < half;
};

export const brokenTop = (high: number, damage: number, seed: number, gable = 0) => (along: number, length: number): number => {
  const { broad, fine } = MASONRY.worn, whole = high + gable * (1 - Math.abs(2 * along / length - 1)), bite = clamp(noise(along / broad + seed * 7.13, seed * 1.7) * 0.9 + 0.32 + noise(along / fine + seed * 3.1, seed * 2.9) * 0.22, 0, 1);
  return whole * (1 - damage * smoothstep(0.18, 0.75, bite));
};

export function* layWall(heap: Heap, plan: WallPlan, place: THREE.Matrix4, seed: number, ground: Ground): Generator<void, void> {
  const { cell, jitter, sunk, tuck } = MASONRY, grain = plan.grain ?? 1, wide = cell[0] * grain, tall = cell[1] * grain, thick = plan.thick ?? MASONRY.thick, [ax, az] = plan.from, [bx, bz] = plan.to, whole = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / whole, dz = (bz - az) / whole;
  const from = -(thick / 2 - tuck), length = whole - 2 * from, columns = Math.max(1, Math.round(length / wide)), low = plan.low ?? -sunk, spanTop = Array.from({ length: columns }, (_, i) => plan.top(clamp((i + 0.5) / columns * whole, 0, whole), whole)), rows = Math.max(1, Math.ceil((Math.max(...spanTop) - low) / tall));
  const solid = (i: number, j: number): boolean => {
    if (i < 0 || j < 0 || i >= columns || j >= rows) return false;
    const y = low + (j + 0.5) * tall, s = from + (i + 0.5) / columns * length;
    return y < (spanTop[i] ?? 0) && !(plan.openings ?? []).some((opening) => within(opening, s, y));
  };
  const corner = new THREE.Vector3(), known = new Map<number, THREE.Vector3>();
  const pointAt = (i: number, j: number, side: number): THREE.Vector3 => {
    const key = (i * 512 + j) * 2 + side, held = known.get(key);
    if (held) return held;
    const s = from + i / columns * length + hash(i, j, seed) * jitter[0], y = low + j * tall + hash(j, i, seed + 7) * jitter[1], out = (side ? 1 : -1) * thick / 2 + hash(i + side * 91, j, seed + 13) * jitter[2];
    const made = new THREE.Vector3(ax + dx * s - dz * out, y, az + dz * s + dx * out);
    known.set(key, made);
    return made;
  };
  const floors = Array.from({ length: columns + 1 }, (_, i) => {
    const s = from + i / columns * length;
    corner.set(ax + dx * s, 0, az + dz * s).applyMatrix4(place);
    return ground(corner.x, corner.z);
  });
  const u = new THREE.Vector3(), w = new THREE.Vector3(), way = new THREE.Vector3(), centre = new THREE.Vector3(), turn = new THREE.Matrix3().setFromMatrix4(place);
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, column: number, marks: boolean): void => {
    way.crossVectors(w.subVectors(d, b), u.subVectors(c, a)).applyMatrix3(turn).normalize();
    const slot = heap.places.length / 3, floor = floors[column] ?? 0;
    centre.set(0, 0, 0);
    for (const point of [a, b, c, d]) {
      corner.copy(point).applyMatrix4(place);
      centre.addScaledVector(corner, 0.25);
      heap.places.push(corner.x, corner.y, corner.z);
      heap.normals.push(way.x, way.y, way.z);
      heap.above.push(corner.y - floor);
    }
    heap.index.push(slot, slot + 2, slot + 1, slot, slot + 3, slot + 2);
    if (marks) heap.anchors.push({ at: centre.clone(), way: way.clone(), above: centre.y - floor });
  };
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      if (!solid(i, j)) continue;
      const p = (di: number, dj: number, side: number): THREE.Vector3 => pointAt(i + di, j + dj, side), marks = low + j * tall > 0.3;
      face(p(0, 0, 1), p(0, 1, 1), p(1, 1, 1), p(1, 0, 1), i, marks);
      face(p(1, 0, 0), p(1, 1, 0), p(0, 1, 0), p(0, 0, 0), i, marks);
      if (!solid(i - 1, j)) face(p(0, 0, 0), p(0, 1, 0), p(0, 1, 1), p(0, 0, 1), i, false);
      if (!solid(i + 1, j)) face(p(1, 0, 1), p(1, 1, 1), p(1, 1, 0), p(1, 0, 0), i, false);
      if (!solid(i, j + 1)) face(p(0, 1, 1), p(0, 1, 0), p(1, 1, 0), p(1, 1, 1), i, marks);
      if (j > 0 && !solid(i, j - 1)) face(p(0, 0, 0), p(0, 0, 1), p(1, 0, 1), p(1, 0, 0), i, false);
    }
    yield;
  }
}

export interface HousePlan {
  readonly wide: number;
  readonly deep: number;
  readonly high: number;
  readonly gable: number;
  readonly damage: number;
  readonly seed: number;
  readonly grain: number;
}

export function* layHouse(heap: Heap, { wide, deep, high, gable, damage, seed, grain }: HousePlan, place: THREE.Matrix4, ground: Ground): Generator<void, void> {
  const random = seededRandom(seed), x = wide / 2, z = deep / 2, floors = Math.max(1, Math.round(high / 3));
  const holes = (length: number, door: boolean): Opening[] => {
    const made: Opening[] = [], count = Math.max(1, Math.round(length / 3.1));
    for (let floor = 0; floor < floors; floor++) for (let i = 0; i < count; i++) {
      const at = (i + 0.5 + (random() - 0.5) * 0.24) / count * length, low = floor * 3 + 0.95;
      if (door && floor === 0 && i === Math.floor(count / 2)) made.push({ from: at - 0.65, to: at + 0.65, low: -1, high: 2.25, arched: random() < 0.4 });
      else if (random() < 0.82) made.push({ from: at - 0.5, to: at + 0.5, low, high: low + 1.35, arched: random() < 0.25 });
    }
    return made;
  };
  const sides: readonly (readonly [Flat, Flat, number])[] = [[[-x, -z], [x, -z], 0], [[x, -z], [x, z], gable], [[x, z], [-x, z], 0], [[-x, z], [-x, -z], gable]];
  for (const [i, [from, to, peak]] of sides.entries()) {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    yield* layWall(heap, { from, to, grain, openings: holes(length, i === 0 || i === 2), top: brokenTop(high, clamp(damage + (random() - 0.5) * 0.5, 0.1, 0.95), seed + i, peak) }, place, seed * 4 + i, ground);
  }
  if (wide > 8) yield* layWall(heap, { from: [x * 0.12, -z], to: [x * 0.12, z], thick: 0.45, grain, openings: [{ from: deep * 0.3, to: deep * 0.3 + 1, low: -1, high: 2.1 }], top: brokenTop(high * 0.8, Math.min(0.95, damage + 0.2), seed + 9) }, place, seed * 4 + 5, ground);
}

export const TOWER = { wide: 5.4, high: 23.5, thick: 0.95, belfry: 17.6, arch: [1.05, 3.9], bands: [6.1, 12.2, 16.8, 22.6], band: [0.34, 0.24] } as const;

export function* layTower(heap: Heap, place: THREE.Matrix4, seed: number, ground: Ground): Generator<void, void> {
  const { wide, high, thick, belfry, arch, bands, band } = TOWER, x = wide / 2, corners: readonly Flat[] = [[-x, -x], [x, -x], [x, x], [-x, x]];
  for (const [i, from] of corners.entries()) {
    const to = corners[(i + 1) % 4] ?? from, slit = (low: number): Opening => ({ from: x - 0.3, to: x + 0.3, low, high: low + 1.4, arched: true });
    yield* layWall(heap, { from, to, thick, openings: [{ from: x - arch[0], to: x + arch[0], low: belfry, high: belfry + arch[1], arched: true }, slit(4), slit(9.4), slit(14), ...(i === 0 ? [{ from: x - 0.8, to: x + 0.8, low: -1, high: 2.7, arched: true }] : [])], top: brokenTop(high, [0.05, 0.34, 0.09, 0.02][i] ?? 0, seed + i) }, place, seed + i, ground);
    for (const level of bands) {
      const out = band[0], [ax, az] = from, [bx, bz] = to, length = Math.hypot(bx - ax, bz - az), nx = (bz - az) / length, nz = -(bx - ax) / length, away = thick / 2 + out / 2 - 0.06;
      yield* layWall(heap, { from: [ax + nx * away, az + nz * away], to: [bx + nx * away, bz + nz * away], thick: out, low: level, top: (along) => level + band[1] * 2 * (noise(along * 0.9 + level * 3.7, i + 0.5) > 0.42 ? 0 : 1) }, place, seed + 20 + i + level, ground);
    }
  }
}

export const NAVE = { long: 17.5, wide: 9.6, high: 8.6, gable: 3.6, damage: [0.28, 0.72, 0.4] } as const;

export function* layNave(heap: Heap, place: THREE.Matrix4, seed: number, ground: Ground): Generator<void, void> {
  const { long, wide, high, gable, damage } = NAVE, x = long / 2, z = wide / 2, tall = Array.from({ length: 4 }, (_, i): Opening => ({ from: (i + 0.5) / 4 * long - 0.75, to: (i + 0.5) / 4 * long + 0.75, low: 2.1, high: 6.4, arched: true }));
  yield* layWall(heap, { from: [-x, -z], to: [x, -z], thick: 0.8, openings: tall, top: brokenTop(high, damage[0], seed) }, place, seed, ground);
  yield* layWall(heap, { from: [x, z], to: [-x, z], thick: 0.8, openings: tall, top: brokenTop(high, damage[1], seed + 1) }, place, seed + 1, ground);
  yield* layWall(heap, { from: [-x, z], to: [-x, -z], thick: 0.9, openings: [{ from: z - 1.5, to: z + 1.5, low: 3.2, high: 8.4, arched: true }], top: brokenTop(high, damage[2], seed + 2, gable) }, place, seed + 2, ground);
}

export function* heapGeometry({ places, normals, above, index }: Heap): Generator<void, THREE.BufferGeometry> {
  const geometry = new THREE.BufferGeometry(), count = places.length / 3;
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  yield;
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('aAbove', new THREE.BufferAttribute(new Float32Array(above), 1));
  yield;
  geometry.setIndex(new THREE.BufferAttribute(count > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
  geometry.computeBoundingSphere();
  return geometry;
}
