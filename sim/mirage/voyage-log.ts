import { clamp, lerp, smoothstep } from '../math.ts';
import { orbitRate } from './horizon.ts';
import { MARK, VOYAGE } from './voyage.ts';

type Level = readonly [v: number, metres: number];

const [cave, floor] = MARK.crystals, [lake, crust] = MARK.lava, [melt, solid] = MARK.core;

export const VOYAGE_LOG = {
  levels: [
    [MARK.sinks, 0], [MARK.under, -4], [MARK.reef, -30], [MARK.edge, -38], [MARK.shaft, -230], [cave, -3200], [floor, -6400], [lake, -24000], [crust, -90000], [melt, -2.9e6],
    [VOYAGE.centre, -6.371e6], [solid, -2.9e6], [2300, -90000], [2440, -3200], [MARK.bursts, 0], [MARK.bursts + 40, 1200], [MARK.clouds, 9000], [MARK.space, 408000],
    [MARK.falls, 408000], [MARK.plasma[0], 122000], [MARK.plasma[1], 21000], [MARK.wings, 9000], [MARK.glides, 2600], [4760, 420], [5000, 60], [VOYAGE.metres, 3],
  ],
  shows: [MARK.sinks + 6, VOYAGE.metres - 90],
  sinks: 24,
  orbit: { most: 60, up: [MARK.clouds, MARK.space], down: [MARK.plasma[0], MARK.wings] },
} as const satisfies { readonly levels: readonly Level[]; readonly [name: string]: unknown };

const LEVELS: readonly Level[] = VOYAGE_LOG.levels;

function between(from: number, to: number, share: number): number {
  if (from * to <= 0) return lerp(from, to, share);
  return Math.sign(from) * Math.exp(lerp(Math.log(Math.abs(from)), Math.log(Math.abs(to)), share));
}

export function tripLevel(v: number): number {
  const next = LEVELS.findIndex(([at]) => at > v), before = LEVELS[next < 0 ? LEVELS.length - 1 : Math.max(0, next - 1)], after = LEVELS[Math.max(0, next)];
  if (!before || !after || next <= 0) return before?.[1] ?? 0;
  return between(before[1], after[1], clamp((v - before[0]) / (after[0] - before[0]), 0, 1));
}

export const tripShown = (v: number): boolean => v >= VOYAGE_LOG.shows[0] && v < VOYAGE_LOG.shows[1];

export function orbitShare(v: number): number {
  const { up, down } = VOYAGE_LOG.orbit;
  return smoothstep(...up, v) * (1 - smoothstep(...down, v));
}

export const tripSpeed = (speed: number, v: number): number => speed / orbitRate(v) * VOYAGE_LOG.orbit.most ** orbitShare(v);
