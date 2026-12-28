import { QUALITY_TIERS, tierSetting } from '../quality.ts';

export const auroraSteps = tierSetting<number>([12, 10, 8, 6, 4]);
export const curtainSteps = { value: auroraSteps(QUALITY_TIERS[0]) };
