import * as THREE from 'three';
import type { Track } from '../../sim/track.ts';
import type { Turn } from '../render/warm-up.ts';

export const ROAD_ORDER = { sight: 260, stepMetres: 24, trip: { at: 1150 } } as const;

function boundsOf(part: Parameters<Turn>[0], into: THREE.Sphere): THREE.Sphere {
  const own = part instanceof THREE.InstancedMesh || part instanceof THREE.BatchedMesh ? part : part.geometry;
  if (own.boundingSphere === null) own.computeBoundingSphere();
  part.updateWorldMatrix(true, false);
  return own.boundingSphere ? into.copy(own.boundingSphere).applyMatrix4(part.matrixWorld) : into.makeEmpty();
}

export function createRoadOrder({ samples, spacing }: Pick<Track, 'samples' | 'spacing'>): Turn {
  const stride = Math.max(1, Math.round(ROAD_ORDER.stepMetres / spacing)), stops = samples.filter((_, index) => index % stride === 0), bounds = new THREE.Sphere();
  return (part) => {
    const { center, radius } = boundsOf(part, bounds);
    if (!(radius >= 0)) return 0;
    const reach = (radius + ROAD_ORDER.sight) ** 2;
    return stops.find(({ x, z }) => (x - center.x) ** 2 + (z - center.z) ** 2 <= reach)?.s ?? Infinity;
  };
}
