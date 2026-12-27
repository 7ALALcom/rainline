import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { FOLD, foldLift } from '../../../sim/mirage/fold.ts';
import { BLOCKS, foldWidth, type FoldSite } from '../../../sim/mirage/fold-blocks.ts';
import { foldAt, foldStreetFrame } from '../../../sim/mirage/fold-ride.ts';
import type { Track } from '../../../sim/track.ts';

export const FOLD_LOT = { halfWidth: 5.6, halfDepth: 5, foundation: -1.6, top: 18, gap: 0.14, sink: 0.8 } as const;

type Axis = Readonly<{ x: number; y: number; z: number }>;
const dot = (a: Axis, b: Axis): number => a.x * b.x + a.y * b.y + a.z * b.z;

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
  const lift = foldLift(progress);
  if (lift !== 0) {
    const room = foldWidth(across, point.y + lift) - Math.abs(across) - (plot ? FOLD_LOT.halfDepth : 0);
    result.scale(shrink.setScalar(smoothstep(0, FOLD_LOT.sink, room)));
  }
  return result;
}

const shrink = new THREE.Vector3();
