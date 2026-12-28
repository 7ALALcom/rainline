import { QUALITY_TIERS, tierSetting } from '../quality.ts';

export const stellarDetail = tierSetting<number>([1, 0.85, 0.65, 0.45, 0.25]);
export const starDensity = { value: stellarDetail(QUALITY_TIERS[0]) };
