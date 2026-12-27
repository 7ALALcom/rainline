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
export const roll = (m: THREE.Matrix4, angle: number): THREE.Matrix4 => m.multiply(step.makeRotationZ(angle));

const FLIPPED = [1, -1, -1, 1, -1, 1, 1, 1, -1, 1, 1, 1, -1, 1, 1, 1] as const;

export function put(into: Float32Array, slot: number, { elements }: THREE.Matrix4, mirrored: boolean): void {
  const at = slot * MATRIX;
  for (let i = 0; i < MATRIX; i++) into[at + i] = (elements[i] ?? 0) * (mirrored ? FLIPPED[i] ?? 1 : 1);
}

export const hide = (into: Float32Array, slot: number): void => { into.fill(0, slot * MATRIX, (slot + 1) * MATRIX); };

const aim = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export interface Strut {
  readonly barrel: number;
  readonly middle: number;
  readonly rod: number;
}

export function strut(from: THREE.Vector3, to: THREE.Vector3, { barrel, middle, rod }: Strut, into: Float32Array, slot: number, mirrored: boolean, m: THREE.Matrix4): number {
  const long = from.distanceTo(to), least = Math.max(barrel, middle, rod), spare = long - least, share = Math.min(Math.max((least + spare * 0.5) / Math.max(long, 0.001), 0), 1);
  m.lookAt(to, from, UP).setPosition(from);
  put(into, slot, m, mirrored);
  m.setPosition(aim.copy(from).lerp(to, share));
  put(into, slot + 1, m, mirrored);
  m.setPosition(to);
  put(into, slot + 2, m, mirrored);
  return long;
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
