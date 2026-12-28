export const SKY_SHOT = {
  day: { file: 'mirage/sky/evening.webp', sunAt: 0.6065, gain: 0.62, tint: [1.04, 0.97, 1.02] },
  dusk: { file: 'mirage/sky/sunset.webp', sun: [0.86, 0.2, 0.32], sunAt: 0.6093, gain: 0.7, tint: [1.22, 0.94, 0.78] },
  shoulder: { from: 0.5, reach: 0.74, soft: 2.2, disc: [0.9991, 0.99985], discBright: 5 },
  encodeGain: 4,
  encodeStops: 6.7,
  dayHaze: { near: [0.84, 0.72, 0.64], far: [0.58, 0.61, 0.66], fall: 14, share: 0.4 },
  duskHaze: { near: [1.2, 0.74, 0.48], far: [0.6, 0.43, 0.38], fall: 8, share: 0.7 },
} as const;
