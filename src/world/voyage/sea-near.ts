import * as THREE from 'three';
import { paced, type Pacer } from './sea-grid.ts';

export const NEAR = { dims: 2.42, spare: 10, samples: 700 } as const;

export interface Span {
  readonly mesh: THREE.Mesh;
  readonly along: readonly [low: number, high: number];
  readonly high: readonly [low: number, high: number];
}

const spot = new THREE.Vector3(), pose = new THREE.Matrix4();

export function spanOf(mesh: THREE.Mesh, heading: THREE.Vector3): Span {
  const { geometry } = mesh, points = geometry.getAttribute('position'), index = geometry.getIndex(), along: [number, number] = [Infinity, -Infinity], high: [number, number] = [Infinity, -Infinity];
  const reach = (at: THREE.Vector3, spare: number): void => {
    const far = at.dot(heading);
    along[0] = Math.min(along[0], far - spare);
    along[1] = Math.max(along[1], far + spare);
    high[0] = Math.min(high[0], at.y - spare);
    high[1] = Math.max(high[1], at.y + spare);
  };
  mesh.updateWorldMatrix(true, false);
  if (mesh instanceof THREE.InstancedMesh) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const { center, radius } = geometry.boundingSphere ?? new THREE.Sphere();
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, pose);
      reach(spot.copy(center).applyMatrix4(pose.premultiply(mesh.matrixWorld)), radius * pose.getMaxScaleOnAxis());
    }
  } else {
    const count = index?.count ?? points.count, stride = Math.max(1, Math.floor(count / NEAR.samples));
    for (let i = 0; i < count; i += stride) reach(spot.fromBufferAttribute(points, index?.getX(i) ?? i).applyMatrix4(mesh.matrixWorld), NEAR.spare);
  }
  return { mesh, along, high };
}

export interface Nearby {
  readonly spans: readonly Span[];
  update(eye: THREE.Vector3, thick: number): void;
}

function* spansOf(parts: readonly THREE.Object3D[], heading: THREE.Vector3): Generator<void, Span[]> {
  const meshes: THREE.Mesh[] = [], spans: Span[] = [];
  for (const part of parts) part.traverse((child) => { if (child instanceof THREE.Mesh) meshes.push(child); });
  for (const mesh of meshes) {
    spans.push(spanOf(mesh, heading));
    yield;
  }
  return spans;
}

export function* nearby(parts: readonly THREE.Object3D[], heading: THREE.Vector3, pacer: Pacer): Generator<void, Nearby> {
  const spans = yield* paced(spansOf(parts, heading), pacer);
  return {
    spans,
    update(eye, thick) {
      const metres = NEAR.dims / Math.max(thick, 0.001), at = eye.dot(heading);
      for (const { mesh, along, high } of spans) mesh.visible = along[0] < at + metres && along[1] > at - metres && high[0] < eye.y + metres && high[1] > eye.y - metres;
    },
  };
}
