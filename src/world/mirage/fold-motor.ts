import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD } from '../../../sim/mirage/fold.ts';
import { CROSSING, foldCross, foldLength, lowerStation, onFold } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';
import type { ExhaustKey, OfferExhaust, Tailpipe } from '../../fx/near-exhaust.ts';
import { foldTransform } from './fold-pose.ts';

const MOTOR = { fade: 10, origin: [0, 0, 0], headroom: 6, halfLap: (CROSSING.length + CROSSING.roof) / 2 } as const;

type Pose = Pick<THREE.Object3D, 'position' | 'quaternion'>;
type Foot = { readonly position?: THREE.Vector3; readonly quaternion: THREE.Quaternion };

const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), pipe = new THREE.Vector3(), forward = new THREE.Vector3();

export const clearanceUnderFold = (progress: number): number => foldCross(FOLD.from, progress).y - MOTOR.headroom;

export const foldMotor = {
  visible(station: number, progress: number): boolean {
    if (onFold(station)) return progress >= FOLD.rise[1] && progress < FOLD.sink[0];
    const exit = station >= FOLD.to, along = lowerStation(station);
    if (along < FOLD.lower - FOLD.radius || along > FOLD.from + CROSSING.length) return true;
    if (progress < FOLD.close[1]) return !exit && (along >= FOLD.lower || progress <= FOLD.close[0]);
    if (progress > FOLD.open[0]) return exit && (along <= FOLD.from || progress >= FOLD.open[1] || clearanceUnderFold(progress) > 0);
    if (along < FOLD.lower || along > FOLD.from) return false;
    const behind = foldLength(progress) + FOLD.from - along;
    return exit ? behind > MOTOR.halfLap : behind <= MOTOR.halfLap;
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
