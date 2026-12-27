import * as THREE from 'three';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth, type FoldSite } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldCross, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';

export const FOLD_LOT = { halfWidth: 5.6, halfDepth: 5, foundation: -1.6, top: 18, gap: 0.14, sink: 0.8 } as const;
const RISING = { pavement: [11, 20], sea: [19, 35], land: [46, 72], lampFoot: 0.14, steps: 12, emerge: 11 } as const;

type Axis = Readonly<{ x: number; y: number; z: number }>;
const dot = (a: Axis, b: Axis): number => a.x * b.x + a.y * b.y + a.z * b.z;

export function foldVerge(side: number, y: number, progress: number): number {
  const width = foldWidth(side, y);
  if (progress >= FOLD.sweep[1]) return width;
  const turn = smoothstep(...FOLD.sweep, progress);
  const footway = lerp(BLOCKS.narrow, BLOCKS.pavement, smoothstep(...RISING.pavement, y));
  const [from, to] = side > 0 ? RISING.land : RISING.sea;
  const flare = smoothstep(from, to, y);
  return lerp(lerp(footway, BLOCKS.width, flare), width, smoothstep(...FOLD.straighten, turn));
}

const arrivals = new WeakMap<FoldSite, number>();

function arrives(site: FoldSite): number {
  const known = arrivals.get(site);
  if (known !== undefined) return known;
  const { station, across, plot } = site;
  const edge = Math.abs(across) + (plot ? FOLD_LOT.halfDepth : RISING.lampFoot);
  const span = plot ? FOLD_LOT.halfWidth : RISING.lampFoot;
  let low: number = FOLD.sweep[0], high: number = FOLD.sweep[1];
  for (let i = 0; i < RISING.steps; i++) {
    const mid = (low + high) / 2;
    const { y, pitch } = foldCross(station, mid);
    if (foldVerge(across, y - Math.sin(pitch) * span, mid) < edge) low = mid;
    else high = mid;
  }
  arrivals.set(site, high);
  return high;
}

export function foldScale(site: FoldSite, progress: number): number {
  if (progress < FOLD.sweep[1]) {
    const start = arrives(site);
    return smoothstep(start, start + RISING.emerge, progress);
  }
  const lift = foldLift(progress);
  if (lift === 0) return 1;
  const { across, plot, station } = site;
  const room = foldWidth(across, foldCross(station, progress).y + lift) - Math.abs(across) - (plot ? FOLD_LOT.halfDepth : 0);
  return smoothstep(0, FOLD_LOT.sink, room);
}

export function foldMatrix(track: Track, site: FoldSite, progress: number = FOLD.closed, result = new THREE.Matrix4()): THREE.Matrix4 {
  const { station, across, facing, plot } = site;
  const { point, forward, normal, right } = foldStreetFrame(track, station, across, progress);
  const x = point.x + BLOCKS.walk * normal.x, y = point.y + BLOCKS.walk * normal.y, z = point.z + BLOCKS.walk * normal.z;
  let fit = 1;
  if (plot) {
    const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;
    for (const direction of [-1, 1]) {
      const edge = foldStreetFrame(track, foldAt(plot[direction < 0 ? 0 : 1]), across, progress);
      const span = direction * (dot(edge.point, edge.forward) - dot({ x, y, z }, edge.forward));
      const lean = direction * dot(normal, edge.forward);
      const extent = halfWidth * Math.abs(dot(forward, edge.forward)) + Math.max(top * lean, foundation * lean);
      const room = span - halfDepth * Math.abs(dot(right, edge.forward)) - gap;
      fit = Math.min(fit, room / extent);
    }
  }
  result.set(
    facing * fit * forward.x, fit * normal.x, -facing * right.x, x,
    facing * fit * forward.y, fit * normal.y, -facing * right.y, y,
    facing * fit * forward.z, fit * normal.z, -facing * right.z, z,
    0, 0, 0, 1,
  );
  const scale = foldScale(site, progress);
  if (scale !== 1) result.scale(shrink.setScalar(scale));
  return result;
}

const shrink = new THREE.Vector3();
