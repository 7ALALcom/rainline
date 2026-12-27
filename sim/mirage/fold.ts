import type { CarInput } from '../car.ts';
import { smoothstep } from '../math.ts';

const RADIUS = 22, ARC = Math.PI * RADIUS, BLOCK = 93.75;

export const FOLD = {
  from: 845, to: 1220,
  hinge: -24, radius: RADIUS, width: ARC + 53,
  entry: [878, 988], exit: [1084, 1208],
  sweep: [740, 866], release: [1104, 1230], lag: 84,
  upright: Math.PI * 0.52,
  rise: [704, 796], sink: [1314, 1406], below: 106,
  streets: [15, 53, ARC + 24],
  boulevard: { offset: 15.4, edge: 14.4 },
  lots: [
    { across: ARC / 2, step: 19, facing: 1 },
    { across: ARC + 0.5, step: 15, facing: 1 },
    { across: ARC + 46, step: 13, facing: -1 },
  ],
  crossing: BLOCK, gap: 10.5,
  lamp: { step: BLOCK / 4, offset: 6.6, height: 5, reach: 1 },
} as const;

export interface FoldSite {
  readonly station: number;
  readonly across: number;
  readonly facing: number;
}

export const foldRise = (station: number): number => smoothstep(...FOLD.entry, station) * (1 - smoothstep(...FOLD.exit, station));
export const foldRoll = (station: number): number => Math.PI * foldRise(station);

export function foldSteering() {
  let held = false, reversed = false;
  return {
    reset(): void { held = reversed = false; },
    read(input: CarInput, angle: number): CarInput {
      if (!held || angle === 0 || angle >= 2 * Math.PI) reversed = Math.cos(angle) < 0;
      held = input.steer !== 0;
      return reversed && held ? { ...input, steer: -input.steer } : input;
    },
  };
}

export function foldAngle(station: number, at: number): number {
  const delay = FOLD.lag * (at - FOLD.from) / (FOLD.to - FOLD.from);
  const phase = smoothstep(...FOLD.sweep, station - delay) * (1 - smoothstep(...FOLD.release, station - delay));
  return FOLD.upright + (Math.PI - FOLD.upright) * phase;
}

export function foldLift(station: number): number {
  return -FOLD.below * (1 - smoothstep(...FOLD.rise, station) + smoothstep(...FOLD.sink, station));
}

export function foldSection(across: number, angle = Math.PI) {
  const tilt = Math.max(0, Math.min(across / FOLD.radius, angle)), flat = across - FOLD.radius * tilt;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  return { lateral: FOLD.hinge - FOLD.radius * s - flat * c, y: FOLD.radius * (1 - c) + flat * s, tilt };
}

export function foldLots(): FoldSite[] {
  const { from, to, lots, crossing, gap } = FOLD;
  const sites: FoldSite[] = [];
  for (const { across, facing, step } of lots) {
    for (let block = from; block < to; block += crossing) {
      const count = Math.floor((crossing - gap * 2) / step) + 1;
      const first = block + (crossing - (count - 1) * step) / 2;
      for (let i = 0; i < count; i++) sites.push({ station: first + i * step, across, facing });
    }
  }
  return sites;
}

export function foldLamps(): FoldSite[] {
  const { from, to, lamp, streets } = FOLD, sites: FoldSite[] = [];
  for (const street of streets) {
    const offset = street === streets[2] ? FOLD.boulevard.offset : lamp.offset;
    for (let station: number = from + lamp.step / 2; station < to; station += lamp.step) {
      for (const facing of [-1, 1]) sites.push({ station, across: street - offset * facing, facing });
    }
  }
  return sites;
}
