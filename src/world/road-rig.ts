import * as THREE from 'three';
import type { ParticleSpawn } from '../fx/particles.ts';
import type { PlacedBody } from '../fx/water-spray.ts';
import type { VoyageWay } from '../../sim/mirage/voyage-way.ts';
import type { Track } from '../../sim/track.ts';
import { bentPuff, createFoldRig, type Thrower } from './mirage/fold-pose.ts';
import { createVoyageRig } from './voyage/voyage-rig.ts';

export function createRoadRig() {
  const fold = createFoldRig(), voyage = createVoyageRig(), seat = new THREE.Object3D();
  return {
    get away() { return voyage.active; },
    get raised() { return voyage.active || fold.raised; },
    get heading() { return voyage.active ? 0 : fold.heading; },
    get canMark() { return !voyage.active && fold.canMark; },
    get soaks() { return voyage.active ? 0 : fold.soaks; },
    get road() { return voyage.active ? undefined : fold.road; },
    get skidHeight() { return fold.skidHeight; },
    prepare(track: Track | null, station: number, root: THREE.Object3D, trip: VoyageWay | null = null, along = 0) {
      voyage.prepare(trip, along);
      return fold.prepare(trip ? null : track, station, root);
    },
    place(root: THREE.Object3D): void {
      if (!voyage.active) return fold.place(root);
      root.updateMatrix();
      seat.matrixWorld.copy(root.matrix);
      seat.position.copy(root.position);
      voyage.place(root);
      root.updateMatrixWorld(true);
    },
    cabin(root: THREE.Object3D): THREE.Object3D { return voyage.active ? seat : fold.cabin(root); },
    seated<Body extends PlacedBody>(body: Body): Body {
      return voyage.active ? { ...body, localToWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyMatrix4(seat.matrixWorld) } : fold.seated(body);
    },
    onto(pool: Thrower): Thrower {
      const bent = fold.onto(pool);
      return { spawn: (puff: ParticleSpawn) => { if (voyage.active) pool.spawn(bentPuff(puff, voyage.matrix)); else bent.spawn(puff); } };
    },
    align(object: THREE.Object3D): void {
      if (voyage.active) voyage.align(object);
      else fold.align(object);
    },
  };
}
