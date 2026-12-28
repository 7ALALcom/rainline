import * as THREE from 'three';
import { MATRIX } from '../craft-pose.ts';

export interface KitNode {
  readonly name: string;
  readonly part: string;
  readonly mirrored: boolean;
}

const step = new THREE.Matrix4(), RADIAN = Math.PI / 180;

export const radians = (degrees: number): number => degrees * RADIAN;
export const slide = (m: THREE.Matrix4, x: number, y: number, z: number): THREE.Matrix4 => m.multiply(step.makeTranslation(x, y, z));
export const pitch = (m: THREE.Matrix4, angle: number): THREE.Matrix4 => m.multiply(step.makeRotationX(angle));
export const swing = (m: THREE.Matrix4, angle: number): THREE.Matrix4 => m.multiply(step.makeRotationY(angle));

const FLIPPED = [1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1] as const;

export function put(into: Float32Array, slot: number, { elements }: THREE.Matrix4, mirrored: boolean): void {
  const at = slot * MATRIX;
  for (let i = 0; i < MATRIX; i++) into[at + i] = (elements[i] ?? 0) * (mirrored ? FLIPPED[i] ?? 1 : 1);
}

export class KitFrame extends THREE.Skeleton {
  private moved = false;
  readonly slots: number;

  constructor(slots: number) {
    super(Array.from({ length: slots }, () => new THREE.Bone()), Array.from({ length: slots }, () => new THREE.Matrix4()));
    this.slots = slots;
  }

  hold(pose: (into: Float32Array) => void): void {
    if (!this.boneMatrices) return;
    pose(this.boneMatrices);
    this.moved = true;
  }

  override update(): void {
    if (!this.moved || !this.boneTexture) return;
    this.boneTexture.needsUpdate = true;
    this.moved = false;
  }
}
