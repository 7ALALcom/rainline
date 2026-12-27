import { smoothstep } from '../../../sim/math.ts';
import { MARK, VOYAGE } from '../../../sim/mirage/voyage.ts';

export type SeamKind = 'wash' | 'silt' | 'glare' | 'ash' | 'cloud';

export interface Seam {
  readonly kind: SeamKind;
  readonly at: number;
  readonly holds: number;
  readonly before: number;
  readonly after: number;
}

export const SEAMS: readonly Seam[] = [
  { kind: 'silt', at: MARK.bites + 6, holds: 7, before: 26, after: 46 },
  { kind: 'glare', at: VOYAGE.centre, holds: 13, before: 74, after: 84 },
  { kind: 'ash', at: MARK.bursts + 4, holds: 10, before: 34, after: 46 },
  { kind: 'cloud', at: MARK.wings, holds: 20, before: 60, after: 52 },
];

export const WHITEOUT = { kinds: ['glare', 'cloud'] as readonly SeamKind[], from: 0.45 } as const;

export function seamShare({ at, holds, before, after }: Seam, v: number): number {
  const away = v - at;
  return 1 - smoothstep(holds, away < 0 ? before : after, Math.abs(away));
}

export const inWhite = (v: number | null): boolean => v !== null && SEAMS.some((seam) => WHITEOUT.kinds.includes(seam.kind) && seamShare(seam, v) > WHITEOUT.from);
