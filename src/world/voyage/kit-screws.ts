import * as THREE from 'three';
import { ease, ownShare, settled, type Beat } from '../craft-pose.ts';
import { SCREWS } from './kit-plan.ts';
import { pitch, put, radians, roll, slide, type KitNode } from './kit-rig.ts';

export const SCREW_BEATS = {
  open: [0, 0.2], swing: [0.17, 0.62], lift: [0.55, 0.8], shut: [0.62, 0.8], petals: [0.7, 0.9], follows: 0.004, spins: [0.78, 1],
  over: { lid: 0.03, swing: 0.025, lift: 0.03, petal: 0.05 },
} as const;

const { hinge, duct, petal } = SCREWS, SIDES = [1, -1] as const, PETALS = Array.from({ length: petal.count }, (_, i) => i);

export const SCREW_NODES: readonly KitNode[] = SIDES.flatMap((side) => {
  const hand = side > 0 ? 'L' : 'R', mirrored = side < 0;
  return [
    { name: `ScrewArm${hand}`, part: 'ScrewArm', mirrored }, { name: `Duct${hand}`, part: 'Duct', mirrored }, { name: `Screw${hand}`, part: 'Screw', mirrored },
    ...PETALS.map((i) => ({ name: `DuctPetal${hand}${i}`, part: 'DuctPetal', mirrored })),
  ];
});

export const SCREW_SIDE = SCREW_NODES.length / 2;

const arm = new THREE.Matrix4(), body = new THREE.Matrix4(), part = new THREE.Matrix4();

const stagger = ([from, to]: Beat, late: number): Beat => [from + late, to + late];
const PETAL_BEATS = PETALS.map((i) => stagger(SCREW_BEATS.petals, SCREW_BEATS.follows * i));

export const screwLid = (share: number): number => settled(share, SCREW_BEATS.open, SCREW_BEATS.over.lid) * (1 - ease(share, SCREW_BEATS.shut));
export const screwSpin = (share: number): number => ease(share, SCREW_BEATS.spins);

export function screwSeat(share: number, into: THREE.Matrix4): THREE.Matrix4 {
  const { over } = SCREW_BEATS;
  pitch(into.makeTranslation(hinge[0], hinge[1], hinge[2]), radians(90) * (1 - settled(share, SCREW_BEATS.swing, over.swing)));
  return slide(into, 0, duct.up + duct.lift * settled(share, SCREW_BEATS.lift, over.lift), duct.back);
}

export function poseScrews(shares: number, turned: number, into: Float32Array): void {
  for (let side = 0; side < SIDES.length; side++) {
    const hand = SIDES[side] ?? 1, share = ownShare(shares, hand), first = side * SCREW_SIDE, mirrored = hand < 0;
    if (share <= 0) {
      into.fill(0, first * 16, (first + SCREW_SIDE) * 16);
      continue;
    }
    pitch(arm.makeTranslation(hinge[0], hinge[1], hinge[2]), radians(90) * (1 - settled(share, SCREW_BEATS.swing, SCREW_BEATS.over.swing)));
    put(into, first, arm, mirrored);
    put(into, first + 1, screwSeat(share, body), mirrored);
    put(into, first + 2, roll(part.copy(body), turned), mirrored);
    for (let i = 0; i < petal.count; i++) {
      const open = settled(share, PETAL_BEATS[i] ?? SCREW_BEATS.petals, SCREW_BEATS.over.petal);
      slide(roll(part.copy(body), Math.PI * 2 * i / petal.count), 0, petal.hinge[0], petal.hinge[1]);
      put(into, first + 3 + i, roll(pitch(part, radians(petal.tucked - (petal.tucked + petal.flare) * open)), radians(petal.lean)), mirrored);
    }
  }
}
