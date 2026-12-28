import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { frameAlong, type TrackFrame } from '../../../sim/track.ts';
import { freshFrame, halfOf, voyageAlong, type Half } from '../../../sim/mirage/voyage-path.ts';
import { MARK, smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import type { VoyageWay } from '../../../sim/mirage/voyage-way.ts';

const [cave, heat] = MARK.crystals, [lake, rock] = MARK.lava, [core, throat] = MARK.core;
const shafts = { from: 540, to: MARK.bursts + 40 } as const;
const RADIUS: Keys = [
  [shafts.from, 24], [625, 5.65], [cave, 5.65], [cave + 34, 11.5], [heat - 40, 11.5], [heat - 4, 5.65],
  [lake, 5.65], [lake + 43, 18], [rock - 62, 18], [rock - 10, 5.65], [core, 5.65],
  [core + 40, 17], [throat - 48, 17], [throat, 10], [MARK.bursts, 10], [shafts.to, 24],
];
export const VOYAGE_RIG = { trails: 30, focus: 11, radius: RADIUS } as const;

const flat: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 }, course = freshFrame();
const part = (axis: Float64Array, i: number): number => axis[i] ?? 0;

export function voyageTransform({ track, path }: VoyageWay, along: number, half: Half, into: THREE.Matrix4): THREE.Matrix4 {
  const v = voyageAlong(along), { x, z, tx, tz, nx, nz } = frameAlong(track, along, flat), { point, left, up, forward } = path.frame(v, half, course), floor = path.floor(v), side = x * nx + z * nz, ahead = x * tx + z * tz;
  const row = (i: number): [number, number, number, number] => [
    nx * part(left, i) + tx * part(forward, i), part(up, i), nz * part(left, i) + tz * part(forward, i),
    part(point, i) - side * part(left, i) - ahead * part(forward, i) - floor * part(up, i),
  ];
  return into.set(...row(0), ...row(1), ...row(2), 0, 0, 0, 1);
}

export function createVoyageRig() {
  const car = new THREE.Matrix4(), camera = new THREE.Matrix4(), turn = new THREE.Quaternion(), direction = new THREE.Vector3(), focus = new THREE.Vector3();
  let way: VoyageWay | null = null, along = 0;
  return {
    get active() { return way !== null; },
    get matrix() { return car; },
    prepare(next: VoyageWay | null, at: number): void {
      way = next;
      along = at;
      if (way) voyageTransform(way, along, halfOf(voyageAlong(along)), car);
    },
    place(root: THREE.Object3D): void {
      if (!way) return;
      root.position.applyMatrix4(car);
      root.quaternion.premultiply(turn.setFromRotationMatrix(car));
    },
    align(object: THREE.Object3D): void {
      if (!way) return;
      const { x, z, tx, tz } = frameAlong(way.track, along, flat), behind = clamp((object.position.x - x) * tx + (object.position.z - z) * tz, -VOYAGE_RIG.trails, VOYAGE_RIG.trails);
      const at = along + behind, v = voyageAlong(at);
      voyageTransform(way, at, halfOf(voyageAlong(along)), camera);
      if (v > shafts.from && v < shafts.to) {
        const eye = object.position, side = (eye.x - flat.x) * flat.nx + (eye.z - flat.z) * flat.nz, lift = eye.y - way.path.floor(v);
        const radius = Math.hypot(side, lift), limit = smoothAt(VOYAGE_RIG.radius, v);
        if (radius > limit) {
          direction.set(0, 0, -1).applyQuaternion(object.quaternion);
          focus.copy(direction).multiplyScalar(VOYAGE_RIG.focus).add(eye);
          const move = limit / radius - 1;
          eye.x += flat.nx * side * move;
          eye.z += flat.nz * side * move;
          eye.y += lift * move;
          object.quaternion.premultiply(turn.setFromUnitVectors(direction, focus.sub(eye).normalize()));
        }
      }
      object.position.applyMatrix4(camera);
      object.quaternion.premultiply(turn.setFromRotationMatrix(camera));
    },
  };
}
