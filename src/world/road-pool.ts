import * as THREE from 'three';

export const ROAD_POOL = { rows: 12 } as const;

export type RoadAhead = (metres: number) => number;

export const poolShape = ([wide, long]: readonly [number, number]): THREE.PlaneGeometry =>
  new THREE.PlaneGeometry(wide, long, 1, ROAD_POOL.rows).rotateX(-Math.PI / 2).rotateY(Math.PI);

export function layPool({ geometry, position, scale }: THREE.Mesh<THREE.PlaneGeometry>, ahead: RoadAhead): void {
  const places = geometry.getAttribute('position');
  for (let i = 0; i < places.count; i += 2) {
    const up = ahead(position.z + places.getZ(i) * scale.z);
    places.setY(i, up);
    places.setY(i + 1, up);
  }
  places.needsUpdate = true;
}
