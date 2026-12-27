import * as THREE from 'three';
import type { Half, VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { lerp } from '../../../sim/math.ts';
import { basisAt, freshBasis } from './realm.ts';

export interface Skin {
  radius: number;
  broken: number;
}

export interface PipeShape {
  readonly half: Half;
  readonly from: number;
  readonly to: number;
  readonly step: number;
  readonly around: number;
  readonly rings: number;
  skin(v: number, angle: number, into: Skin): void;
}

const ROWS = 14;

export function* buildPipe(path: VoyagePath, { half, from, to, step, around, rings, skin }: PipeShape): Generator<void, THREE.BufferGeometry[]> {
  const count = Math.max(rings, Math.round((to - from) / step / rings) * rings), wide = around + 1, reach = new Float32Array((count + 1) * wide), broken = new Float32Array((count + 1) * wide), read: Skin = { radius: 1, broken: 0 };
  for (let ring = 0; ring <= count; ring++) {
    const v = lerp(from, to, ring / count);
    for (let i = 0; i < around; i++) {
      skin(v, i / around * Math.PI * 2, read);
      reach[ring * wide + i] = read.radius;
      broken[ring * wide + i] = read.broken;
    }
    reach[ring * wide + around] = reach[ring * wide] ?? 1;
    broken[ring * wide + around] = broken[ring * wide] ?? 0;
    if (ring % ROWS === ROWS - 1) yield;
  }
  const index = new THREE.BufferAttribute(pipeIndex(rings, wide), 1), made: THREE.BufferGeometry[] = [], basis = freshBasis(), normal = new THREE.Vector3(), stride = (to - from) / count, turn = Math.PI * 2 / around;
  const at = (ring: number, i: number): number => reach[Math.min(count, Math.max(0, ring)) * wide + (i + around) % around] ?? 1;
  for (let first = 0; first < count; first += rings) {
    const places = new Float32Array((rings + 1) * wide * 3), normals = new Float32Array((rings + 1) * wide * 3), uvs = new Float32Array((rings + 1) * wide * 2), bores = new Float32Array((rings + 1) * wide * 3);
    for (let row = 0; row <= rings; row++) {
      const ring = first + row, v = lerp(from, to, ring / count);
      basisAt(path, v, half, basis);
      const { point, left, up, forward } = basis;
      for (let i = 0; i <= around; i++) {
        const angle = i / around * Math.PI * 2, c = Math.cos(angle), s = Math.sin(angle), radius = at(ring, i), slot = row * wide + i, x = c * radius, y = s * radius;
        places.set([point.x + left.x * x + up.x * y, point.y + left.y * x + up.y * y, point.z + left.z * x + up.z * y], slot * 3);
        const swell = (at(ring, i + 1) - at(ring, i - 1)) / (2 * turn * radius), rise = (at(ring + 1, i) - at(ring - 1, i)) / (stride * (ring > 0 && ring < count ? 2 : 1));
        const across = -c - s * swell, high = -s + c * swell;
        normal.set(left.x * across + up.x * high + forward.x * rise, left.y * across + up.y * high + forward.y * rise, left.z * across + up.z * high + forward.z * rise).normalize();
        normals.set([normal.x, normal.y, normal.z], slot * 3);
        uvs.set([i / around, v], slot * 2);
        bores.set([x, y, broken[ring * wide + i] ?? 0], slot * 3);
      }
      if (row % ROWS === ROWS - 1) yield;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(places, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    geometry.setAttribute('aBore', new THREE.BufferAttribute(bores, 3));
    geometry.setIndex(index);
    geometry.computeBoundingSphere();
    made.push(geometry);
    yield;
  }
  return made;
}

function pipeIndex(rings: number, wide: number): Uint32Array {
  const index = new Uint32Array(rings * (wide - 1) * 6);
  let slot = 0;
  for (let ring = 0; ring < rings; ring++) {
    for (let i = 0; i < wide - 1; i++) {
      const a = ring * wide + i, b = a + 1, c = a + wide, d = c + 1;
      index.set([a, c, b, b, c, d], slot);
      slot += 6;
    }
  }
  return index;
}

export function showPipe(geometries: readonly THREE.BufferGeometry[], material: THREE.Material, name: string): THREE.Group {
  const group = new THREE.Group();
  group.name = name;
  for (const geometry of geometries) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = false;
    group.add(mesh);
  }
  return group;
}
