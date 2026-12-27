import { lerp, smoothstep } from '../math.ts';
import { COURSE_METRES } from './course.ts';

export interface LooseSpan {
  readonly side: 1 | -1;
  readonly from: number;
  readonly until: number;
  readonly edge: number;
}

export const LOOSE_GROUND = {
  spans: [
    { side: 1, from: 1884, until: 2282, edge: 5.8 },
    { side: -1, from: 1884, until: 2106, edge: 5.8 },
    { side: 1, from: COURSE_METRES + 196, until: COURSE_METRES + 362, edge: 8.1 },
    { side: -1, from: COURSE_METRES + 196, until: COURSE_METRES + 362, edge: 7.45 },
  ] as readonly LooseSpan[],
  grows: 34,
  verge: 10.95,
  soft: [-0.2, 0.7],
} as const;

export const looseShare = ({ from, until }: Pick<LooseSpan, 'from' | 'until'>, station: number): number =>
  smoothstep(from, from + LOOSE_GROUND.grows, station) * (1 - smoothstep(until - LOOSE_GROUND.grows, until, station));

export function looseUnder(station: number, lateral: number): number {
  const { spans, verge, soft } = LOOSE_GROUND, side = lateral > 0 ? 1 : -1, away = Math.abs(lateral);
  return spans.reduce((most, span) => {
    if (span.side !== side) return most;
    const edge = lerp(verge, span.edge, looseShare(span, span.from > COURSE_METRES ? station + COURSE_METRES : station));
    return Math.max(most, smoothstep(edge + soft[0], edge + soft[1], away));
  }, 0);
}
