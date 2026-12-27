import { clamp, lerp, smoothstep } from '../../sim/math.ts';
import { MARK, VOYAGE } from '../../sim/mirage/voyage.ts';
import { shape } from './svg.ts';

export const TRIP_GLOBE = {
  half: 80,
  earth: 54,
  mantle: 41,
  core: 17,
  orbit: 71,
  shallow: 3,
  points: 120,
  mark: 6,
  redrawFrom: 0.0004,
} as const;

export interface GlobePoint {
  readonly x: number;
  readonly y: number;
}

export interface TripGlobe {
  readonly element: SVGSVGElement;
  update(v: number): void;
}

export function globePoint(v: number): GlobePoint {
  const { earth, orbit, shallow } = TRIP_GLOBE;
  if (v < MARK.shaft) return { x: 0, y: -earth + shallow * smoothstep(MARK.sinks, MARK.shaft, v) };
  if (v < MARK.bursts) return { x: 0, y: lerp(-earth + shallow, earth, (v - MARK.shaft) / (MARK.bursts - MARK.shaft)) };
  const away = smoothstep(MARK.bursts, MARK.space, v) * (1 - smoothstep(MARK.falls, VOYAGE.metres, v)), angle = Math.PI * smoothstep(MARK.bursts, VOYAGE.metres, v), radius = lerp(earth, orbit, away);
  return { x: Math.sin(angle) * radius, y: Math.cos(angle) * radius };
}

interface GlobeLine {
  readonly path: string;
  shareAt(v: number): number;
}

export function globeLine(): GlobeLine {
  const { points } = TRIP_GLOBE, places = Array.from({ length: points + 1 }, (_, i) => globePoint(VOYAGE.metres * i / points)), lengths = [0];
  places.forEach((place, i) => {
    const before = places[i - 1];
    if (before) lengths.push((lengths[i - 1] ?? 0) + Math.hypot(place.x - before.x, place.y - before.y));
  });
  const whole = lengths[points] ?? 1;
  return {
    path: places.map(({ x, y }, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)} ${y.toFixed(2)}`).join(''),
    shareAt(v) {
      const at = clamp(v / VOYAGE.metres, 0, 1) * points, from = Math.min(points - 1, Math.floor(at)), a = lengths[from] ?? 0, b = lengths[from + 1] ?? whole;
      return lerp(a, b, at - from) / whole;
    },
  };
}

export function createTripGlobe(): TripGlobe {
  const { half, earth, mantle, core, mark: size, redrawFrom } = TRIP_GLOBE, line = globeLine();
  const element = shape('svg', { class: 'trip-globe', viewBox: `${-half} ${-half} ${half * 2} ${half * 2}`, 'aria-hidden': 'true' });
  const done = shape('path', { class: 'done', d: line.path, pathLength: 1, 'stroke-dasharray': '0 1' }), mark = shape('circle', { class: 'mark', r: size, cx: 0, cy: -earth });
  element.append(shape('circle', { class: 'earth', r: earth }), shape('circle', { class: 'mantle', r: mantle }), shape('circle', { class: 'core', r: core }), shape('path', { class: 'under', d: line.path }), shape('path', { class: 'whole', d: line.path }), done, mark);
  let drawn = -1;
  return {
    element,
    update(v) {
      const share = line.shareAt(v);
      if (Math.abs(share - drawn) < redrawFrom) return;
      drawn = share;
      const { x, y } = globePoint(v);
      done.setAttribute('stroke-dasharray', `${share.toFixed(4)} 1`);
      mark.setAttribute('cx', x.toFixed(2));
      mark.setAttribute('cy', y.toFixed(2));
    },
  };
}
