import type * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HORIZON } from '../../../sim/mirage/horizon.ts';
import { ROCKETS } from './kit-plan.ts';

const TIDE = {
  pull: [HORIZON.crossing - 58, HORIZON.crossing],
  release: [HORIZON.crossing, HORIZON.crossing + 32],
  settle: [HORIZON.crossing + 32, HORIZON.wide],
  length: 2.15, width: 0.61, height: 0.42, rebound: 0.078,
  pivotY: ROCKETS.hinge[1] + ROCKETS.gimbal[1],
  pivotZ: ROCKETS.hinge[2] + ROCKETS.gimbal[2] + ROCKETS.skirt.ends,
} as const;

export function tidalStretch({ scale, position }: THREE.Group, v: number, rockets: number): void {
  const { pull, release, settle, length, width, height, rebound, pivotY, pivotZ } = TIDE;
  if (rockets === 0 || !(v > pull[0] && v < settle[1])) {
    scale.setScalar(1);
    position.set(0, 0, 0);
    return;
  }
  const tension = smoothstep(...pull, v) - (1 + rebound) * smoothstep(...release, v) + rebound * smoothstep(...settle, v);
  const tide = rockets * tension;
  scale.set(1 - width * tide, 1 - height * tide, 1 + length * tide);
  position.set(0, pivotY * (1 - scale.y), pivotZ * (1 - scale.z));
}
