import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { voyageRoom } from '../../../sim/mirage/voyage.ts';
import type { GemHabit } from './earth-gems.ts';
import { lumps, roomRadius, ROOMS, roomWall, sowing, type Triple } from './earth-plan.ts';

export type HueName = 'ice' | 'pale' | 'honey';

export interface Hue {
  readonly dark: Triple;
  readonly shine: Triple;
}

export const HUES: Readonly<Record<HueName, Hue>> = {
  ice: { dark: [0.2, 0.07, 0.055], shine: [0.86, 0.95, 1] },
  pale: { dark: [0.06, 0.07, 0.1], shine: [0.98, 0.97, 0.93] },
  honey: { dark: [0.035, 0.24, 0.8], shine: [1, 0.71, 0.38] },
};

export const HABITS: readonly GemHabit[] = [
  { tall: 24, taper: 0.007 }, { tall: 21, taper: 0.009 },
  { tall: 15.5, taper: 0.014 }, { tall: 12.5, taper: 0.018 }, { tall: 8.8, taper: 0.026 }, { tall: 6, taper: 0.034 },
];
export const GIANTS = 2;

export interface Beam {
  readonly v: number;
  readonly angle: number;
  readonly pass: number;
  readonly turn: 1 | -1;
  readonly along: number;
  readonly tall: number;
  readonly thick: number;
  readonly hue: HueName;
}

export const BEAMS: readonly Beam[] = [
  { v: 1026, angle: 2.25, pass: 13, turn: 1, along: 0.55, tall: 15, thick: 0.7, hue: 'ice' },
  { v: 1033, angle: -0.35, pass: 13.2, turn: -1, along: 0.75, tall: 17, thick: 0.8, hue: 'pale' },
  { v: 1046, angle: 1.05, pass: 13.2, turn: -1, along: 0.3, tall: 21, thick: 1.05, hue: 'honey' },
  { v: 1052, angle: -2.55, pass: 13.2, turn: 1, along: -0.25, tall: 20, thick: 0.95, hue: 'ice' },
  { v: 1068, angle: 2.75, pass: 13, turn: 1, along: 0.65, tall: 22, thick: 1, hue: 'pale' },
  { v: 1073, angle: 0.35, pass: 13.2, turn: 1, along: -0.45, tall: 21, thick: 0.95, hue: 'ice' },
  { v: 1090, angle: -1.25, pass: 13, turn: 1, along: 0.5, tall: 20, thick: 0.9, hue: 'honey' },
  { v: 1097, angle: 1.75, pass: 13, turn: 1, along: -0.1, tall: 24, thick: 1.12, hue: 'pale' },
  { v: 1112, angle: 3.55, pass: 13, turn: -1, along: 0.7, tall: 21, thick: 1, hue: 'ice' },
  { v: 1119, angle: -0.45, pass: 13.2, turn: -1, along: -0.3, tall: 20, thick: 0.95, hue: 'pale' },
  { v: 1134, angle: 0.85, pass: 13, turn: 1, along: 0.45, tall: 22, thick: 1.05, hue: 'honey' },
  { v: 1141, angle: 2.6, pass: 13.2, turn: -1, along: -0.2, tall: 21, thick: 1, hue: 'ice' },
  { v: 1156, angle: -2.05, pass: 13, turn: -1, along: 0.6, tall: 20, thick: 0.9, hue: 'pale' },
  { v: 1163, angle: 1.45, pass: 13, turn: -1, along: 0, tall: 24, thick: 1.1, hue: 'ice' },
  { v: 1178, angle: 0.1, pass: 13, turn: 1, along: 0.55, tall: 20, thick: 0.95, hue: 'honey' },
  { v: 1185, angle: 3.15, pass: 13.2, turn: 1, along: -0.35, tall: 20, thick: 0.95, hue: 'pale' },
  { v: 1200, angle: -0.95, pass: 13, turn: 1, along: 0.15, tall: 17, thick: 0.8, hue: 'ice' },
  { v: 1206, angle: 2.05, pass: 13, turn: -1, along: -0.05, tall: 16, thick: 0.8, hue: 'honey' },
];

export const CAVE = {
  seed: 4127,
  craft: 4,
  clear: 12.4,
  seat: 1120,
  sunk: 0.09,
  second: { count: 6, tall: [7, 16], thick: [0.045, 0.062], lean: [0.45, 0.85], out: [0.6, 2.6] },
  blades: { count: 13, tall: [2.2, 7.5], thick: [0.05, 0.08], lean: [0.25, 1], out: [0.8, 4.6] },
  small: { count: 34, tall: [0.4, 2.3], thick: [0.08, 0.13], lean: [0.4, 1.3], out: [0.8, 6.4] },
  gap: { least: 0.35, tall: 0.93, thick: 0.97 },
} as const;

export const DRUSES = { count: 34, from: 8, until: 30, turn: 2.39996, second: 0.34, blades: 0.8, small: 0.9, hues: ['ice', 'pale', 'ice', 'pale', 'honey'] } as const;

export const CRACK = {
  points: [[1204, -0.72], [1210, -0.36], [1215, 0], [1219, 0.36], [1221, 0.74], [1219, 1.1], [1213, 1.42], [1205, 1.66]],
  wide: 7,
  core: 1.5,
  ragged: [0.31, 3.2],
  light: { v: 1210, angle: 0.5, reach: 13.5 },
} as const;

interface Way {
  x: number;
  y: number;
  z: number;
}

export interface Gem extends Way {
  readonly dx: number;
  readonly dy: number;
  readonly dz: number;
  readonly tall: number;
  readonly thick: number;
  readonly spin: number;
  readonly hue: HueName;
  readonly seed: number;
  readonly shape: number;
}

export interface Garden {
  readonly roots: readonly Way[];
  readonly great: readonly Gem[];
  readonly small: readonly Gem[];
}

const { from, to } = ROOMS.crystals;
export const clearAt = (v: number): number => Math.max(voyageRoom(v) + CAVE.craft, v > from + 20 && v < to - 24 ? CAVE.clear : 0);

type Stem = Pick<Gem, 'x' | 'y' | 'z' | 'dx' | 'dy' | 'dz' | 'tall' | 'thick'>;

export function gemGap({ x, y, z, dx, dy, dz, tall, thick }: Stem): { readonly away: number; readonly at: number } {
  const across = dx * dx + dy * dy, along = across > 1e-9 ? clamp(-(x * dx + y * dy) / across, 0, tall) : 0;
  return { away: Math.hypot(x + dx * along, y + dy * along) - thick, at: z + dz * along };
}

export function clearsPath(gem: Stem): boolean {
  const { away, at } = gemGap(gem);
  if (away < Math.max(clearAt(at), clearAt(clamp(at + 5, from, to)), clearAt(clamp(at - 5, from, to)))) return false;
  const { x, y, z, dx, dy, dz, tall, thick } = gem;
  return Math.hypot(x + dx * tall, y + dy * tall) - thick >= clearAt(z + dz * tall) && z + dz * tall < to + 1;
}

const pick = (roll: () => number, [low, high]: readonly [number, number], bias = 1): number => lerp(low, high, roll() ** bias);
const scaled = (x: number, y: number, z: number): Way => {
  const size = Math.hypot(x, y, z) || 1;
  return { x: x / size, y: y / size, z: z / size };
};
const STEP = 2;

function inward(angle: number, v: number): Way {
  const slope = (roomRadius(ROOMS.crystals, Math.min(to - 0.2, v + STEP)) - roomRadius(ROOMS.crystals, v - STEP)) / (STEP * 2);
  return scaled(-Math.cos(angle), -Math.sin(angle), clamp(slope, -4, 4));
}

const standsAt = (v: number, angle: number): Way => {
  const wide = roomWall(ROOMS.crystals, v, angle);
  return { x: Math.cos(angle) * wide, y: Math.sin(angle) * wide, z: v };
};

const shapeFor = (tall: number, thick: number): number => {
  let best = GIANTS, off = Number.POSITIVE_INFINITY;
  HABITS.forEach((habit, i) => {
    const miss = Math.abs(Math.log(tall / thick / habit.tall));
    if (i >= GIANTS && miss < off) [best, off] = [i, miss];
  });
  return best;
};

function grown(roll: () => number, at: Way, way: Way, tall: number, thick: number, hue: HueName, shape = shapeFor(tall, thick)): Gem | null {
  const { gap } = CAVE, sunk = tall * CAVE.sunk + 0.12, seed = roll(), spin = roll() * Math.PI * 2;
  for (let share = 1, fat = 1; share > gap.least; share *= gap.tall, fat *= gap.thick) {
    const gem: Gem = { x: at.x - way.x * sunk, y: at.y - way.y * sunk, z: at.z - way.z * sunk, dx: way.x, dy: way.y, dz: way.z, tall: tall * share + sunk, thick: thick * fat, spin, hue, seed, shape };
    if (clearsPath(gem)) return gem;
  }
  return null;
}

export function beamWay({ angle, pass, thick, turn, along }: Beam, wide: number): Way {
  const bend = Math.asin(clamp((pass + thick) / wide, 0, 0.95)) * turn, c = Math.cos(bend), s = Math.sin(bend), x = -Math.cos(angle), y = -Math.sin(angle);
  return scaled(x * c - y * s, x * s + y * c, along);
}

interface Clump {
  readonly v: number;
  readonly angle: number;
  readonly hue: HueName;
  readonly beam?: Beam;
}

const CLUMPS: readonly Clump[] = [
  ...BEAMS.map((beam) => ({ v: beam.v, angle: beam.angle, hue: beam.hue, beam })),
  ...Array.from({ length: DRUSES.count }, (_, k): Clump => ({ v: lerp(from + DRUSES.from, to - DRUSES.until, (k + 0.5) / DRUSES.count), angle: k * DRUSES.turn, hue: DRUSES.hues[k % DRUSES.hues.length] ?? 'ice' })),
];

interface Crowd {
  readonly count: number;
  readonly tall: readonly [number, number];
  readonly thick: readonly [number, number];
  readonly lean: readonly [number, number];
  readonly out: readonly [number, number];
}

export function* plantCave(share: number): Generator<void, Garden> {
  const roll = sowing(CAVE.seed), roots: Way[] = [], great: Gem[] = [], little: Gem[] = [];
  for (const [i, { v, angle, hue, beam }] of CLUMPS.entries()) {
    const root = standsAt(v, angle), wide = Math.hypot(root.x, root.y), main = beam && grown(roll, root, beamWay(beam, wide), beam.tall, beam.thick, hue, i % GIANTS);
    roots.push(root);
    if (main) great.push(main);
    const crowd = ({ count, tall, thick, lean, out }: Crowd, into: Gem[], amount: number): void => {
      for (let k = 0; k < count * amount; k++) {
        const far = Math.sqrt((k + roll()) / count), reach = lerp(out[0], out[1], far), turn = k * 2.39996 + i + roll() * 0.9, there = clamp(v + Math.sin(turn) * reach, from + 2, to - 1), around = angle + Math.cos(turn) * reach / wide;
        const at = standsAt(there, around), up = inward(around, there), away = scaled(at.x - root.x, at.y - root.y, at.z - root.z), tilt = pick(roll, lean), long = pick(roll, tall, 1.4) * lerp(1.15, 0.65, far);
        const gem = grown(roll, at, scaled(up.x + away.x * tilt + (roll() - 0.5) * 0.4, up.y + away.y * tilt + (roll() - 0.5) * 0.4, up.z + away.z * tilt + (roll() - 0.5) * 0.4), long, long * pick(roll, thick), hue);
        if (gem) into.push(gem);
      }
    };
    crowd(CAVE.second, great, beam ? 1 : DRUSES.second);
    crowd(CAVE.blades, great, beam ? 1 : DRUSES.blades);
    yield;
    crowd(CAVE.small, little, beam ? share : share * DRUSES.small);
    yield;
  }
  return { roots, great, small: little };
}

const TRAIL = CRACK.points.map(([v, angle]) => standsAt(v, angle));

export function crackNear(x: number, y: number, z: number): number {
  let least = Number.POSITIVE_INFINITY;
  for (let i = 1; i < TRAIL.length; i++) {
    const a = TRAIL[i - 1], b = TRAIL[i];
    if (!a || !b) continue;
    const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z, along = clamp(((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1);
    least = Math.min(least, Math.hypot(a.x + ux * along - x, a.y + uy * along - y, a.z + uz * along - z));
  }
  return least;
}

export const CRUST = { near: 1.5, far: 7.5 } as const;

export function wallTold(x: number, y: number, z: number, roots: readonly Way[], into: [number, number, number]): void {
  let near = Number.POSITIVE_INFINITY;
  for (const root of roots) near = Math.min(near, Math.hypot(root.x - x, root.y - y, root.z - z));
  const [scale, deep] = CRACK.ragged, off = Math.max(0, crackNear(x, y, z) + (lumps(x * scale + 90, y * scale + 90, z * scale) - 0.5) * deep);
  into[0] = 1 - smoothstep(CRUST.near, CRUST.far, near);
  into[1] = 1 - smoothstep(CRACK.core, CRACK.wide, off);
  into[2] = 1 - smoothstep(0, CRACK.core, off);
}

export const crackLight = (): { readonly v: number; readonly across: number; readonly high: number } => {
  const { v, angle, reach } = CRACK.light;
  return { v, across: Math.cos(angle) * reach, high: Math.sin(angle) * reach };
};
