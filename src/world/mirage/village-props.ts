import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import type { LampSpot } from './lamp-points.ts';
import type { Skin, Solid, Triple } from './solid.ts';
import { type Bay, TOWN_BAYS } from './town-bays.ts';
import { edgeAt, quayAt, spotAt, terraceAt, VILLAGE, villageHouses, type VillageHouse } from './village-plan.ts';
import { append, axesAt, headingAt, moleLine, panel, placeIn, STUFF, WORKS } from './village-works.ts';

type Profile = readonly (readonly [number, number])[];

const RED: readonly [Triple, Triple] = [[0.62, 0.58, 0.5], [0.42, 0.075, 0.05]], GREEN: readonly [Triple, Triple] = [[0.63, 0.6, 0.52], [0.09, 0.2, 0.16]], YELLOW: readonly [Triple, Triple] = [[0.64, 0.6, 0.5], [0.52, 0.29, 0.07]];

export const PROPS = {
  seed: 907,
  iron: [0.045, 0.05, 0.048],
  bollards: { stations: [1801.4, 1812, 1822.6, 1834, 1845.4, 1858, 1883.6, 1895.2, 1905.6, 1916.6, 1931, 1940.6, 1948.4, 1955.8, 1968.2, 1983.8, 1990, 2001], in: 0.62, profile: [[0.19, 0], [0.125, 0.12], [0.12, 0.34], [0.21, 0.42], [0.13, 0.52], [0, 0.53]], sides: 8, worn: 0.5 },
  tyres: { stations: [1804, 1816, 1827, 1839, 1849.5, 1887, 1899, 1904.5, 1914, 1925, 1951, 1968, 1981], up: 0.82, out: 0.17, round: 0.3, thick: 0.1, sides: [5, 10], colour: [0.028, 0.028, 0.03] },
  lamps: { stations: [1807.2, 1831.9, 1850.4, 1885.4, 1904, 1918, 1936.4, 1954, 1974.4, 1995.4], in: 1.15, tall: 3.7, sides: 6, colour: [2.3, 1.42, 0.66], metres: 4.6, glass: [0.95, 0.62, 0.3] },
  post: { sunk: 0.02, foot: [[0.17, 0], [0.16, 0.16], [0.1, 0.24], [0.09, 0.62], [0.05, 0.74]], neck: [[0.046, 0.42], [0.12, 0.24], [0.12, 0.2], [0, 0.2]], cage: [[0.12, 0], [0.19, 0.42]], panes: 4, hung: 0.21, hood: [[0.24, 0], [0.22, 0.05], [0.06, 0.22], [0, 0.36]], over: 0.2 },
  high: { marks: [[1868, -26.6], [1878, -26.6], [1934.4, -30], [1943.2, -30]], tall: 2.9 },
  canopies: [{ station: 1838.1, cloth: RED }, { station: 1842.3, cloth: RED }, { station: 1908.6, cloth: GREEN }, { station: 1913.3, cloth: GREEN }, { station: 1927.2, cloth: YELLOW }, { station: 1959.6, cloth: RED }, { station: 1964.3, cloth: RED }],
  canopy: { in: 2.05, wide: 3.1, deep: 2.4, low: 2.15, high: 2.6, drop: 0.26, lean: [-0.02, -0.05], sag: 0.05, stripes: 7, pole: 0.08, tables: [-0.8, 0.8], stray: 0.3, table: [0.78, 0.74, 0.05], hang: 0.2, leg: 0.1, chairs: [-0.62, 0.62], chair: [0.42, 0.45, 0.42], rest: [1.32, 0.05], seat: 0.7, cloth: [0.62, 0.59, 0.53], wood: [0.24, 0.14, 0.07], post: [0.3, 0.28, 0.25] },
  heaps: [[1804.4, [0.09, 0.15, 0.12]], [1820.2, [0.34, 0.15, 0.05]], [1853.4, [0.07, 0.13, 0.17]], [1889, [0.32, 0.17, 0.06]], [1921.6, [0.08, 0.14, 0.18]], [1944.6, [0.35, 0.16, 0.06]], [1971.2, [0.09, 0.15, 0.12]]],
  heap: { in: 1.7, wide: [0.9, 1.5], tall: [0.34, 0.52], rings: 4, sides: 10, turn: 6, lumps: { count: 4, turns: 4, from: 7, twist: 0.7, by: 0.075, swell: [0.86, 0.14] }, round: 2.4, flat: 0.74 },
  crates: { stations: [1798.4, 1808.7, 1822.9, 1846.9, 1860, 1892.4, 1932.8, 1950.4, 1991.4], in: 1.5, size: [0.62, 0.3, 0.4], columns: 3, apart: 0.32, stack: [2, 4], stray: 0.3, askew: 0.16, gap: 0.03, tone: [0.85, 1.15], worn: 0.3, colours: [[0.035, 0.1, 0.19], [0.44, 0.42, 0.365], [0.26, 0.165, 0.08], [0.36, 0.225, 0.045], [0.29, 0.065, 0.04], [0.08, 0.17, 0.14]] },
  doors: { proud: 0.075, most: 0.2, tall: 2.5, wide: 2.3, frame: 0.12, plank: 0.33, gap: 0.012, step: 0.03, lintel: 0.04, into: 0.05, seed: 9, tone: [0.85, 1.25], grain: [0.82, 1.14], worn: 0.6, colours: [[0.05, 0.13, 0.2], [0.038, 0.085, 0.06], [0.28, 0.08, 0.05], [0.2, 0.12, 0.06]], stone: [0.38, 0.335, 0.265], dark: [0.02, 0.018, 0.016] },
  pots: { spots: [[1811, 2.8], [1817.6, 2.9], [1835.3, 2.4], [1845.1, 2.6], [1905.4, 3.4], [1916.6, 3.4], [1930.2, 3.6], [1953, 2.9], [1967.6, 3], [1998.4, 2.3]], profile: [[0.2, 0], [0.3, 0.46], [0.26, 0.5], [0, 0.47]], sides: 8, colour: [0.42, 0.17, 0.09], worn: 0.5, leaf: [0.085, 0.14, 0.045], bush: [0.42, 0.44], bloom: { count: 6, size: 0.085, turn: 2.4, away: [0.1, 0.24], fall: 0.4, flat: 0.8, tone: [0.8, 1.3], colour: [0.5, 0.06, 0.05] } },
  beacon: { shaft: [[1.5, 0], [1.5, 0.35], [1.15, 0.4], [0.92, 0.9], [0.74, 4.1], [1.02, 4.25], [1.02, 4.42], [0.5, 4.44]], lantern: [0.46, 4.44, 5.3], dome: [[0.6, 5.3], [0.52, 5.45], [0.28, 5.68], [0.07, 5.78], [0.06, 6.15], [0, 6.17]], bands: [1.55, 2.75], white: [0.52, 0.49, 0.43], red: [0.32, 0.055, 0.038], glass: [0.8, 0.06, 0.03], light: [1.9, 0.12, 0.06], metres: 3.4, sides: 14, bars: 6, bar: [0.02, 0.07], sunk: 0.02, worn: 0.7 },
  steps: { station: 1987, lateral: -40.1, wide: 5.4, rise: 0.15, tread: 0.42, count: 3, narrower: 0.3, colour: [0.41, 0.36, 0.29] },
  landing: { station: 1855.9, steps: 8, wide: 1.25, run: 0.42, arc: 0.86, top: 0.18, foot: 0.25, low: 1.6, lap: 0.02, tone: [0.86, 1.12], colour: [0.33, 0.285, 0.225] },
} as const;

const paint = (colour: Triple, seed = 0): Skin => ({ tag: [STUFF.paint, 0, seed, 0], colour });
const toned = (colour: Triple, tone: number): Triple => [colour[0] * tone, colour[1] * tone, colour[2] * tone];
const upright = (x: number, y: number, z: number, yaw = 0): THREE.Matrix4 => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
const turned = (profile: Profile, sides: number): THREE.BufferGeometry => new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x, y)), sides);

const onQuay = (track: Track, station: number, inside: number): Triple => {
  const [x, z] = spotAt(track, station, edgeAt(station) + inside);
  return [x, quayAt(station), z];
};

export interface VillageLamp {
  readonly at: Triple;
  readonly foot: number;
  readonly tall: number;
  readonly yaw: number;
}

export function villageLamps(track: Track): VillageLamp[] {
  const { stations, in: inside, tall } = PROPS.lamps, { marks, tall: short } = PROPS.high;
  return [
    ...stations.map((station): VillageLamp => {
      const [x, y, z] = onQuay(track, station, inside);
      return { at: [x, y + tall, z], foot: y, tall, yaw: headingAt(track, station) };
    }),
    ...marks.map(([station, lateral]): VillageLamp => {
      const [x, z] = spotAt(track, station, lateral), foot = terraceAt(station);
      return { at: [x, foot + short, z], foot, tall: short, yaw: headingAt(track, station) };
    }),
  ];
}

export function beaconAt(track: Track): Triple {
  const { to } = moleLine(track);
  return [to[0], SEA_LEVEL + VILLAGE.mole.top - PROPS.beacon.sunk, to[1]];
}

export function villageLights(track: Track): LampSpot[] {
  const { colour, metres } = PROPS.lamps, { light, lantern, metres: wide } = PROPS.beacon, [x, y, z] = beaconAt(track);
  return [...villageLamps(track).map(({ at }): LampSpot => ({ at, colour, metres })), { at: [x, y + (lantern[1] + lantern[2]) / 2, z], colour: light, metres: wide }];
}

function lampPost(solid: Solid, { at: [x, y, z], foot, tall, yaw }: VillageLamp): void {
  const iron = paint(PROPS.iron), { lamps: { sides, glass }, post } = PROPS;
  append(solid, turned([...post.foot, ...post.neck.map(([wide, below]) => [wide, tall - below] as const)], sides), upright(x, foot - post.sunk, z, yaw), iron);
  append(solid, turned(post.cage, post.panes), upright(x, y - post.hung, z, yaw + Math.PI / post.panes), { tag: [STUFF.glass, 0, 0, 0], colour: glass });
  append(solid, turned(post.hood, sides), upright(x, y + post.over, z, yaw), iron);
}

function canopy(solid: Solid, track: Track, { station, cloth: colours }: (typeof PROPS.canopies)[number], random: Random): void {
  const { in: inside, wide, deep, low, high, drop, lean, sag, stripes, pole, tables, stray, table, hang, leg, chairs, chair, rest, seat, cloth, wood, post } = PROPS.canopy, axes = axesAt(track, station), sea = edgeAt(station) + inside - deep / 2, floor = quayAt(station), middle = (low + high) / 2 - sag, yaw = headingAt(track, station), out: Triple = [-axes.land[0], 0, -axes.land[1]], flat = [[0, 0], [0, 1], [1, 1], [1, 0]] as const;
  const at = (across: number, back: number, y: number): Triple => placeIn(axes, across, sea + back, floor + y);
  const both = (sheet: readonly Triple[], way: Triple, skin: Skin): void => {
    panel(solid, sheet, way, flat, skin);
    panel(solid, sheet, [-way[0], -way[1], -way[2]], flat, skin);
  };
  const box = (across: number, back: number, y: number, [w, h, d]: Triple, skin: Skin): void => {
    const [x, up, z] = at(across, back, y);
    solid.box({ x, y: up, z, yaw, size: [d, h, w], ...skin });
  };
  for (let stripe = 0; stripe < stripes; stripe++) {
    const from = lerp(-wide / 2, wide / 2, stripe / stripes), to = lerp(-wide / 2, wide / 2, (stripe + 1) / stripes), skin: Skin = { tag: [STUFF.cloth, 0, 0, 0], colour: colours[stripe % 2] ?? cloth };
    both([at(from, 0, low), at(from, deep / 2, middle), at(to, deep / 2, middle), at(to, 0, low)], [0, 1, 0], skin);
    both([at(from, deep / 2, middle), at(from, deep, high), at(to, deep, high), at(to, deep / 2, middle)], [0, 1, 0], skin);
    both([at(from, lean[0], low), at(from, lean[1], low - drop), at(to, lean[1], low - drop), at(to, lean[0], low)], out, skin);
  }
  for (const across of [-wide / 2 + pole, wide / 2 - pole]) for (const [back, tall] of [[pole / 2, low], [deep - pole / 2, high]] as const) box(across, back, tall / 2, [pole, tall, pole], paint(post));
  for (const spot of tables) {
    const across = spot + (random() - 0.5) * stray;
    box(across, deep / 2, table[1] - hang / 2, [table[0], hang + table[2], table[0]], paint(cloth));
    box(across, deep / 2, table[1] / 2 - hang / 2, [leg, table[1] - hang, leg], paint(wood));
    for (const side of chairs) {
      box(across + side, deep / 2, chair[1] / 2, [chair[0], chair[1], chair[0]], paint(toned(wood, seat)));
      box(across + side * rest[0], deep / 2, chair[1] + chair[2] / 2, [rest[1], chair[2], chair[0]], paint(wood));
    }
  }
}

function beacon(solid: Solid, track: Track): void {
  const { shaft, lantern, dome, bands, white, red, glass, sides, bars, bar, worn } = PROPS.beacon, [x, y, z] = beaconAt(track), at = upright(x, y, z), cut = (height: number): readonly [number, number] => {
    const above = shaft.findIndex(([, up]) => up >= height), to = shaft[above] ?? shaft[0], from = shaft[above - 1] ?? to;
    return [lerp(from[0], to[0], to[1] === from[1] ? 0 : (height - from[1]) / (to[1] - from[1])), height];
  }, low = cut(bands[0]), high = cut(bands[1]);
  append(solid, turned([...shaft.filter(([, up]) => up < bands[0]), low], sides), at, paint(white, worn));
  append(solid, turned([low, high], sides), at, paint(red, worn));
  append(solid, turned([high, ...shaft.filter(([, up]) => up > bands[1])], sides), at, paint(white, worn));
  append(solid, turned([[lantern[0], lantern[1]], [lantern[0], lantern[2]]], sides), at, { tag: [STUFF.glass, 0, 0, 0], colour: glass });
  append(solid, turned(dome, sides), at, paint(red));
  for (let i = 0; i < bars; i++) {
    const angle = i / bars * Math.PI * 2, away = lantern[0] + bar[0];
    solid.box({ x: x + Math.cos(angle) * away, y: y + (lantern[1] + lantern[2]) / 2, z: z + Math.sin(angle) * away, yaw: -angle, size: [bar[1], lantern[2] - lantern[1], bar[1]], ...paint(red) });
  }
}

export interface HouseFronts {
  bays(kind: number): readonly Bay[];
  wall(kind: number, across: number, up: number): number;
  foremost(kind: number, across: readonly [number, number], up: readonly [number, number]): number;
}

export interface StoreDoor {
  readonly middle: number;
  readonly wall: number;
  readonly front: number;
}

export function storeDoors({ kind, y, ground, row }: VillageHouse, fronts: HouseFronts): StoreDoor[] {
  const { proud, most, tall, wide, frame } = PROPS.doors, reach = wide / 2 + frame, floor = ground - y, storey = Math.round(floor / TOWN_BAYS.storey);
  if (row !== 'front' || storey < 1) return [];
  const free = fronts.bays(kind).filter((bay) => bay.side === 0 && bay.storey === storey).flatMap(({ low, high }): StoreDoor[] => {
    const middle = (low + high) / 2, wall = fronts.wall(kind, middle, floor + tall / 2), out = Math.max(WORKS.plinth.proud, fronts.foremost(kind, [middle - reach, middle + reach], [floor, floor + tall + frame]) - wall);
    return out < most ? [{ middle, wall, front: wall + out + proud }] : [];
  }).sort((a, b) => a.middle - b.middle), [first] = free, last = free.at(-1);
  if (!first || !last) return [];
  return last.middle - first.middle > reach * 2 ? [first, last] : [first];
}

function stores(solid: Solid, track: Track, fronts: HouseFronts, random: Random): void {
  const { tall, wide, frame, plank, gap, step, lintel, into, seed, tone, grain, worn, colours, stone, dark } = PROPS.doors, half = wide / 2;
  for (const house of villageHouses(track)) {
    const { x, z, yaw, ground } = house, cos = Math.cos(yaw), sin = Math.sin(yaw), at = (across: number, up: number, out: number): Triple => [x + across * cos + out * sin, ground + up, z - across * sin + out * cos], face: Triple = [sin, 0, cos];
    for (const { middle, wall, front } of storeDoors(house, fronts)) {
      const colour = toned(colours[Math.floor(random() * colours.length)] ?? colours[0], between(random, ...tone)), planks = Math.round(wide / plank);
      const slab = (from: number, to: number, bottom: number, top: number, out: number, skin: Skin): void => panel(solid, [at(from, bottom, out), at(from, top, out), at(to, top, out), at(to, bottom, out)], face, [[1, bottom], [1, top], [1 + to - from, top], [1 + to - from, bottom]], skin);
      for (let i = 0; i < planks; i++) slab(lerp(middle - half, middle + half, i / planks) + gap, lerp(middle - half, middle + half, (i + 1) / planks) - gap, 0, tall, front - step * (i % 2), paint(toned(colour, between(random, ...grain)), worn));
      slab(middle - half, middle + half, 0, tall, front - step * 2, paint(dark));
      for (const [from, to, bottom, top] of [[middle - half - frame, middle - half, 0, tall + frame], [middle + half, middle + half + frame, 0, tall + frame], [middle - half, middle + half, tall, tall + frame]] as const) {
        const out = front + lintel, skin: Skin = { tag: [STUFF.block, 0, seed, 0], colour: stone };
        slab(from, to, bottom, top, out, skin);
        panel(solid, [at(from, top, out), at(from, top, wall - into), at(to, top, wall - into), at(to, top, out)], [0, 1, 0], [], skin);
        for (const [edge, way] of [[from, -1], [to, 1]] as const) panel(solid, [at(edge, bottom, out), at(edge, top, out), at(edge, top, wall - into), at(edge, bottom, wall - into)], [cos * way, 0, -sin * way], [], skin);
      }
    }
  }
}

function heapOf(random: Random, wide: number, tall: number): THREE.BufferGeometry {
  const { rings, sides, lumps, round, flat } = PROPS.heap, positions: number[] = [], indices: number[] = [], wobble = Array.from({ length: lumps.count }, () => [Math.ceil(random() * lumps.turns), random() * lumps.from] as const);
  for (let ring = 0; ring <= rings; ring++) for (let side = 0; side <= sides; side++) {
    const angle = side % sides / sides * Math.PI * 2, away = 1 - ring / rings, lump = 1 + wobble.reduce((sum, [turns, from]) => sum + Math.sin(angle * turns + from + ring * lumps.twist) * lumps.by, 0);
    positions.push(Math.cos(angle) * wide * away * lump, tall * (1 - away ** round) * (ring === rings ? 1 : lumps.swell[0] + lumps.swell[1] * lump), Math.sin(angle) * wide * flat * away * lump);
  }
  for (let ring = 0; ring < rings; ring++) for (let side = 0; side < sides; side++) {
    const at = ring * (sides + 1) + side;
    indices.push(at, at + sides + 1, at + 1);
    if (ring < rings - 1) indices.push(at + 1, at + sides + 1, at + sides + 2);
  }
  const made = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setIndex(indices);
  made.computeVertexNormals();
  return made;
}

function laySteps(solid: Solid, track: Track, random: Random): void {
  const { steps, landing } = PROPS, church = axesAt(track, steps.station), yaw = headingAt(track, steps.station);
  for (let k = 0; k < steps.count; k++) {
    const deep = steps.tread * (steps.count - k), [x, , z] = placeIn(church, 0, steps.lateral - deep / 2, 0);
    solid.box({ x, y: quayAt(steps.station) + steps.rise * (k + 0.5), z, yaw, size: [deep, steps.rise, steps.wide - k * steps.narrower], tag: [STUFF.block, 0, steps.wide, 0], colour: steps.colour });
  }
  for (let k = 0; k < landing.steps; k++) {
    const station = landing.station + k * landing.run / landing.arc, axes = axesAt(track, station), top = lerp(quayAt(station) - landing.top, SEA_LEVEL - landing.foot, k / (landing.steps - 1)), low = SEA_LEVEL - landing.low, [x, , z] = placeIn(axes, 0, edgeAt(station) - landing.wide / 2, 0);
    solid.box({ x, y: (top + low) / 2, z, yaw: headingAt(track, station), size: [landing.wide, top - low, landing.run + landing.lap], tag: [STUFF.block, 0, landing.wide, 0], colour: toned(landing.colour, between(random, ...landing.tone)) });
  }
}

export function* dressVillage(solid: Solid, track: Track, fronts: HouseFronts): Generator<void> {
  const random = seededRandom(PROPS.seed), { bollards, tyres, iron, crates, heaps, heap, pots } = PROPS, [w, h, d] = crates.size;
  const bollard = turned(bollards.profile, bollards.sides), tyre = new THREE.TorusGeometry(tyres.round, tyres.thick, ...tyres.sides), pot = turned(pots.profile, pots.sides), { bloom } = pots, flower = new THREE.OctahedronGeometry(bloom.size);
  for (const station of bollards.stations) append(solid, bollard, upright(...onQuay(track, station, bollards.in)), paint(iron, bollards.worn));
  for (const station of tyres.stations) {
    const [x, , z] = onQuay(track, station, -tyres.out);
    append(solid, tyre, upright(x, SEA_LEVEL + tyres.up, z, headingAt(track, station) + Math.PI / 2), paint(tyres.colour));
  }
  for (const lamp of villageLamps(track)) lampPost(solid, lamp);
  yield;
  for (const one of PROPS.canopies) canopy(solid, track, one, random);
  for (const [station, colour] of heaps) append(solid, heapOf(random, between(random, ...heap.wide), between(random, ...heap.tall)), upright(...onQuay(track, station, heap.in), random() * heap.turn), paint(colour, 1));
  yield;
  for (const station of crates.stations) for (let column = 0; column < crates.columns; column++) {
    const stack = Math.round(between(random, ...crates.stack)) - (column === crates.columns - 1 ? 1 : 0), [x, y, z] = onQuay(track, station + column * (d + crates.apart), crates.in + (random() - 0.5) * crates.stray);
    for (let level = 0; level < stack; level++) {
      const colour = crates.colours[Math.floor(random() * crates.colours.length)] ?? crates.colours[0];
      solid.box({ x, y: y + h * (level + 0.5), z, yaw: headingAt(track, station) + (random() - 0.5) * crates.askew, size: [w, h - crates.gap, d], ...paint(toned(colour, between(random, ...crates.tone)), crates.worn) });
    }
  }
  yield;
  pots.spots.forEach(([station, inside], i) => {
    const [x, y, z] = onQuay(track, station, inside), [wide, tall] = pots.bush, [, [, rim]] = pots.profile;
    append(solid, pot, upright(x, y, z), paint(pots.colour, pots.worn));
    append(solid, heapOf(random, wide, tall), upright(x, y + rim, z, i), paint(pots.leaf, 1));
    for (let k = 0; k < bloom.count; k++) {
      const angle = k * bloom.turn + i, away = bloom.away[0] + bloom.away[1] * random();
      append(solid, flower, upright(x + Math.cos(angle) * away, y + rim + tall - away * bloom.fall, z + Math.sin(angle) * away * bloom.flat, angle), paint(toned(bloom.colour, between(random, ...bloom.tone))));
    }
  });
  yield;
  laySteps(solid, track, random);
  yield;
  stores(solid, track, fronts, random);
  yield;
  beacon(solid, track);
}
