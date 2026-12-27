import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { lowerStation, onFold } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';
import type { ExhaustKey, OfferExhaust, Tailpipe } from '../../fx/near-exhaust.ts';
import { foldTransform } from './fold-pose.ts';

const MOTOR = { fade: 10, origin: [0, 0, 0] } as const;

type Pose = Pick<THREE.Object3D, 'position' | 'quaternion'>;
type Foot = { readonly position?: THREE.Vector3; readonly quaternion: THREE.Quaternion };

const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), pipe = new THREE.Vector3(), forward = new THREE.Vector3();

export const foldMotor = {
  visible(station: number, progress: number): boolean {
    if (onFold(station)) return progress > FOLD.rise[0] && progress < FOLD.sink[1];
    if (station >= FOLD.to && lowerStation(station) <= FOLD.from + FOLD.radius) return progress > FOLD.entry[1];
    if (station >= FOLD.lower - FOLD.radius && station <= FOLD.from) return progress < FOLD.exit[0];
    return true;
  },
  place(track: Track, station: number, lateral: number, body: Pose, ground: Foot, progress?: number): boolean {
    if (!foldTransform(track, station, lateral, matrix, progress)) return false;
    turn.setFromRotationMatrix(matrix);
    body.position.applyMatrix4(matrix);
    body.quaternion.premultiply(turn);
    ground.position?.applyMatrix4(matrix);
    ground.quaternion.premultiply(turn);
    return true;
  },
  decal(station: number, reach: number): number {
    const entry = Math.max(FOLD.entry[0] - station, station - FOLD.entry[1]);
    const exit = Math.max(FOLD.exit[0] - station, station - FOLD.exit[1]);
    return smoothstep(reach, reach + MOTOR.fade, Math.min(entry, exit));
  },
  exhaust(offer: OfferExhaust, key: ExhaustKey, body: Pose, speed: number, tip: Tailpipe): void {
    const { x, y, z } = pipe.set(...tip).applyQuaternion(body.quaternion).add(body.position);
    forward.set(0, 0, 1).applyQuaternion(body.quaternion);
    offer(key, { x, y, z, yaw: Math.atan2(forward.x, forward.z), speed }, MOTOR.origin);
  },
};
