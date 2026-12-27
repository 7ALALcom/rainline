export type Spot = readonly [number, number, number];
export type Place = readonly [number, number];

export const KIT_FINISHES = ['steel', 'dark', 'bronze', 'yellow', 'carbide', 'chrome', 'copper', 'bell', 'paint', 'ember'] as const;
export type KitFinish = (typeof KIT_FINISHES)[number];

export const SCREWS = {
  hinge: [1.262, 0.56, -2.285],
  duct: { back: 0.14, up: 0.32, lift: 0.17, radius: 0.275, bore: 0.24, length: 0.22 },
  petal: { count: 12, hinge: [0.262, 0.106], long: 0.15, thick: 0.007, tucked: 4, flare: 36, lean: 7 },
  blade: { count: 5, hub: 0.06, reach: 0.23, chord: [0.09, 0.165, 0.09], pitch: [58, 24], skew: 26, thick: [0.02, 0.005] },
  column: { x: 0.07, radius: 0.02, sleeve: 0.034, long: 0.31, high: 0.16 },
} as const;

export const HEAD = {
  axis: 0.6,
  docked: 3.3,
  drum: { radius: 0.46, cavity: 0.37, deep: 0.17, long: 0.28 },
  rotor: { from: 0.285, to: 0.44, radius: 0.33 },
  cone: { radius: 0.49, tall: 0.42, count: 3, pitch: 0.165, stack: 0.47, behind: 0.1 },
  leg: { hinge: [0.42, 0.38], stage: 0.44, stages: 3, out: [1.76, 0.5], tilt: -20, reaches: 0.16, clears: 0.66, wide: [0.27, 0.234, 0.2, 0.168], deep: [0.2, 0.17, 0.143, 0.118] },
  wing: { count: 8, hinge: [0.462, -0.024], long: 0.265, wide: 0.23, thick: 0.036, tucked: -177, open: 13, lean: [16, 4] },
  gauge: { from: 0.2, out: 1.14, z: 0.365, long: 0.62, disc: 0.2, lift: 0.07, tilt: 40 },
  pilot: { from: 0.44, to: 0.86, radius: 0.17 },
  upper: { foot: [0.4, 0.71, 2.27], lug: [0.33, 0.33, 0.12], barrel: 0.56, middle: 0.52, rod: 0.55 },
  lower: { foot: [0.58, 0.3, 1.53], lug: [0.33, -0.3, 0.09], slides: 0.45, barrel: 0.52, middle: 0.56, rod: 0.56, tucked: 0.5 },
  path: [[0.41, 1.1, -11.6], [0.98, 1.16, -11], [1.52, 1.45, -7], [1.66, 2.36, 0], [1.24, 3.2, 3], [0.6, 3.44, 0]],
} as const;

export const ROCKETS = {
  hinge: [0.585, 1.075, -1.6],
  gimbal: [0.035, 0.105, -0.5],
  sinks: 0.8,
  flips: 164,
  chamber: { radius: 0.13, from: -0.1, to: -0.28 },
  throat: { radius: 0.075, z: -0.42 },
  bell: { ends: -0.82, tubes: 44, proud: 0.008, swells: 0.62 },
  skirt: { radius: 0.36, starts: -0.76, ends: -1.14, slides: 0.3, outside: 0.02 },
  cowl: { radius: 0.235, from: 0.03, to: -0.2 },
} as const;

export interface LidPlan {
  readonly from: readonly string[];
  readonly outline: readonly Place[];
  readonly hinge: readonly [Spot, Spot];
  readonly open: number;
}

export const KIT_LIDS = {
  screwIn: { from: ['HydroAftL'], outline: [[0.985, -1.68], [1.262, -1.68], [1.262, -2.262], [0.985, -2.262]], hinge: [[0.985, 0.585, -1.68], [0.985, 0.515, -2.262]], open: 104 },
  screwOut: { from: ['HydroAftL'], outline: [[1.262, -1.68], [1.56, -1.68], [1.56, -2.262], [1.262, -2.262]], hinge: [[1.545, 0.52, -1.68], [1.515, 0.48, -2.262]], open: -104 },
  headLeaf: { from: ['Foredeck'], outline: [[0, 1.06], [0.572, 1.06], [0.572, 2.2], [0, 2.2]], hinge: [[0.572, 1.0, 1.06], [0.572, 0.768, 2.2]], open: -118 },
  headFlap: { from: ['Foredeck'], outline: [[-0.47, 2.204], [0.47, 2.204], [0.42, 2.36], [-0.42, 2.36]], hinge: [[-0.42, 0.752, 2.36], [0.42, 0.752, 2.36]], open: 150 },
} as const satisfies Readonly<Record<string, LidPlan>>;
