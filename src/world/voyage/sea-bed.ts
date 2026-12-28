import { freshFrame, type VoyagePath } from '../../../sim/mirage/voyage-path.ts';
import { smoothAt, voyageRoom, type Keys } from '../../../sim/mirage/voyage.ts';
import { clamp, lerp, mod, smoothstep } from '../../../sim/math.ts';
import { gradientNoise, ridged, rolling } from '../mirage/field-noise.ts';

const FLOOR: Keys = [[-90, -66], [40, -64.6], [130, -62.9], [250, -62.6], [330, -62.2], [385, -64.4], [440, -70.6], [480, -73]];
const FALL: Keys = [[0, 0], [4, 2.4], [9, 5.2], [22, 11], [46, 18], [80, 24], [130, 30]];
const BESIDE: Keys = [[466, 128], [490, 92], [515, 62], [540, 39], [565, 24.5], [590, 16], [612, 12.4], [640, 10.9], [670, 11.6]];
const BELOW: Keys = [[466, 30], [500, 27], [540, 23], [575, 18], [605, 14.5], [640, 12.6], [670, 13.4]];
const ABOVE: Keys = [[466, 150], [500, 128], [530, 92], [560, 58], [590, 34], [620, 23], [645, 19], [670, 20]];

export const BED = {
  from: -90,
  wide: 138,
  craft: 4,
  dunes: { metres: 47, high: 1.3, calm: [6, 26], least: 0.24 },
  swell: { metres: 11, high: 0.26 },
  mounds: { metres: 41, from: 0.36, high: 21, aside: [15, 60] },
  banks: { left: { from: 26, to: 138, high: 13 }, right: { from: 44, to: 138, high: -9 } },
  lip: { at: 449, eases: 44, wander: 9, metres: 34, fray: 2.6, frayMetres: 6.5, middle: [10, 34] },
  meadow: { metres: 19, from: 0.02, to: 0.24, verge: 1.4 },
  road: { half: 5.2, metres: 71, wander: 3.2, deep: -0.15, drift: { metres: 23, high: 0.5 }, soft: 3 },
  fall: { deep: 130, ledge: 7.1, juts: 2.6, folds: { metres: 19, out: 5.5 } },
} as const;

export const TRENCH = {
  from: 466,
  to: 670,
  shelf: 664,
  unseen: 104,
  square: 2.5,
  folds: { metres: 25, share: 0.26 },
  layers: { metres: 5.1, share: 0.13, most: 2.5, wavy: 3.4 },
  rough: { metres: 6, share: 0.07, most: 1.5 },
  spare: 0.7,
} as const;

export const VENTS = {
  sites: [{ v: 536, angle: 0.42, share: 0.5 }, { v: 551, angle: 2.86, share: 0.44 }, { v: 566, angle: 0.12, share: 0.36 }, { v: 582, angle: 2.62, share: 0.27 }, { v: 599, angle: 0.62, share: 0.2 }, { v: 618, angle: 3.3, share: 0.14 }],
  long: 11, turn: 0.5, sharp: 1.6,
} as const;

const SEED = { broad: 7103, fine: 7127, stone: 7151 } as const;
const RIGHT = Math.PI / 2;

export interface Spot {
  x: number;
  y: number;
  z: number;
}

export const freshSpot = (): Spot => ({ x: 0, y: 0, z: 0 });

export interface SeaBed {
  readonly shelf: number;
  lip(across: number): number;
  roadAt(v: number): number;
  sandOver(v: number, across: number): number;
  stony(v: number, across: number): number;
  meadow(v: number, across: number): number;
  flat(v: number, across: number, into: Spot): Spot;
  floor(v: number, across: number, into: Spot): Spot;
  fall(across: number, down: number, into: Spot): Spot;
  under(x: number, z: number, near: number): number;
  beside(x: number, z: number, near: number): { readonly v: number; readonly across: number };
  radius(v: number, angle: number): number;
  wall(v: number, angle: number, into: Spot): Spot;
}

export const roomAt = (v: number): number => voyageRoom(v) + BED.craft;

export function createSeaBed(path: VoyagePath): SeaBed {
  const broad = gradientNoise(SEED.broad), fine = gradientNoise(SEED.fine), stone = gradientNoise(SEED.stone), rolls = rolling(broad, 3), ridges = ridged(stone, 4), grit = rolling(fine, 3);
  const frame = freshFrame(), spot = freshSpot(), { dunes, swell, mounds, banks, road, fall } = BED;

  const flat = (v: number, across: number, into: Spot): Spot => {
    const { point, forward } = path.frame(v, 'down', frame), size = Math.hypot(forward[0] ?? 0, forward[2] ?? 1) || 1;
    into.x = (point[0] ?? 0) + (forward[2] ?? 1) / size * across;
    into.y = point[1] ?? 0;
    into.z = (point[2] ?? 0) - (forward[0] ?? 0) / size * across;
    return into;
  };

  const roadAt = (v: number): number => broad(v / road.metres, 3.7) * road.wander;

  const sandOver = (v: number, across: number): number => {
    const beside = Math.abs(across - roadAt(v)), drift = grit(v / road.drift.metres, across / road.drift.metres * 1.6 + 9.1) * road.drift.high;
    return road.deep + drift + smoothstep(road.half - 0.9, road.half + road.soft, beside) * road.drift.high;
  };

  const bank = (across: number): number => {
    const { from, to, high } = across > 0 ? banks.left : banks.right, t = clamp((Math.abs(across) - from) / (to - from), 0, 1);
    return high * t * t * (1.6 - 0.6 * t);
  };

  const ridgeAt = (x: number, z: number, aside: number): number => (aside <= mounds.aside[0] ? 0 : Math.max(0, ridges(x / mounds.metres, z / mounds.metres) - mounds.from) * mounds.high * smoothstep(...mounds.aside, aside));

  const stony = (v: number, across: number): number => {
    const { x, z } = flat(v, across, spot);
    return smoothstep(0.25, 2.2, ridgeAt(x, z, Math.abs(across)));
  };

  const meadow = (v: number, across: number): number => {
    const { metres, from, to, verge } = BED.meadow;
    return smoothstep(from, to, rolls(v / metres + 11.7, across / metres + 3.1)) * smoothstep(road.half + verge, road.half + verge + 2, Math.abs(across - roadAt(v))) * (1 - stony(v, across)) * smoothstep(95, 135, v) * (1 - smoothstep(425, 446, v));
  };

  const floor = (v: number, across: number, into: Spot): Spot => {
    flat(v, across, into);
    const { x, z } = into, aside = Math.abs(across), calm = lerp(dunes.least, 1, smoothstep(...dunes.calm, aside)), ridge = ridgeAt(x, z, aside);
    const sand = rolls(x / dunes.metres, z / dunes.metres) * dunes.high * calm + grit(x / swell.metres, z / swell.metres) * swell.high;
    into.y = smoothAt(FLOOR, v) + sand + ridge + bank(across) + (Math.abs(across - roadAt(v)) < road.half + road.soft ? Math.max(0, sandOver(v, across)) : sandOver(v, across));
    return into;
  };

  const lip = (across: number): number => {
    const { at, wander, metres, fray, frayMetres, middle } = BED.lip;
    return at + (broad(across / metres, 41.3) * wander + fine(across / frayMetres, 17.9) * fray) * lerp(0.3, 1, smoothstep(...middle, Math.abs(across)));
  };

  const beside = (x: number, z: number, near: number): { readonly v: number; readonly across: number } => {
    let v = near, across = 0;
    for (let round = 0; round < 7; round++) {
      const { point, forward } = path.frame(v, 'down', frame), dx = x - (point[0] ?? 0), dz = z - (point[2] ?? 0), size = Math.hypot(forward[0] ?? 0, forward[2] ?? 1) || 1;
      across = (dx * (forward[2] ?? 1) - dz * (forward[0] ?? 0)) / size;
      v = clamp(v + (dx * (forward[0] ?? 0) + dz * (forward[2] ?? 1)) / size * 0.8, BED.from, BED.lip.at + 12);
    }
    return { v, across };
  };

  const step = (height: number, sway: number, metres: number, seed: number): number => {
    const at = height / metres + sway, layer = Math.floor(at), part = at - layer, juts = 0.35 + 0.65 * Math.abs(fine(layer * 0.77 + 0.31, seed));
    return juts * (1 - part * 0.75) * smoothstep(0, 0.2, part) - 0.35;
  };

  const fallAt = (across: number, down: number, into: Spot): Spot => {
    const v = lip(across);
    floor(v, across, into);
    const { forward } = path.frame(BED.lip.at, 'down', frame), size = Math.hypot(forward[0] ?? 0, forward[2] ?? 1) || 1, top = into.y, y = top - down;
    const folds = broad(across / fall.folds.metres, down / fall.folds.metres * 0.4 + 5.3) * fall.folds.out * smoothstep(0, 20, down);
    const juts = step(y, fine(across / 13, 2.2) * 0.5, fall.ledge, 5.7) * fall.juts * smoothstep(0, 5, down) + grit(across / 5, y / 5) * 0.8 * smoothstep(0, 3, down);
    const out = smoothAt(FALL, down) + folds + juts;
    into.x += (forward[0] ?? 0) / size * out;
    into.z += (forward[2] ?? 0) / size * out;
    into.y = y;
    return into;
  };

  const place = (v: number, angle: number, reach: number, into: Spot): Spot => {
    const { point, left, up } = path.frame(v, 'down', frame), a = Math.cos(angle) * reach, b = Math.sin(angle) * reach;
    into.x = (point[0] ?? 0) + (left[0] ?? 0) * a + (up[0] ?? 0) * b;
    into.y = (point[1] ?? 0) + (left[1] ?? 0) * a + (up[1] ?? 0) * b;
    into.z = (point[2] ?? 0) + (left[2] ?? 0) * a + (up[2] ?? 0) * b;
    return into;
  };

  const radius = (v: number, angle: number): number => {
    const { square, folds, layers, rough, spare } = TRENCH, c = Math.abs(Math.cos(angle)), s = Math.sin(angle), high = smoothAt(s > 0 ? ABOVE : BELOW, v), wide = smoothAt(BESIDE, v);
    const plain = ((c / wide) ** square + (Math.abs(s) / high) ** square) ** (-1 / square), turn = mod(angle, Math.PI * 2);
    place(v, angle, plain, spot);
    const { x, y, z } = spot, grain = (x + z) * 0.6, across = (x - z) * 0.6;
    const fold = rolls(grain / folds.metres + 3.3, y / folds.metres * 0.55 + across / folds.metres) * folds.share;
    const sway = fine(turn * 1.9 / RIGHT, y / 60) / layers.wavy;
    const layer = step(y, sway, layers.metres, 11.3) * Math.min(layers.most, plain * layers.share);
    const lump = grit(grain / rough.metres, y / rough.metres + across / rough.metres) * Math.min(rough.most, plain * rough.share);
    let spur = 1;
    for (const { v: from, angle: aim, share } of VENTS.sites) {
      const along = (v - from) / VENTS.long, turned = (mod(angle - aim + Math.PI, Math.PI * 2) - Math.PI) / VENTS.turn;
      spur *= 1 - share * Math.exp(-((along * along + turned * turned) ** (VENTS.sharp / 2)));
    }
    return Math.max(roomAt(v) + spare, plain * (1 + fold) * spur - layer + lump);
  };

  return {
    shelf: path.frame(TRENCH.shelf, 'down', freshFrame()).point[1] ?? 0,
    lip, roadAt, sandOver, stony, meadow, flat, floor, radius,
    fall: fallAt, beside,
    under(x, z, near) {
      const { v, across } = beside(x, z, near);
      return floor(v, across, spot).y;
    },
    wall: (v, angle, into) => place(v, angle, radius(v, angle), into),
  };
}
