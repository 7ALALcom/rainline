import * as THREE from 'three';
import { clamp, smoothstep } from '../../../sim/math.ts';
import { MARK } from '../../../sim/mirage/voyage.ts';
import { ease, MATRIX, ownShare, settled } from '../craft-pose.ts';
import { ROCKETS } from './kit-plan.ts';
import { pitch, put, radians, slide, swing, type KitNode } from './kit-rig.ts';

export const ROCKET_BEATS = {
  rise: [0.02, 0.14], flip: [0.12, 0.36], skirt: [0.34, 0.54], checks: [0.5, 0.74], burn: [0.74, 1],
  over: { flip: 0.015, skirt: 0.03 },
} as const;

export const GIMBAL = { steer: 7, climb: 6, check: 5 } as const;
export const VACUUM = { thins: [MARK.clouds - 40, MARK.space], returns: [MARK.falls + 20, MARK.plasma[1]], left: 0.4 } as const;

const { hinge, gimbal, sinks, flips, skirt } = ROCKETS, SIDES = [1, -1] as const, PARTS = ['RocketFoot', 'RocketArm', 'Rocket', 'RocketSkirt'] as const;

export const ROCKET_NODES: readonly KitNode[] = SIDES.flatMap((side) => PARTS.map((part) => ({ name: `${part}${side > 0 ? 'L' : 'R'}`, part, mirrored: side < 0 })));

export interface KitTrim {
  steer: number;
  climb: number;
}

const foot = new THREE.Matrix4(), part = new THREE.Matrix4();

export const rocketBurn = (share: number): number => ease(share, ROCKET_BEATS.burn);

export function vacuumAt(v: number): number {
  const { thins, returns, left } = VACUUM;
  return smoothstep(...thins, v) * (1 - (1 - left) * smoothstep(...returns, v));
}

export function poseRockets(share: number, { steer, climb }: KitTrim, into: Float32Array, mouths: Float32Array): void {
  for (let side = 0; side < SIDES.length; side++) {
    const hand = SIDES[side] ?? 1, own = ownShare(share, hand), first = side * PARTS.length, mirrored = hand < 0, { over, rise, flip, checks } = ROCKET_BEATS;
    if (own <= 0) {
      into.fill(0, first * MATRIX, (first + PARTS.length) * MATRIX);
      mouths.fill(0, side * MATRIX, (side + 1) * MATRIX);
      continue;
    }
    const check = clamp((own - checks[0]) / (checks[1] - checks[0]), 0, 1), wide = GIMBAL.check * Math.sin(Math.PI * check), aims = ease(own, checks), turn = Math.PI * 2 * check;
    foot.makeTranslation(hinge[0], hinge[1] - sinks * (1 - ease(own, rise)), hinge[2]);
    put(into, first, foot, mirrored);
    pitch(part.copy(foot), radians(flips) * (1 - settled(own, flip, over.flip)));
    put(into, first + 1, part, mirrored);
    slide(part, gimbal[0], gimbal[1], gimbal[2]);
    pitch(part, radians(wide * Math.sin(turn) + GIMBAL.climb * climb * aims));
    swing(part, radians(wide * (1 - Math.cos(turn)) / 2 + GIMBAL.steer * steer * aims * hand));
    put(into, first + 2, part, mirrored);
    slide(part, 0, 0, skirt.slides * (1 - settled(own, ROCKET_BEATS.skirt, over.skirt)));
    put(into, first + 3, part, mirrored);
    put(mouths, side, slide(part, 0, 0, skirt.ends), mirrored);
  }
}
