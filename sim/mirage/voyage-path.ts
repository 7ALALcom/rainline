import { clamp, lerp, smoothstep } from '../math.ts';
import { frameAlong, type Track, type TrackFrame } from '../track.ts';
import { MARK, smoothAt, VOYAGE, type Keys } from './voyage.ts';

export type Half = 'down' | 'home';

export const HEADING: Readonly<Record<Half, { readonly pitch: Keys; readonly turn: Keys; readonly roll: Keys }>> = {
  down: {
    pitch: [[0, 0], [18, -3], [50, -20], [90, -27], [130, -17], [172, -3], [250, 2], [330, -2], [425, -7], [480, -26], [540, -52], [600, -76], [650, -90], [700, -90], [790, -54], [892, -120], [965, -90], [1240, -90], [1310, -116], [1385, -90], [1720, -90], [1783, -69], [1850, -90], [2200, -90]],
    turn: [[0, 0], [30, 0], [166, -29], [297, 5], [430, -29], [466, -29], [553, -55], [650, -32], [665, -32], [775, -49], [896, -19], [985, -32], [1235, -32], [1370, -15], [1710, -15], [1850, -32], [2200, -32]],
    roll: [[0, 0], [42, 0], [105, -7], [166, 0], [226, 11], [297, 0], [361, -11], [430, 0], [466, 0], [512, -10], [553, 0], [593, 8], [640, 0], [1000, 46], [1240, 46], [1400, 90], [1700, 180], [1900, 180]],
  },
  home: {
    pitch: [[1900, 90], [2220, 90], [2300, 59], [2402, 119], [2495, 90], [2640, 90], [2780, 78], [2900, 56], [3040, 28], [3220, 6], [3400, 0], [3700, -3], [3960, -12], [4140, -33], [4330, -39], [MARK.glides, -25]],
    turn: [[1900, 0], [3000, 0], [3300, 24], [3700, -10], [4100, 0]],
    roll: [[2020, -180], [2220, -180], [2540, 0], [3020, 0], [3960, 360]],
  },
};

export const GLIDE: Keys = [[4430, 294.6], [MARK.glides, 262], [4580, 224], [4690, 155], [4780, 141], [4930, 75], [5000, 48], [5078, 19], [5128, 7.6], [5166, 4.9], [VOYAGE.metres, 5.5], [5224, 7.1]];
export const LOOP = { straight: 584, lineFrom: 1996, pointMetres: 5, first: 180, seek: { radius: [420, 900], rounds: 40 }, settles: [5000, VOYAGE.metres] } as const;
const APPROACH: Readonly<{ across: Keys; bank: Keys }> = {
  across: [[MARK.glides, 0], [4630, 30], [4850, -26], [LOOP.settles[0], 0]],
  bank: [[MARK.glides, 0], [4535, 14], [4630, -23], [4750, 0], [4850, 22], [4968, -12], [LOOP.settles[0], 0]],
};

const FLOATS = 12, RADIANS = Math.PI / 180;

export interface VoyageFrame {
  readonly point: Float64Array;
  readonly left: Float64Array;
  readonly up: Float64Array;
  readonly forward: Float64Array;
}

export const freshFrame = (): VoyageFrame => ({ point: new Float64Array(3), left: new Float64Array(3), up: new Float64Array(3), forward: new Float64Array(3) });
export const halfOf = (v: number): Half => (v < VOYAGE.centre ? 'down' : 'home');
export const voyageAlong = (along: number): number => along - VOYAGE.dives;
export const onVoyage = (along: number): boolean => along >= VOYAGE.dives && along < VOYAGE.dives + VOYAGE.metres;

interface Spot {
  readonly x: number;
  readonly z: number;
}

const blank = (): TrackFrame => ({ x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });

function walk(from: Spot, heading: number, sections: readonly (readonly [metres: number, degrees: number])[], step: number): Spot[] {
  const places: Spot[] = [], whole = sections.reduce((sum, [metres]) => sum + metres, 0), count = Math.round(whole / step), stride = whole / count;
  let { x, z } = from, facing = heading, section = 0, left = sections[0]?.[0] ?? 0;
  for (let i = 0; i <= count; i++) {
    places.push({ x, z });
    let rest = stride;
    while (rest > 0) {
      const [metres, degrees] = sections[section] ?? [stride, 0], part = section < sections.length - 1 ? Math.min(rest, left) : rest, turned = part / metres * degrees * RADIANS;
      x += Math.sin(facing + turned / 2) * part;
      z += Math.cos(facing + turned / 2) * part;
      facing += turned;
      rest -= part;
      left -= part;
      if (left > 0 || section >= sections.length - 1) continue;
      section++;
      left = sections[section]?.[0] ?? 0;
    }
  }
  return places;
}

export function loopPoints(sky: Track): Spot[] {
  const from = frameAlong(sky, VOYAGE.dives, blank()), line = frameAlong(sky, LOOP.lineFrom, blank()), { straight, first, pointMetres, seek } = LOOP;
  const to = { x: line.x - line.tx * straight, z: line.z - line.tz * straight }, heading = Math.atan2(from.tx, from.tz), turn = Math.atan2(line.tx, line.tz) - heading, second = 360 - first + turn / RADIANS;
  const whole = VOYAGE.metres - straight - (VOYAGE.lands - LOOP.lineFrom);
  const run = (radius: number, other: number): Spot[] => {
    const out = radius * first * RADIANS, back = other * second * RADIANS;
    return walk(from, heading, [[out, first], [whole - out - back, 0], [back, second]], pointMetres);
  };
  const miss = (radius: number, other: number): Spot => {
    const end = run(radius, other).at(-1) ?? from;
    return { x: end.x - to.x, z: end.z - to.z };
  };
  let [radius, other]: [number, number] = [(seek.radius[0] + seek.radius[1]) / 2, (seek.radius[0] + seek.radius[1]) / 2];
  for (let round = 0; round < seek.rounds; round++) {
    const here = miss(radius, other), a = miss(radius + 1, other), b = miss(radius, other + 1), ax = a.x - here.x, az = a.z - here.z, bx = b.x - here.x, bz = b.z - here.z, whole = ax * bz - bx * az;
    if (Math.abs(whole) < Number.EPSILON) break;
    radius = clamp(radius - (here.x * bz - bx * here.z) / whole, ...seek.radius);
    other = clamp(other - (ax * here.z - here.x * az) / whole, ...seek.radius);
  }
  const places = run(radius, other), end = places.at(-1) ?? to, last = places.length - 1;
  const loop = places.map(({ x, z }, i) => ({ x: x + (to.x - end.x) * i / last, z: z + (to.z - end.z) * i / last }));
  const count = Math.round(straight / pointMetres);
  for (let i = 1; i < count; i++) loop.push({ x: lerp(to.x, line.x, i / count), z: lerp(to.z, line.z, i / count) });
  return loop;
}

export interface VoyagePath {
  readonly heights: { readonly from: number; readonly to: number };
  floor(v: number): number;
  frame(v: number, half: Half, into: VoyageFrame): VoyageFrame;
}

function write(into: Float64Array, slot: number, x: number, y: number, z: number, heading: number, pitch: number, roll: number): void {
  const at = slot * FLOATS, sh = Math.sin(heading), ch = Math.cos(heading), sp = Math.sin(pitch), cp = Math.cos(pitch), sr = Math.sin(roll), cr = Math.cos(roll);
  const ux = -sh * sp, uy = cp, uz = -ch * sp;
  into.set([x, y, z, ch * cr - ux * sr, -uy * sr, -sh * cr - uz * sr, ux * cr + ch * sr, uy * cr, uz * cr - sh * sr, sh * cp, sp, ch * cp], at);
}

function glideStations(): Float64Array {
  const from = MARK.glides, span = LOOP.settles[0] - from, arc = new Float64Array(span + 1), stations = new Float64Array(span + 1);
  let length = 0;
  for (let i = 1; i <= span; i++) {
    const v = from + i, across = smoothAt(APPROACH.across, v) - smoothAt(APPROACH.across, v - 1), rise = smoothAt(GLIDE, v) - smoothAt(GLIDE, v - 1);
    length += Math.hypot(1, across, rise);
    arc[i] = length;
  }
  let edge = 1;
  for (let i = 0; i <= span; i++) {
    const distance = length * (i / span);
    while (edge < span && (arc[edge] ?? length) < distance) edge++;
    const start = arc[edge - 1] ?? 0;
    stations[i] = from + edge - 1 + (distance - start) / ((arc[edge] ?? length) - start);
  }
  return stations;
}

export function createVoyagePath(flat: Track, water: number): VoyagePath {
  const { metres, centre, past, dives } = VOYAGE, frame = blank(), downSlots = centre + past + 1, homeFrom = centre - past, homeSlots = metres - homeFrom + 1;
  const down = new Float64Array(downSlots * FLOATS), home = new Float64Array(homeSlots * FLOATS), { down: dive, home: back } = HEADING;
  const start = frameAlong(flat, dives, frame), heading = Math.atan2(start.tx, start.tz);
  let { x, z } = start, y: number = water;
  for (let v = 0; v < downSlots; v++) {
    const turn = heading + smoothAt(dive.turn, v) * RADIANS, pitch = smoothAt(dive.pitch, v) * RADIANS;
    write(down, v, x, y, z, turn, pitch, smoothAt(dive.roll, v) * RADIANS);
    x += Math.sin(turn) * Math.cos(pitch);
    y += Math.sin(pitch);
    z += Math.cos(turn) * Math.cos(pitch);
  }
  const stations = glideStations();
  for (let v: number = MARK.glides; v <= metres; v++) {
    const at = stations[v - MARK.glides] ?? v, { x: px, z: pz, tx, tz, nx, nz } = frameAlong(flat, dives + at, frame);
    const across = smoothAt(APPROACH.across, at), drift = smoothAt(APPROACH.across, at + 1) - smoothAt(APPROACH.across, at - 1);
    const slope = smoothAt(GLIDE, at + 1) - smoothAt(GLIDE, at - 1), turn = Math.atan2(tx, tz) + Math.atan2(drift, 2);
    write(home, v - homeFrom, px + nx * across, smoothAt(GLIDE, at), pz + nz * across, turn, Math.atan2(slope, Math.hypot(2, drift)), smoothAt(APPROACH.bank, at) * RADIANS);
  }
  const gate = frameAlong(flat, dives + MARK.glides, frame), course = Math.atan2(gate.tx, gate.tz);
  x = gate.x;
  z = gate.z;
  y = smoothAt(GLIDE, MARK.glides);
  for (let v = MARK.glides - 1; v >= homeFrom; v--) {
    const turn = course + smoothAt(back.turn, v) * RADIANS, pitch = smoothAt(back.pitch, v) * RADIANS;
    x -= Math.sin(turn) * Math.cos(pitch);
    y -= Math.sin(pitch);
    z -= Math.cos(turn) * Math.cos(pitch);
    write(home, v - homeFrom, x, y, z, turn, pitch, smoothAt(back.roll, v) * RADIANS);
  }
  const lands = smoothAt(GLIDE, metres);
  return {
    heights: { from: water, to: lands },
    floor: (v) => lerp(water, lands, smoothstep(...LOOP.settles, v)),
    frame(v, half, into) {
      const table = half === 'down' ? down : home, from = half === 'down' ? 0 : homeFrom, slots = half === 'down' ? downSlots : homeSlots;
      const at = clamp(v - from, 0, slots - 1), slot = Math.min(Math.floor(at), slots - 2), share = at - slot, a = slot * FLOATS, b = a + FLOATS;
      [into.point, into.left, into.up, into.forward].forEach((axis, i) => {
        for (let k = 0; k < 3; k++) axis[k] = lerp(table[a + i * 3 + k] ?? 0, table[b + i * 3 + k] ?? 0, share);
        if (i === 0) return;
        const size = Math.hypot(axis[0] ?? 0, axis[1] ?? 0, axis[2] ?? 0) || 1;
        for (let k = 0; k < 3; k++) axis[k] = (axis[k] ?? 0) / size;
      });
      const over = v - from - at;
      for (let k = 0; k < 3; k++) into.point[k] = (into.point[k] ?? 0) + (into.forward[k] ?? 0) * over;
      return into;
    },
  };
}
