import { clamp, lerp, smoothstep } from '../math.ts';
import { MARK } from './voyage.ts';

export const MOLTEN = {
  lake: { split: MARK.lava[0] + 13, join: MARK.lava[1] - 58, side: 1 },
  iron: { split: MARK.core[0] + 8, join: MARK.core[1] - 36, side: -1 },
  approach: 54, release: 40, spread: 0.38, wide: 5.65, rise: 0.72, switch: [0.26, 0.78],
  lead: 14, trim: 1.25, steering: 3.2, grip: 3.4, ease: 4.4, max: 13, choose: 0.45,
} as const;

export type Fork = typeof MOLTEN.lake | typeof MOLTEN.iron;

const near = (v: number, fork: Fork): boolean => v >= fork.split - MOLTEN.approach && v <= fork.join + MOLTEN.release;
export const forkAt = (v: number): Fork | null => near(v, MOLTEN.lake) ? MOLTEN.lake : near(v, MOLTEN.iron) ? MOLTEN.iron : null;

export function opening(v: number, { split, join }: Fork): number {
  const phase = (v - split) / (join - split);
  return MOLTEN.wide * smoothstep(0, MOLTEN.spread, Math.min(phase, 1 - phase));
}

export function moltenLift(v: number, across: number, fork: Fork): number {
  const phase = (v - fork.split) / (fork.join - fork.split);
  const tilt = 1 - 2 * smoothstep(...MOLTEN.switch, phase);
  return tilt * across * MOLTEN.rise * opening(v, fork) / MOLTEN.wide;
}

export function forkWeight(v: number, { split, join }: Fork): number {
  return smoothstep(split - MOLTEN.approach, split, v) * (1 - smoothstep(join, join + MOLTEN.release, v));
}

export function moltenDrift(v: number, lateral: number, steer: number, speed: number, free: number, fork: Fork): number {
  const { lead, trim, grip, steering, max, choose } = MOLTEN;
  const choice = lateral + steering * steer;
  const side = Math.abs(choice) <= choose ? fork.side : Math.sign(choice);
  const width = opening(v, fork), slope = (opening(v + lead, fork) - width) / lead;
  const change = grip * (side * width + steer * trim - lateral) + speed * side * slope;
  return lerp(free, clamp(change, -max, max), forkWeight(v, fork));
}
