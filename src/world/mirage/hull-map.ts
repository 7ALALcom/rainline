import { clamp } from '../../../sim/math.ts';
import type { BoatKind, FleetBoat } from './anchorages.ts';

type Station = readonly [along: number, across: number];
export type HullRow = readonly [along: number, water: number, deck: number, sheer: number, rake: number];

export const HULL_MAP = { size: 1024, inset: 1, reach: 15, long: 7.8, margin: 24 } as const;

export const HULLS: Readonly<Record<Exclude<BoatKind, 'fisher'>, readonly HullRow[]>> = {
  yacht: [[-5.4, 1.15, 1.35, 1.06, 0.14], [-4.2, 1.42, 1.58, 1.03, 0], [-2.6, 1.62, 1.74, 1.02, 0], [-0.8, 1.7, 1.8, 1.04, 0], [1, 1.55, 1.7, 1.09, 0], [2.6, 1.2, 1.42, 1.17, 0], [3.9, 0.74, 1.02, 1.26, 0.06], [4.8, 0.36, 0.64, 1.33, 0.18], [5.4, 0.1, 0.3, 1.38, 0.36], [5.7, 0, 0.04, 1.42, 0.55]],
  launch: [[-6.2, 1.75, 1.95, 1.36, 0], [-4, 1.92, 2.1, 1.4, 0], [-1.5, 1.95, 2.15, 1.52, 0], [1, 1.72, 2.08, 1.7, 0], [3, 1.25, 1.8, 1.9, 0.12], [4.5, 0.75, 1.35, 2.06, 0.36], [5.6, 0.3, 0.8, 2.18, 0.72], [6.3, 0, 0.12, 2.25, 1.1]],
  dinghy: [[-1.75, 0.5, 0.6, 0.46, 0], [-0.9, 0.62, 0.74, 0.44, 0], [0, 0.62, 0.76, 0.46, 0], [0.9, 0.42, 0.6, 0.52, 0.05], [1.5, 0.16, 0.3, 0.6, 0.12], [1.8, 0, 0.04, 0.66, 0.2]],
};

const LEAST = 1e-6;
const waterline = (kind: Exclude<BoatKind, 'fisher'>): readonly Station[] => [[HULLS[kind][0]?.[0] ?? 0, 0], ...HULLS[kind].map(([along, water]): Station => [along, water])];

export const OUTLINES: Readonly<Record<BoatKind, readonly Station[]>> = {
  fisher: [[-5.1, 0], [-5.1, 1.04], [-4.5, 1.28], [-3.2, 1.58], [-1.4, 1.71], [0.4, 1.61], [2.04, 1.26], [3.11, 0.74], [3.6, 0.31], [4.04, 0.11], [4.55, 0]],
  yacht: waterline('yacht'),
  launch: waterline('launch'),
  dinghy: waterline('dinghy'),
};

const sidesOf = (outline: readonly Station[]) => outline.slice(1).map(([bz, bx], i) => {
  const [az, ax] = outline[i] ?? [bz, bx], along = bz - az, across = bx - ax;
  return { az, ax, bz, along, across, square: Math.max(along * along + across * across, LEAST) };
});

const SIDES = { fisher: sidesOf(OUTLINES.fisher), yacht: sidesOf(OUTLINES.yacht), launch: sidesOf(OUTLINES.launch), dinghy: sidesOf(OUTLINES.dinghy) } as const;

export function hullAway(across: number, along: number, kind: BoatKind = 'fisher'): number {
  const x = Math.abs(across);
  let nearest = Infinity, within = false;
  for (const side of SIDES[kind]) {
    const share = clamp(((along - side.az) * side.along + (x - side.ax) * side.across) / side.square, 0, 1), dz = along - side.az - side.along * share, dx = x - side.ax - side.across * share;
    nearest = Math.min(nearest, dz * dz + dx * dx);
    if (along >= side.az && along < side.bz && x < side.ax + side.across * (along - side.az) / side.along) within = true;
  }
  return Math.sqrt(nearest) * (within ? -1 : 1);
}

export interface HullMap {
  readonly pixels: Uint8Array<ArrayBuffer>;
  readonly at: readonly [x: number, z: number, half: number];
}

export type Ring = readonly (readonly [x: number, z: number])[];

const spanOf = (values: readonly number[]): readonly [low: number, high: number] => [Math.min(...values), Math.max(...values)];

export function hullMap(fleet: readonly FleetBoat[], walls: readonly Ring[] = []): HullMap {
  const { size, inset, reach, long, margin } = HULL_MAP, pixels = new Uint8Array(size * size).fill(255);
  const [west, east] = spanOf(fleet.map(({ x }) => x)), [south, north] = spanOf(fleet.map(({ z }) => z)), at = [(west + east) / 2, (south + north) / 2, Math.max(east - west, north - south) / 2 + margin] as const, step = at[2] * 2 / size, around = Math.ceil((reach + long) / step);
  const cell = (metres: number, middle: number): number => Math.floor((metres - middle + at[2]) / step), centre = (index: number, middle: number): number => (index + 0.5) * step - at[2] + middle, first = (index: number): number => Math.max(index, 0), last = (index: number): number => Math.min(index, size - 1);
  const mark = (i: number, away: number): void => {
    const value = Math.round(clamp((away + inset) / (reach + inset), 0, 1) * 255);
    if (value < (pixels[i] ?? 255)) pixels[i] = value;
  };
  for (const { x, z, yaw, size: scale, kind } of fleet) {
    const column = cell(x, at[0]), row = cell(z, at[1]), cos = Math.cos(yaw), sin = Math.sin(yaw);
    for (let r = first(row - around); r <= last(row + around); r++) for (let c = first(column - around); c <= last(column + around); c++) {
      const dx = centre(c, at[0]) - x, dz = centre(r, at[1]) - z;
      mark(r * size + c, hullAway((dx * cos - dz * sin) / scale, (dx * sin + dz * cos) / scale, kind) * scale);
    }
  }
  for (const ring of walls) {
    const [left, right] = spanOf(ring.map(([x]) => x)), [low, high] = spanOf(ring.map(([, z]) => z)), from = first(cell(left - reach, at[0])), under = first(cell(low - reach, at[1])), wide = last(cell(right + reach, at[0])) - from + 1, tall = last(cell(high + reach, at[1])) - under + 1;
    if (wide < 1 || tall < 1) continue;
    const far = reach * reach, away = new Float32Array(wide * tall).fill(far), sides = ring.map((to, i) => ({ from: ring[(i + ring.length - 1) % ring.length] ?? to, to }));
    for (const { from: [ax, az], to: [bx, bz] } of sides) {
      const along = bx - ax, across = bz - az, square = Math.max(along * along + across * across, LEAST);
      for (let r = first(cell(Math.min(az, bz) - reach, at[1])); r <= last(cell(Math.max(az, bz) + reach, at[1])); r++) for (let c = first(cell(Math.min(ax, bx) - reach, at[0])); c <= last(cell(Math.max(ax, bx) + reach, at[0])); c++) {
        const dx = centre(c, at[0]) - ax, dz = centre(r, at[1]) - az, share = clamp((dx * along + dz * across) / square, 0, 1), i = (r - under) * wide + c - from;
        away[i] = Math.min(away[i] ?? far, (dx - along * share) ** 2 + (dz - across * share) ** 2);
      }
    }
    for (let r = 0; r < tall; r++) {
      const z = centre(under + r, at[1]), crossed = sides.flatMap(({ from: [ax, az], to: [bx, bz] }) => (az > z !== bz > z ? [ax + (bx - ax) * (z - az) / (bz - az)] : [])).sort((a, b) => a - b);
      for (let c = 0, passed = 0; c < wide; c++) {
        const x = centre(from + c, at[0]), metres = Math.sqrt(away[r * wide + c] ?? far);
        while ((crossed[passed] ?? Infinity) < x) passed++;
        mark((under + r) * size + from + c, passed % 2 === 1 ? -metres : metres);
      }
    }
  }
  return { pixels, at };
}
