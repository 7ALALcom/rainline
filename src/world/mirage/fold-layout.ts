import * as THREE from 'three';
import { FOLD, foldSection, type FoldSite } from '../../../sim/mirage/fold.ts';
import { frameAlong, type Track, type TrackFrame } from '../../../sim/track.ts';

export const FOLD_LOT = { halfWidth: 5.6, halfDepth: 5, foundation: -1.6, top: 18, gap: 0.06 } as const;

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
const boundary = { ...frame };
const frontages = new Map<number, number>(FOLD.lots.map(({ across, step }) => [across, step]));

function frontage(track: Track, { station, across }: FoldSite, lot: TrackFrame, lateral: number, s: number, c: number): number {
  const step = frontages.get(across);
  if (!step) return 1;
  const { halfWidth, halfDepth, foundation, top, gap } = FOLD_LOT;
  let width: number = halfWidth;
  for (const side of [-1, 1]) {
    const edge = frameAlong(track, station + side * step / 2, boundary);
    const room = side * ((edge.x - lot.x) * edge.tx + (edge.z - lot.z) * edge.tz);
    const bend = side * (lot.nx * edge.tx + lot.nz * edge.tz);
    const corner = bend * (lateral + s * (bend > 0 ? top : foundation)) + Math.abs(bend * c) * halfDepth;
    width = Math.min(width, room - corner - gap);
  }
  return width / halfWidth;
}

export function foldMatrix(track: Track, site: FoldSite, angle = Math.PI, result = new THREE.Matrix4()): THREE.Matrix4 {
  const { station, across, facing } = site;
  const { x, z, tx, tz, nx, nz } = frameAlong(track, station, frame);
  const { lateral, y, tilt } = foldSection(across, angle);
  const s = Math.sin(tilt), c = Math.cos(tilt);
  const along = angle === Math.PI ? facing : facing * frontage(track, site, frame, lateral, s, c);
  return result.set(
    along * tx, s * nx, -facing * c * nx, x + lateral * nx,
    0, c, facing * s, y,
    along * tz, s * nz, -facing * c * nz, z + lateral * nz,
    0, 0, 0, 1,
  );
}
