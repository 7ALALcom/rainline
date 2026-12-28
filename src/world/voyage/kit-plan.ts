export const KIT_FINISHES = ['steel', 'dark', 'chrome', 'copper', 'bell', 'paint', 'ember'] as const;
export type KitFinish = (typeof KIT_FINISHES)[number];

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
