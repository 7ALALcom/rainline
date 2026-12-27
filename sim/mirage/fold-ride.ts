import { clamp, smoothstep } from '../math.ts';
import { frameAlong, sampleAt, type Track, type TrackFrame } from '../track.ts';
import { FOLD } from './fold.ts';

const { radius, lower, entry, exit, recover } = FOLD;
const arc = Math.PI * radius, roof = entry[0] - lower;
const firstRate = arc / (entry[1] - entry[0]), topRate = roof / (exit[0] - entry[1]), lastRate = arc / (exit[1] - exit[0]);
export const CROSSING = { height: radius * 2, chord: 0.12, sightings: 7, arc, roof, length: 2 * arc + roof } as const;

export const onFold = (station: number): boolean => station > entry[0] && station < exit[1];
export const onCrossing = (station: number): boolean => station > FOLD.guide && station < recover;

export function foldLength(station: number): number {
  if (station < entry[1]) return (station - entry[0]) * firstRate;
  if (station < exit[0]) return arc + (station - entry[1]) * topRate;
  return arc + roof + (station - exit[0]) * lastRate;
}

export function foldAt(length: number): number {
  if (length < arc) return entry[0] + length / firstRate;
  if (length < arc + roof) return entry[1] + (length - arc) / topRate;
  return exit[0] + (length - arc - roof) / lastRate;
}

export function travelOnRoad(distance: number, lap: number): number {
  const laps = Math.floor(distance / lap), station = distance - laps * lap;
  const offset = entry[0] - lower + CROSSING.length;
  const road = station < entry[0] ? station : station < exit[1] ? entry[0] + foldLength(station) : lowerStation(station) + offset;
  return laps * (lap + offset) + road;
}

export function lowerStation(station: number): number {
  if (station < exit[1] || station >= recover) return station;
  return station - (exit[1] - lower) * (1 - smoothstep(exit[1], recover, station));
}

function opening(length: number, fraction: number, sign: number) {
  const tilt = sign > 0 ? fraction : FOLD.openAngle + (1 - FOLD.openAngle) * fraction;
  const turn = Math.min(length / radius, Math.PI * tilt);
  const tail = length - radius * turn;
  return {
    along: (sign > 0 ? entry[0] : lower) + sign * (radius * Math.sin(turn) + tail * Math.cos(turn)),
    y: radius * (1 - Math.cos(turn)) + tail * Math.sin(turn),
    pitch: sign > 0 ? turn : 2 * Math.PI - turn,
  };
}

function overhang(length: number, share: number, sign: number) {
  const flat = arc * (1 - share), bend = Math.max(0, length - flat) / radius;
  return {
    along: (sign > 0 ? entry[0] : lower) + sign * (Math.min(length, flat) + radius * Math.sin(bend)),
    y: radius * (1 + Math.cos(bend)),
    pitch: Math.PI - sign * bend,
  };
}

export function foldCross(station: number, progress: number = FOLD.closed) {
  const length = foldLength(station);
  if (progress < FOLD.sweep[1]) return opening(length, smoothstep(...FOLD.sweep, progress), 1);
  if (progress > FOLD.release[0]) return opening(CROSSING.length - length, 1 - smoothstep(...FOLD.release, progress), -1);
  if (station < entry[1]) return overhang(arc - length, 1 - smoothstep(...FOLD.open, progress), 1);
  if (station > exit[0]) return overhang(length - arc - roof, smoothstep(...FOLD.close, progress), -1);
  return { along: entry[0] - (length - arc), y: CROSSING.height, pitch: Math.PI };
}

const frame: TrackFrame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };

function street(track: Track, along: number, pitch: number) {
  const tail = along > entry[0] + radius ? CROSSING.length * (1 - smoothstep(...FOLD.straighten, pitch / Math.PI)) : 0;
  const road = clamp(along, lower - radius, entry[0] + radius + tail);
  const at = frameAlong(track, road, frame);
  at.x += (along - road) * at.tx;
  at.z += (along - road) * at.tz;
  return at;
}

export function foldStreetFrame(track: Track, station: number, lateral: number, progress: number = FOLD.closed) {
  const { along, y, pitch } = foldCross(station, progress);
  const { x, z, nx, nz, tx, tz } = street(track, along, pitch), c = Math.cos(pitch), s = Math.sin(pitch);
  return {
    point: { x: x + nx * lateral, y, z: z + nz * lateral },
    right: { x: nx, y: 0, z: nz },
    forward: { x: tx * c, y: s, z: tz * c },
    normal: { x: -tx * s, y: c, z: -tz * s },
  };
}

export function foldPoint(track: Track, station: number, lateral: number) {
  if (onFold(station)) return foldStreetFrame(track, station, lateral).point;
  const { x, z, nx, nz } = frameAlong(track, lowerStation(station), frame);
  return { x: x + nx * lateral, y: 0, z: z + nz * lateral };
}

function circuitFrame(track: Track, station: number, lateral: number) {
  const { x, z, nx, nz, tx, tz } = frameAlong(track, station, frame);
  return { x: x + nx * lateral, z: z + nz * lateral, nx, nz, tx, tz };
}

export function foldContact(track: Track, station: number, lateral: number) {
  const base = circuitFrame(track, station, lateral);
  const bend = onFold(station), { pitch, along } = bend ? foldCross(station) : { pitch: 0, along: lowerStation(station) };
  const axis = frameAlong(track, along, frame);
  const across = { x: axis.nx, y: 0, z: axis.nz };
  const point = foldPoint(track, station, lateral);
  const a = foldPoint(track, station - CROSSING.chord, lateral), b = foldPoint(track, station + CROSSING.chord, lateral);
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const ux = dy * across.z, uy = dz * across.x - dx * across.z, uz = -dy * across.x;
  const length = Math.hypot(ux, uy, uz);
  const normal = { x: ux / length, y: uy / length, z: uz / length };
  const run = Math.hypot(dx, dy, dz), rate = 2 * CROSSING.chord / run;
  const forward = { x: dx / run, y: dy / run, z: dz / run };
  const right = {
    x: normal.y * forward.z - normal.z * forward.y,
    y: normal.z * forward.x - normal.x * forward.z,
    z: normal.x * forward.y - normal.y * forward.x,
  };
  return { point, across, normal, forward, right, rate, pitch, base };
}

const curvature = (track: Track, at: number) => sampleAt(track, Math.round(at / track.spacing)).curvature;

export function streetCurvature(track: Track, station: number): number {
  return station > FOLD.guide && station < FOLD.to ? 0 : curvature(track, lowerStation(station));
}

export function foldPatch(track: Track, station: number, lateral: number) {
  if (!onCrossing(station)) return null;
  const { point, across, normal, forward, right, rate, base } = foldContact(track, station, lateral);
  const { nx, nz, tx, tz } = base;
  const a = circuitFrame(track, station - CROSSING.chord, lateral);
  const b = circuitFrame(track, station + CROSSING.chord, lateral);
  const circuitSpan = Math.hypot(b.x - a.x, b.z - a.z);
  const streetSpan = 2 * CROSSING.chord / rate;
  const scale = circuitSpan / streetSpan;
  const skew = across.x * forward.x + across.y * forward.y + across.z * forward.z;
  const width = Math.sqrt(1 - skew * skew);
  const turn = streetCurvature(track, station);
  const circuitTurn = curvature(track, station) * rate;
  const heading = circuitTurn - turn / (1 - turn * lateral);
  return {
    scale, rate, tx, tz, width, skew, heading,
    wheel(dx: number, dz: number): number {
      const side = (dx * nx + dz * nz) / width;
      const along = (dx * tx + dz * tz - side * skew) * rate;
      const foot = foldPoint(track, station + along, lateral + side);
      return (foot.x - point.x) * normal.x + (foot.y - point.y) * normal.y + (foot.z - point.z) * normal.z;
    },
    ahead(dx: number, dz: number): number {
      const aside = dx * nx + dz * nz, onward = dx * tx + dz * tz;
      let side = aside, along = onward, height = 0;
      for (let i = 0; i < CROSSING.sightings; i++) {
        const spot = foldPoint(track, station + along * rate, lateral + side), x = spot.x - point.x, y = spot.y - point.y, z = spot.z - point.z;
        height = x * normal.x + y * normal.y + z * normal.z;
        along += onward - (x * forward.x + y * forward.y + z * forward.z);
        side += aside - (x * right.x + y * right.y + z * right.z);
      }
      return height;
    },
  };
}
