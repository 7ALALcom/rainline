import type { CarState } from '../../sim/car.ts';
import { clamp, damp, smoothstep } from '../../sim/math.ts';
import { stepSpring, type SpringState } from '../ui-spring.ts';

export const SLIDE_SWING = {
  slip: [0.07, 0.3],
  spun: [0.8, 1.35],
  speed: [9, 22],
  gain: 1.3,
  most: 0.46,
  lasts: 10,
  out: { response: 0.55, dampingFraction: 1 },
  back: { response: 0.95, dampingFraction: 1 },
  held: 0.54,
  farther: 1.4,
} as const;

export interface SlideSwing {
  readonly angle: number;
  readonly farther: number;
  step(car: Pick<CarState, 'drifting' | 'slip' | 'speed'>, share: number, dt: number): void;
  aside(reach: number): number;
  reset(): void;
}

export function slideAngle({ drifting, slip, speed }: Pick<CarState, 'drifting' | 'slip' | 'speed'>): number {
  if (!drifting) return 0;
  const { slip: [from, full], spun: [turns, gone], speed: [slow, fast], gain, most } = SLIDE_SWING, sideways = Math.abs(slip);
  return clamp(slip * gain, -most, most) * smoothstep(from, full, sideways) * (1 - smoothstep(turns, gone, sideways)) * smoothstep(slow, fast, speed);
}

export function createSlideSwing(): SlideSwing {
  const swing: SpringState = { x: 0, v: 0 };
  let wanted = 0;
  return {
    get angle() { return swing.x; },
    get farther() { return SLIDE_SWING.farther * Math.abs(swing.x) / SLIDE_SWING.most; },
    step(car, share, dt) {
      wanted = damp(wanted, slideAngle(car) * share, SLIDE_SWING.lasts, dt);
      stepSpring(swing, wanted, Math.abs(wanted) > Math.abs(swing.x) ? SLIDE_SWING.out : SLIDE_SWING.back, dt);
    },
    aside: (reach) => -Math.tan(swing.x * SLIDE_SWING.held) * reach,
    reset() { swing.x = swing.v = wanted = 0; },
  };
}
