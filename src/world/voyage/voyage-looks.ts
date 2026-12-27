import type { GradeLook } from '../../render/world-grade.ts';

const PLAIN: GradeLook = { shadows: [1, 1, 1], lights: [1, 1, 1], contrast: 1.12, saturation: 1.05, vibrance: 0.25, bright: [1.3, 0, 0.08], pale: 0, yellow: 0.4, leaves: 0 };

export const SEA_LOOK: GradeLook = { ...PLAIN, shadows: [0.9, 1, 1.05], contrast: 1.16, saturation: 1.1, vibrance: 0.35 };
export const EARTH_LOOK: GradeLook = { ...PLAIN, shadows: [1.02, 0.98, 0.98], lights: [1.03, 0.99, 0.95], contrast: 1.12, yellow: 0 };
export const SPACE_LOOK: GradeLook = { ...PLAIN, contrast: 1.18, saturation: 1.08 };
export const HOME_LOOK: GradeLook = PLAIN;
