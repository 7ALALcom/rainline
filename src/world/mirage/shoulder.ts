import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, mod, smoothstep } from '../../../sim/math.ts';
import { COURSE_METRES } from '../../../sim/mirage/course.ts';
import { planRaceLine } from '../../../sim/mirage/race-line.ts';
import type { Track } from '../../../sim/track.ts';
import { glslNumber as n } from './glsl.ts';
import { layeredNoise, SEAWARD, VERGE, vergeHeight } from './ground-plan.ts';
import { extrude, type ProfilePoint } from './place.ts';
import { crestLift } from './roadside-plan.ts';

export interface LooseSpan {
  readonly side: 1 | -1;
  readonly from: number;
  readonly until: number;
  readonly edge: number;
}

export const SHOULDER = {
  name: 'loose-shoulder',
  spans: [
    { side: 1, from: 1884, until: 2282, edge: 7.55 },
    { side: -1, from: 1884, until: 2106, edge: 7.45 },
    { side: 1, from: COURSE_METRES + 196, until: COURSE_METRES + 362, edge: 8.1 },
    { side: -1, from: COURSE_METRES + 196, until: COURSE_METRES + 362, edge: 7.45 },
  ] as readonly LooseSpan[],
  step: 1.2,
  grows: 34,
  wanders: [[0.058, 1.5], [0.21, 0.5]],
  clear: 2.3,
  under: 0.7,
  shares: [0, 0.2, 0.4, 0.6, 0.8, 1],
  covers: [11.2, 11.9],
  foot: 12.5,
  grain: 0.4,
  veil: { nearer: 1.3, grows: 16 },
} as const;

const whole = VERGE.from + SHOULDER.grain;

export const looseShare = ({ from, until }: Pick<LooseSpan, 'from' | 'until'>, station: number): number =>
  smoothstep(from, from + SHOULDER.grows, station) * (1 - smoothstep(until - SHOULDER.grows, until, station));

export function shoulderEdge(span: LooseSpan, lineAt: (station: number) => number): (station: number) => number {
  const { wanders, clear } = SHOULDER;
  return (station) => {
    const wander = wanders.reduce((sum, [rate, metres], i) => sum + (layeredNoise(station * rate, span.side * 7.3 + i * 3.1, 2) - 0.5) * metres, 0);
    const edge = Math.max(span.edge + wander, span.side * lineAt(station) + clear);
    return lerp(whole, Math.min(edge, whole), looseShare(span, station));
  };
}

export function groundBeside(side: number, away: number): number {
  if (side > 0) return vergeHeight(away);
  for (let i = SEAWARD.length - 1; i > 0; i--) {
    const [near, low] = SEAWARD[i] ?? [0, 0], [far, high] = SEAWARD[i - 1] ?? [0, 0];
    if (away <= far) return lerp(low, high, Math.max(0, (away - near) / (far - near)));
  }
  return SEAWARD[0][1];
}

export function shoulderStrips(track: Track): THREE.BufferGeometry {
  const line = planRaceLine(track), { step, under, shares, covers, foot } = SHOULDER;
  return mergeGeometries(SHOULDER.spans.map((span) => {
    const { side, from, until } = span, edgeAt = shoulderEdge(span, (station) => line.offsetAt(mod(station, track.length))), across: number[] = [];
    const strip = extrude(track, from, until, step, (station): ProfilePoint[] => {
      const edge = edgeAt(station), start = edge - under, lift = crestLift(station), away = [...shares.map((share) => lerp(start, VERGE.from, share)), ...covers, foot];
      const points = away.map((lateral) => ({ lateral: side * lateral, y: groundBeside(side, lateral) + (lateral < foot ? lift : 0) }));
      if (side < 0) points.reverse();
      across.push(...points.map(({ lateral }) => Math.abs(lateral) + whole - edge));
      return points;
    });
    return strip.setAttribute('aAcross', new THREE.Float32BufferAttribute(across, 1));
  }));
}

const { grows } = SHOULDER.veil;
const within = ({ from, until }: LooseSpan, at: string): string => `smoothstep(${n(from)}, ${n(from + grows)}, ${at}) * (1.0 - smoothstep(${n(until - grows)}, ${n(until)}, ${at}))`;
const beside = (side: LooseSpan['side'], at: string): string => SHOULDER.spans.filter((span) => span.side === side).map((span) => within(span, at)).join(' + ');

export const looseBeside = (across: string, along: string): string => `(${across} > 0.0 ? ${beside(1, along)} : ${beside(-1, along)})`;
