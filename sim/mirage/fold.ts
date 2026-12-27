import { clamp, smoothstep } from '../math.ts';

export const FOLD = {
  guide: 795, from: 828, to: 1031, radius: 36, lower: 710,
  entry: [828, 894], exit: [965, 1031], recover: 1208,
  sweep: [680, 823], close: [823, 873], open: [986, 1036], release: [1045, 1100],
  rise: [555, 620], sink: [1110, 1150], below: 82, openAngle: 0.36, straighten: [0.21, 0.39],
  closed: 920,
} as const;

const { entry, exit } = FOLD;
export const foldPitch = (station: number): number => Math.PI * (
  clamp((station - entry[0]) / (entry[1] - entry[0]), 0, 1) +
  clamp((station - exit[0]) / (exit[1] - exit[0]), 0, 1)
);

export const foldRise = (station: number): number => (1 - Math.cos(foldPitch(station))) * 0.5;
export const foldEnclosure = (station: number): number => smoothstep(...FOLD.sweep, station) * (1 - smoothstep(FOLD.to, FOLD.sink[0], station));
export const foldLift = (station: number): number => -FOLD.below * (1 - smoothstep(...FOLD.rise, station) + smoothstep(...FOLD.sink, station));
export const foldPose = (station: number): number => clamp(station, ...FOLD.rise) + clamp(station, ...FOLD.sweep) + clamp(station, ...FOLD.close) + clamp(station, ...FOLD.open) + clamp(station, ...FOLD.release) + clamp(station, ...FOLD.sink);
