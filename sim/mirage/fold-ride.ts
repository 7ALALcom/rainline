import { frameAlong, type Track, type TrackFrame } from '../track.ts';
import { FOLD, foldRise } from './fold.ts';

export const CROSSING = {
  height: FOLD.radius * 2 - 0.12,
  bow: 10,
  chord: 0.75,
} as const;

export const onFold = (station: number): boolean => station > FOLD.entry[0] && station < FOLD.exit[1];

export function foldCross(station: number, lateral: number) {
  const lift = foldRise(station);
  const tilt = Math.PI * lift, sine = Math.sin(tilt);
  return { lateral: lateral * Math.cos(tilt) - CROSSING.bow * sine * sine, y: CROSSING.height * lift - lateral * sine, tilt };
}

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

export function foldPoint(track: Track, station: number, lateral: number) {
  const { x, z, nx, nz } = frameAlong(track, station, frame);
  const cross = foldCross(station, lateral);
  return { x: x + nx * cross.lateral, y: cross.y, z: z + nz * cross.lateral };
}

export function foldContact(track: Track, station: number, lateral: number) {
  const { x, z, nx, nz, tx, tz } = frameAlong(track, station, frame);
  const { tilt } = foldCross(station, lateral), c = Math.cos(tilt), s = Math.sin(tilt);
  const point = foldPoint(track, station, lateral);
  const a = foldPoint(track, station - CROSSING.chord, lateral), b = foldPoint(track, station + CROSSING.chord, lateral);
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const across = { x: nx * c, y: -s, z: nz * c };
  const ux = dy * across.z - dz * across.y, uy = dz * across.x - dx * across.z, uz = dx * across.y - dy * across.x;
  const length = Math.hypot(ux, uy, uz);
  const normal = { x: ux / length, y: uy / length, z: uz / length };
  const run = Math.hypot(dx, dy, dz), rate = 2 * CROSSING.chord / run;
  const forward = { x: dx / run, y: dy / run, z: dz / run };
  const right = {
    x: normal.y * forward.z - normal.z * forward.y,
    y: normal.z * forward.x - normal.x * forward.z,
    z: normal.x * forward.y - normal.y * forward.x,
  };
  return { point, across, normal, forward, right, rate, tilt, base: { x: x + nx * lateral, z: z + nz * lateral, nx, nz, tx, tz } };
}

export function foldPatch(track: Track, station: number, lateral: number) {
  if (!onFold(station)) return null;
  const { point, across, normal, forward, rate, base } = foldContact(track, station, lateral);
  const { nx, nz, tx, tz } = base;
  const a = frameAlong(track, station - CROSSING.chord, frame);
  const ax = a.x + a.nx * lateral, az = a.z + a.nz * lateral;
  const b = frameAlong(track, station + CROSSING.chord, frame);
  const span = Math.hypot(b.x + b.nx * lateral - ax, b.z + b.nz * lateral - az);
  const scale = rate * span / (2 * CROSSING.chord);
  const skew = across.x * forward.x + across.y * forward.y + across.z * forward.z;
  const width = Math.sqrt(1 - skew * skew);
  return {
    scale, rate, tx, tz, width, skew,
    wheel(dx: number, dz: number): number {
      const side = (dx * nx + dz * nz) / width;
      const along = (dx * tx + dz * tz - side * skew) * rate;
      const foot = foldPoint(track, station + along, lateral + side);
      return (foot.x - point.x) * normal.x + (foot.y - point.y) * normal.y + (foot.z - point.z) * normal.z;
    },
  };
}
