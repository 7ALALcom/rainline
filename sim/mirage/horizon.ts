import { clamp, lerp, smoothstep } from '../math.ts';

export const HORIZON = {
  arrives: 3490, station: 3630, crossing: 3740, window: 3850, clears: 3900, leaves: 4100,
  coast: 0.42, throat: 0.28,
  split: 3744, wide: 3796, fold: 3810, join: 3870, radius: 6.9, rise: 0.59,
  approach: 3660, centered: 3736, release: 3908, grip: 3.6, steering: 2.1, limit: 17,
  turn: 0.027, nose: 8, deadZone: 0.46,
} as const;

export function orbitRate(v: number): number {
  const { arrives, station, crossing, window, clears, leaves, coast, throat } = HORIZON;
  if (v <= arrives || v >= leaves) return 1;
  return 1 - (1 - coast) * smoothstep(arrives, station, v) - (coast - throat) * smoothstep(station, crossing, v)
    + (coast - throat) * smoothstep(window, clears, v) + (1 - coast) * smoothstep(clears, leaves, v);
}

export function streamWidth(v: number): number {
  const { split, wide, fold, join, radius } = HORIZON;
  return radius * smoothstep(split, wide, v) * (1 - smoothstep(fold, join, v));
}

export function streamLift(v: number, across: number): number {
  const { centered, wide, join, rise } = HORIZON;
  return across * rise * smoothstep(centered, wide, v) * (1 - smoothstep(wide, join, v));
}

export function streamDrift(v: number, across: number, steer: number, speed: number, free: number): number {
  const { approach, centered, split, release, join, deadZone, steering, grip, limit, nose } = HORIZON;
  if (v <= approach || v >= release) return free;
  const strength = smoothstep(approach, centered, v) * (1 - smoothstep(join, release, v));
  const side = across + steer * steering < -deadZone ? -1 : 1;
  const guide = side * streamWidth(v), slope = side * (streamWidth(v + nose) - streamWidth(v)) / nose;
  const trim = steering * steer * (1 + 0.7 * (1 - smoothstep(split, centered + 34, v)));
  const drift = grip * (guide + trim - across) + slope * speed * orbitRate(v);
  return lerp(free, clamp(drift, -limit, limit), strength);
}
