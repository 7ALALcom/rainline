import * as THREE from 'three';
import { CRAFT_COAT } from '../craft-coat.ts';
import type { Pacer } from './sea-grid.ts';

export const RECORD = { wide: 16, way: 3, rest: 6, note: 9, shade: 13, thread: 14 } as const;
export const ASIDE = CRAFT_COAT.aside;
const WAY_RANGE = 32767, FULL = 255, MOST = 0xffff, { wide, way, rest, note, shade, thread } = RECORD;

export type Skin = 'machine' | 'paint' | 'accent';
export type Read = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export interface View {
  readonly list: ArrayLike<number>;
  readonly stride: number;
  readonly first: number;
  readonly span: number;
}

const spanOf = (list: ArrayLike<number>): number => (list instanceof Int8Array ? 127 : list instanceof Uint8Array ? FULL : list instanceof Int16Array ? WAY_RANGE : list instanceof Uint16Array ? MOST : 1);

export function viewOf(attribute: Read): View {
  const loose = attribute instanceof THREE.InterleavedBufferAttribute, list: ArrayLike<number> = loose ? attribute.data.array : attribute.array;
  return { list, stride: loose ? attribute.data.stride : attribute.itemSize, first: loose ? attribute.offset : 0, span: attribute.normalized ? spanOf(list) : 1 };
}

export function plainly(attribute: Read, size: number): Float32Array {
  const { list, stride, first, span } = viewOf(attribute), made = new Float32Array(attribute.count * size);
  for (let i = 0; i < attribute.count; i++) for (let k = 0; k < size; k++) made[i * size + k] = (list[i * stride + first + k] ?? 0) / span;
  return made;
}

export interface Slab {
  count: number;
  used: number;
  readonly points: Float32Array;
  readonly rests: Float32Array;
  readonly notes: Float32Array;
  readonly ways: Int16Array;
  readonly threads: Float32Array;
  readonly shades: Uint8Array;
  readonly bones: Float32Array;
  readonly corners: Uint32Array;
}

export const freshSlab = (vertices: number, corners: number): Slab => ({
  count: 0, used: 0, points: new Float32Array(vertices * 3), rests: new Float32Array(vertices * 3), notes: new Float32Array(vertices * 4), ways: new Int16Array(vertices * 4), threads: new Float32Array(vertices * 2),
  shades: new Uint8Array(vertices), bones: new Float32Array(vertices * 4), corners: new Uint32Array(corners),
});

export function vertex(into: Slab, slot: number, from: ArrayLike<number>, at = 0): number {
  const i = into.count++;
  for (let k = 0; k < 3; k++) {
    into.points[i * 3 + k] = from[at + k] ?? 0;
    into.ways[i * 4 + k] = Math.round((from[at + way + k] ?? 0) * WAY_RANGE);
    into.rests[i * 3 + k] = from[at + rest + k] ?? 0;
  }
  for (let k = 0; k < 4; k++) into.notes[i * 4 + k] = from[at + note + k] ?? 0;
  into.threads[i * 2] = from[at + thread] ?? 0;
  into.threads[i * 2 + 1] = from[at + thread + 1] ?? 0;
  into.shades[i] = Math.round((from[at + shade] ?? 0) * FULL);
  into.bones[i * 4] = slot;
  return i;
}

export function face(into: Slab, a: number, b: number, c: number, turned: boolean): void {
  into.corners[into.used++] = a;
  into.corners[into.used++] = turned ? c : b;
  into.corners[into.used++] = turned ? b : c;
}

const trimmed = <List extends Float32Array | Int16Array | Uint8Array | Uint32Array>(list: List, long: number): List => (list.length === long ? list : list.slice(0, long) as List);

export function shapeOf({ count, used, points, rests, notes, ways, threads, shades, bones, corners }: Slab, around: THREE.Sphere): THREE.BufferGeometry {
  if (count > shades.length || used > corners.length) throw new Error('A part of the voyage kit has outgrown its room');
  const shape = new THREE.BufferGeometry(), weights = new Uint8Array(count * 4);
  for (let i = 0; i < weights.length; i += 4) weights[i] = FULL;
  shape.setAttribute('position', new THREE.BufferAttribute(trimmed(points, count * 3), 3));
  shape.setAttribute('aRest', new THREE.BufferAttribute(trimmed(rests, count * 3), 3));
  shape.setAttribute('aCraft', new THREE.BufferAttribute(trimmed(notes, count * 4), 4));
  shape.setAttribute('normal', new THREE.BufferAttribute(trimmed(ways, count * 4), 4, true));
  shape.setAttribute('uv', new THREE.BufferAttribute(trimmed(threads, count * 2), 2));
  shape.setAttribute('_ao', new THREE.BufferAttribute(trimmed(shades, count), 1, true));
  shape.setAttribute('skinIndex', new THREE.BufferAttribute(trimmed(bones, count * 4), 4));
  shape.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4, true));
  shape.setIndex(new THREE.BufferAttribute(count > MOST ? trimmed(corners, used) : new Uint16Array(corners.subarray(0, used)), 1));
  shape.boundingSphere = around;
  return shape;
}

export const cornersIn = (loop: ArrayLike<number>): number => loop.length / wide;

export function* handBack(pacer: Pacer): Generator<void, void> {
  yield;
  pacer.rest();
}
