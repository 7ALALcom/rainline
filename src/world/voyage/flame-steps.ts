import type { IUniform } from 'three';
import { QUALITY_TIERS } from '../../render/quality.ts';
import { rocketFlameSteps } from '../../render/quality/rocket-flame-steps.ts';

export const flameSteps: IUniform<number> = { value: rocketFlameSteps(QUALITY_TIERS[0]) };
