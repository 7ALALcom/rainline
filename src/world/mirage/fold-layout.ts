import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth, type FoldSite } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldCross, foldLength, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';

export const FOLD_LOT = { halfWidth: 5.6, halfDepth: 5, foundation: -1.6, top: 18, gap: 0.14 } as const;
const TERRACE = { sea: { start: 42.4, ease: 0.2 }, land: { start: 81, ease: 4 }, ramp: [0, 39] } as const;

export const foldPresence = (progress: number): number => smoothstep(...FOLD.rise, progress) * (1 - smoothstep(FOLD.release[1], FOLD.sink[0], progress));
export const FOLD_VIEW = {
  declare: 'uniform float uFoldPresence;',
  cutout: 'if (uFoldPresence < 1.0 && shardHash(floor(gl_FragCoord.xy)) >= uFoldPresence) discard;',
} as const;

type Axis = Readonly<{ x: number; y: number; z: number }>;
const dot = (a: Axis, b: Axis): number => a.x * b.x + a.y * b.y + a.z * b.z;

export function foldTerrace(across: number, progress: number): number {
  if (progress >= FOLD.sweep[1]) return 0;
  const { start, ease } = across > 0 ? TERRACE.land : TERRACE.sea;
  const height = across > 0 ? BLOCKS.landRise[1] : BLOCKS.seaRise[1];
  const gap = height - foldCross(foldAt(start), progress).y;
  return Math.abs(gap) >= ease ? Math.max(0, gap) : (gap + ease) ** 2 / (4 * ease);
}

export function foldSideFrame(track: Track, station: number, across: number, progress: number = FOLD.closed, side = across) {
  const frame = foldStreetFrame(track, station, across, progress);
  const terrace = foldTerrace(side, progress) * smoothstep(...TERRACE.ramp, foldLength(station));
  frame.point.y += terrace;
  const width = foldWidth(side, frame.point.y);
  frame.point.y -= foldLift(progress);
  return { ...frame, terrace, width };
}

export function foldStretch(track: Track, { station, across }: FoldSite, span: number, progress: number): number {
  const at = foldLength(station), from = foldSideFrame(track, foldAt(at - span), across, progress).point, to = foldSideFrame(track, foldAt(at + span), across, progress).point;
  return Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) / (2 * span);
}

export function foldMatrix(track: Track, site: FoldSite, progress: number = FOLD.closed, result = new THREE.Matrix4()): THREE.Matrix4 {
  const { station, across, facing, plot } = site;
  const { point, forward, normal, right } = foldSideFrame(track, station, across, progress);
  const x = point.x + BLOCKS.walk * normal.x, y = point.y + BLOCKS.walk * normal.y, z = point.z + BLOCKS.walk * normal.z;
  let fit = 1;
  if (plot) {
    const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;
    for (const direction of [-1, 1]) {
      const edge = foldSideFrame(track, foldAt(plot[direction < 0 ? 0 : 1]), across, progress);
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
  return result;
}
