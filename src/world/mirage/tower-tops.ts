import { FACADE, LANES } from './facade.ts';
import { STYLE_NAMES, STYLES, type StyleName } from './facade-styles.ts';
import { ROOF_SIGNS } from './roof-signs.ts';
import { footprint, Solid, type Quad, type Triple } from './solid.ts';
import { litFromLedge, shellsOf } from './tower-seats.ts';
import { raiseMass, standAt, type CityPlan, type Raised, type Stand, type TowerKind } from './tower.ts';

export const TOPS = {
  name: 'tower-tops',
  whole: [1000, 1000],
  clear: 3.4,
  under: 2.2,
  same: 0.01,
  slate: [0.13, 0.135, 0.14],
  copper: [0.17, 0.24, 0.2],
  clay: [0.3, 0.17, 0.11],
  head: [0.34, 0.33, 0.31],
  dark: [0.05, 0.05, 0.052],
  coping: 0.6,
  glass: { aside: 0.27, wide: 0.4, deep: 0.6, high: [10, 18], head: [0.16, 0.3, 2.8], wanders: 0.2 },
  slab: { heads: [0.3, 0.15, 0.62], high: [5.4, 9.6], flat: [0.36, 0.52], storeys: [1, 2] },
  grid: { aside: 0.14, wide: 0.6, deep: 0.58, storeys: [3, 5], head: [0.26, 0.3, 3.4], wanders: 0.24 },
  block: { mansard: 0.55, clay: 0.4, slate: 0.75, rise: 4.7, inset: 1.7, over: 0.05, wide: 0.6, deep: 0.58, storeys: [1, 2], aside: 0.12, head: [0.22, 0.26, 2.6], wanders: 0.3 },
  spire: { over: 1.35, tall: 2.7, foot: 6.2, tip: 0.16, copper: 0.5 },
  pier: { wide: 1.15, high: [2.6, 3.6], inset: 0.4 },
  cone: { sides: 16, foot: 6.05, wide: 0.7, tall: [3.6, 6.4], tip: 0.06, needle: [0.34, 5], sunk: 0.3 },
  sign: { near: 20, high: 10 },
  fitting: { size: [0.62, 0.36, 0.44], over: 1.12, arm: [0.14, 0.5, 0.14], tier: 0.6 },
} as const;

export interface TowerTops {
  readonly solid: Solid;
  readonly from: readonly number[];
  readonly share: readonly number[];
  readonly seats: Float32Array<ArrayBuffer>;
}

interface Roof {
  readonly solid: Solid;
  readonly tower: Raised;
  readonly stand: Stand;
  readonly width: number;
  readonly depth: number;
  readonly y: number;
  readonly seed: number;
  readonly style: StyleName;
  readonly colour: Triple;
}

type Spot = readonly [number, number];

const PLAIN: Quad = [0, 0, FACADE.plainTag, 0];
const roll = (seed: number, by: number): number => seed * by - Math.floor(seed * by);
const astray = (seed: number, by: number, reach: number): number => (roll(seed, by) - 0.5) * reach;
const pick = ([from, to]: readonly [number, number], share: number): number => from + (to - from) * share;
const storeysOf = (range: readonly [number, number], share: number): number => Math.round(pick(range, share));
const below = ({ tower, y }: Pick<Roof, 'tower' | 'y'>, over: number): number => tower.tip - y - over - TOPS.under;

function volume({ solid, stand, tower: { site }, width, depth, y, seed }: Roof, [across, forward]: Spot, [wide, deep]: Spot, high: number, style: StyleName, colour: Triple): void {
  const [x, z] = stand.at(across * width, forward * depth), { bay } = STYLES[style], fit = (metres: number, room: number): number => Math.max(bay, Math.floor(Math.min(metres, room - TOPS.clear * 2) / bay) * bay);
  raiseMass(solid, { outline: footprint(x, z, site.yaw, fit(wide * width, width * (1 - Math.abs(across) * 2) + TOPS.clear), fit(deep * depth, depth)), low: y, high: y + high, seed, style, colour, cell: TOPS.whole });
}

function box({ solid, stand, tower: { site }, width, depth }: Roof, [across, forward]: Spot, [wide, deep]: Spot, low: number, high: number, colour: Triple): void {
  const [x, z] = stand.at(across * width, forward * depth);
  solid.box({ x, y: low + high / 2, z, yaw: site.yaw, size: [wide * width, high, deep * depth], tag: PLAIN, colour });
}

function taper(solid: Solid, wide: readonly Spot[], small: readonly Spot[], low: number, high: number, skin: { readonly tag: Quad; readonly colour: Triple }, bay = 1): void {
  wide.forEach((from, i) => {
    const next = (i + 1) % wide.length, to = wide[next] ?? from, above = small[i] ?? from, beyond = small[next] ?? to, long = Math.max(1, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1]) / bay)) * bay, start = i * LANES * bay, lean = Math.hypot(above[0] - from[0], above[1] - from[1]) / Math.SQRT2;
    solid.face([[from[0], low, from[1]], [above[0], high, above[1]], [beyond[0], high, beyond[1]], [to[0], low, to[1]]], [[start, 0], [start + lean, high - low], [start + long - lean, high - low], [start + long, 0]], skin);
  });
  solid.face(small.map(([x, z]): Triple => [x, high, z]).reverse(), small.map(([x, z]): Spot => [x, z]).reverse(), { ...skin, tag: PLAIN });
}

const signed = ({ site: { x, z }, top }: Raised): boolean => ROOF_SIGNS.some(({ right, left, roof }) => Math.hypot((right[0] + left[0]) / 2 - x, (right[1] + left[1]) / 2 - z) < TOPS.sign.near && Math.abs(roof - top) < TOPS.sign.high);

const CROWNS: Readonly<Record<TowerKind, (roof: Roof, plan: CityPlan) => void>> = {
  slant: () => undefined,
  glass: (roof) => {
    const { aside, wide, deep, high, head, wanders } = TOPS.glass, { seed, y, style, colour } = roof, side = roll(seed, 3.1) < 0.5 ? -aside : aside, tall = Math.min(pick(high, roll(seed, 5.3)), below(roof, head[2]));
    volume(roof, [side, 0], [wide, deep], tall, style, colour);
    box(roof, [side, astray(seed, 9.1, wanders)], [head[0], head[1]], y + tall, head[2], TOPS.dark);
  },
  slab: (roof) => {
    const { heads, high, flat, storeys } = TOPS.slab, { seed, colour } = roof;
    for (const side of [-1, 1]) volume(roof, [side * heads[0], 0], [heads[1], heads[2]], pick(high, roll(seed, 7.7 + side)), 'party', colour);
    volume(roof, [0, 0], [flat[0], flat[1]], storeysOf(storeys, roll(seed, 4.9)) * STYLES.homes.storey + TOPS.coping, 'homes', colour);
  },
  grid: (roof) => {
    const { aside, wide, deep, storeys, head, wanders } = TOPS.grid, { seed, y, colour } = roof, side = astray(seed, 3.1, aside), floors = Math.min(storeysOf(storeys, roll(seed, 5.3)), Math.floor(below(roof, head[2]) / STYLES.grid.storey)), high = floors > 0 ? floors * STYLES.grid.storey + TOPS.coping : 0;
    if (high > 0) volume(roof, [side, 0], [wide, deep], high, 'grid', colour);
    box(roof, [side + astray(seed, 8.3, wanders), 0], [head[0], head[1]], y + high, head[2], TOPS.head);
  },
  round: ({ solid, stand, tower: { site }, width, y, seed }) => {
    const { sides, foot, wide, tall, tip, needle, sunk } = TOPS.cone, high = pick(tall, roll(seed, 5.3)), ring = Array.from({ length: sides }, (_, i): Spot => stand.at(Math.cos(i / sides * Math.PI * 2) * width / 2 * wide, Math.sin(i / sides * Math.PI * 2) * width / 2 * wide)).reverse();
    taper(solid, ring, ring.map(([x, z]): Spot => [site.x + (x - site.x) * tip, site.z + (z - site.z) * tip]), y + foot, y + foot + high, { tag: PLAIN, colour: TOPS.copper });
    solid.box({ x: site.x, y: y + foot + high + needle[1] / 2 - sunk, z: site.z, yaw: site.yaw, size: [needle[0], needle[1], needle[0]], tag: PLAIN, colour: TOPS.dark });
  },
  deco: ({ solid, tower, width, depth, y, colour, stand, seed }, plan) => {
    const { over, tall, foot, tip, copper } = TOPS.spire, { wide, high, inset } = TOPS.pier, { site, until } = tower, base = (plan.stone[until.stone - 1]?.size[0] ?? wide) * over;
    taper(solid, footprint(site.x, site.z, site.yaw, base, base), footprint(site.x, site.z, site.yaw, tip, tip), y + foot, y + foot + Math.min(base * tall, below({ tower, y }, foot)), { tag: PLAIN, colour: roll(seed, 6.7) < copper ? TOPS.copper : TOPS.slate });
    for (const [a, b] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
      const [x, z] = stand.at(a * (width / 2 - wide * inset), b * (depth / 2 - wide * inset));
      solid.box({ x, y: y + pick(high, roll(seed, 5.3)) / 2, z, yaw: site.yaw, size: [wide, pick(high, roll(seed, 5.3)), wide], tag: PLAIN, colour });
    }
  },
  block: (roof) => {
    const { mansard, clay, slate, rise, inset, over, wide, deep, storeys, aside, head, wanders } = TOPS.block, { solid, tower, seed, y, colour, width, depth, style } = roof, { site } = tower, index = STYLE_NAMES.indexOf(style);
    if (roll(seed, 3.7) < mansard && !signed(tower)) {
      taper(solid, footprint(site.x, site.z, site.yaw, width + over * 2, depth + over * 2), footprint(site.x, site.z, site.yaw, width - inset * 2, depth - inset * 2), y + TOPS.coping, y + TOPS.coping + rise, { tag: [seed, index, 0, 0], colour: roll(seed, 6.7) < clay ? TOPS.clay : roll(seed, 6.7) < slate ? TOPS.slate : TOPS.copper }, STYLES[style].bay);
      return;
    }
    const high = storeysOf(storeys, roll(seed, 5.3)) * STYLES[style].storey + TOPS.coping;
    volume(roof, [astray(seed, 8.3, aside), 0], [wide, deep], high, style, colour);
    box(roof, [astray(seed, 9.1, wanders), 0], [head[0], head[1]], y + high, head[2], TOPS.head);
  },
};

function fittings(solid: Solid, { site }: Raised, stand: Stand, half: Spot, low: number, bay: number): void {
  const { size, over, arm, tier } = TOPS.fitting, [width, depth] = half;
  for (const [reach, long, turned] of [[depth, width, 0], [width, depth, 1]] as const) for (const side of [-1, 1]) for (let run = bay; run < long * 2 - bay * 0.5; run += bay * 2) {
    const [x, z] = turned ? stand.at(side * (reach + tier), run - long) : stand.at(run - long, side * (reach + tier)), yaw = site.yaw + (turned ? Math.PI / 2 : 0);
    solid.box({ x, y: low + over + size[1] / 2, z, yaw, size, tag: PLAIN, colour: TOPS.dark });
    solid.box({ x, y: low + over - arm[1] / 2, z, yaw, size: arm, tag: PLAIN, colour: TOPS.dark });
  }
}

interface Side {
  readonly way: Triple;
  readonly corners: number[];
}

function sidesOf({ normals, positions }: Solid, first: number, until: number, above: number): Side[] {
  const sides: Side[] = [];
  for (let i = first; i < until; i++) {
    if ((positions[i * 3 + 1] ?? 0) < above) continue;
    const x = normals[i * 3] ?? 0, y = normals[i * 3 + 1] ?? 0, z = normals[i * 3 + 2] ?? 0, side = sides.find(({ way }) => way[0] * x + way[1] * y + way[2] * z > 1 - TOPS.same);
    if (side) side.corners.push(i);
    else sides.push({ way: [x, y, z], corners: [i] });
  }
  return sides;
}

function facing(sides: readonly Side[], normals: readonly number[], at: number): readonly number[] {
  const x = normals[at * 3] ?? 0, y = normals[at * 3 + 1] ?? 0, z = normals[at * 3 + 2] ?? 0;
  let best = -Infinity, chosen: readonly number[] = [];
  for (const { way, corners } of sides) {
    const turned = way[0] * x + way[1] * y + way[2] * z;
    if (turned > best) { best = turned; chosen = corners; }
  }
  return chosen;
}

function nearest(positions: readonly number[], corners: readonly number[], x: number, z: number): number | undefined {
  let best = Infinity, chosen: number | undefined;
  for (const at of corners) {
    const away = ((positions[at * 3] ?? 0) - x) ** 2 + ((positions[at * 3 + 2] ?? 0) - z) ** 2;
    if (away < best) { best = away; chosen = at; }
  }
  return chosen;
}

export function planTops(plan: CityPlan): TowerTops {
  const { walls } = plan, solid = new Solid(), from: number[] = [], seats: number[] = [], value = (list: readonly number[], at: number): number => list[at] ?? 0;
  for (const tower of plan.raised) {
    const { site, until, top, kind } = tower, shells = shellsOf(walls, tower), last = shells.at(-1), began = solid.count;
    if (!last) continue;
    const stand = standAt(site.x, site.z, site.yaw), cos = Math.cos(site.yaw), sin = Math.sin(site.yaw), y = last.low + last.tall, spread = ({ first, last: until }: { readonly first: number; readonly last: number }): Spot => {
      let across = 0, forward = 0;
      for (let i = first; i <= until; i++) {
        const dx = value(walls.positions, i * 3) - site.x, dz = value(walls.positions, i * 3 + 2) - site.z;
        across = Math.max(across, dx * cos - dz * sin);
        forward = Math.max(forward, dx * sin + dz * cos);
      }
      return [across, forward];
    };
    const [across, forward] = spread(last), style = STYLE_NAMES[Math.round(last.style)] ?? 'stone';
    CROWNS[kind]({ solid, tower, stand, width: across * 2, depth: forward * 2, y, seed: last.seed, style, colour: [value(walls.colours, last.first * 3), value(walls.colours, last.first * 3 + 1), value(walls.colours, last.first * 3 + 2)] }, plan);
    if (site.close && litFromLedge(tower, last.seed)) for (const shell of shells.slice(1)) fittings(solid, tower, stand, spread(shell), shell.low, STYLES[style].bay);
    const sides = sidesOf(walls, last.first, until.walls, kind === 'slant' ? last.low : y - TOPS.same);
    for (let i = began; i < solid.count; i += 3) {
      const lenders = facing(sides, solid.normals, i);
      for (let k = i; k < i + 3; k++) {
        from.push(nearest(walls.positions, lenders, solid.positions[k * 3] ?? 0, solid.positions[k * 3 + 2] ?? 0) ?? last.first);
        seats.push(0, site.base + site.buried, top);
      }
    }
  }
  return { solid, from, share: from.map(() => 1), seats: Float32Array.from(seats) };
}
