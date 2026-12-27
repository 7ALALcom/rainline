import { mod } from '../math.ts';
import type { Track } from '../track.ts';
import type { RoadBody } from '../world/car-contact.ts';
import { hullOfPieces, pieceOf, type CarHull } from '../world/car-hull.ts';
import { foldPatch } from './fold-ride.ts';

const CONTACT = { minimumChange: 0.002 } as const;

export function foldHull(hull: CarHull, yaw: number, tx: number, tz: number, scale: number): CarHull {
  const sin = Math.sin(yaw), cos = Math.cos(yaw);
  const x = tx * cos - tz * sin, z = tx * sin + tz * cos;
  const pieces = hull.pieces.map(({ xs, zs, inner }) => {
    const corners = Array.from(xs, (dx, i): [number, number] => {
      const dz = zs[i] ?? 0, shift = (scale - 1) * (dx * x + dz * z);
      return [dx + shift * x, dz + shift * z];
    });
    const shape = pieceOf(corners);
    shape.inner.set(inner);
    return shape;
  });
  return hullOfPieces(pieces, hull.tall);
}

export function contactHull(track: Track, distance: number, lateral: number, yaw: number, hull: CarHull): CarHull {
  const patch = foldPatch(track, mod(distance, track.length), lateral);
  if (!patch || Math.abs(1 - patch.scale) < CONTACT.minimumChange) return hull;
  return foldHull(hull, yaw, patch.tx, patch.tz, patch.scale);
}

export function fitContact(track: Track, body: RoadBody, distance: number, lateral: number, originals: Map<RoadBody, CarHull>): void {
  const fitted = contactHull(track, distance, lateral, body.yaw, body.hull);
  if (fitted === body.hull) return;
  originals.set(body, body.hull);
  body.hull = fitted;
}
