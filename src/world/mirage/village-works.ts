import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lerp, smoothstep } from '../../../sim/math.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import type { Ring } from './hull-map.ts';
import { Solid, type Quad, type Skin, type Triple } from './solid.ts';
import { along, edgeSpans, KIT_FORMS, quayAt, spotAt, terraceAt, VILLAGE, villageHouses, type Mark, type VillageHouse } from './village-plan.ts';

export const STUFF = { rubble: 0, block: 1, slab: 2, paint: 3, cloth: 4, glass: 5 } as const;

export const WORKS = {
  seed: 1811,
  step: 2.4,
  rings: { step: 9 },
  under: 2.6,
  batter: 0.05,
  sharpest: 0.4,
  speck: 1e-6,
  tuck: 0.06,
  ends: [0.01, 0.99],
  head: { sides: 14, bend: 0.95 },
  ramp: { across: 6, down: 9 },
  mole: { pieces: 10, across: 3, least: 0.02, sunk: 0.02, stop: 0.1, screen: 0.12, foot: 0.05, lap: 0.05, chipped: 0.1 },
  terrace: { step: 1.2, start: 0.02, foot: 0.3, inner: 0.05, lap: 0.06, chipped: 0.12 },
  colours: { quay: [0.3, 0.255, 0.2], terrace: [0.33, 0.275, 0.205], coping: [0.42, 0.365, 0.29], slab: [0.33, 0.29, 0.235], step: [0.37, 0.325, 0.26], ramp: [0.28, 0.25, 0.21], rock: [0.235, 0.195, 0.15], plinth: [0.28, 0.245, 0.2], base: [0.3, 0.243, 0.175] },
  coping: { long: [0.85, 1.75], tall: 0.3, deep: 0.62, proud: [0.03, 0.09], over: 0.02, uneven: 0.018, chipped: 0.17, chip: [0.05, 0.13], thickest: 0.7, worn: 0.012, same: 0.004, tone: [0.76, 1.16], bend: 0.7, rest: 0.05, stretch: 1.45, inset: 1e-4, seed: 9 },
  paving: { wide: 1.8, deep: 1.7, under: 0.35 },
  parapet: { thick: 0.38, cap: [0.5, 0.11], tone: [0.84, 1.12], long: [1, 1.8], proud: [0.05, 0.07] },
  flight: { rise: 0.19, cheek: 0.34, above: 0.16, foot: 0.3, nook: 0.28 },
  boulders: { size: [0.62, 1.2], sunk: [0.2, 0.62], squash: [0.7, 0.95], cuts: 11, near: [0.7, 0.98], graze: 0.2, most: 1.2, soft: 0.4, uv: [[0.9, 0.4], [0.9, 0.8]], shapes: 5, tilt: 0.7, middle: 0.5, tone: [0.8, 1.2] },
  plinth: { proud: 0.07, tall: [0.6, 1.05], slice: 0.35, shortest: 0.5, bevel: 0.05, sunk: 1, below: 0.12, into: 0.02, lip: 0.1, least: 0.01, tone: [0.82, 1.14] },
  base: { batter: 0.11, side: 0.34, front: 1.9, back: 0.5, sunk: 0.015, lap: 0.05, tone: [0.9, 1.1] },
  arches: {
    ring: 0.36, deep: 0.05, proud: 0.03, stones: 11, colour: [0.38, 0.325, 0.25], inside: [0.22, 0.18, 0.135], mouth: 0.12, far: 0.65, reach: 1, bend: 0.4, thin: 0.1, shortest: 0.1, into: 0.3, lip: 0.1, tones: [0.92, 1.08], nook: { lip: 0.35, soffit: 0.82, back: 0.86, floor: 0.6 },
    end: { station: 1797, laterals: [-24.4, -29.2], half: 1.75, spring: 1.35, low: -0.9, out: 0.27 },
    slip: { stations: [1869.2, 1876], half: 1.5, spring: 1.05, low: 0, far: 1.15 },
    under: [{ house: 0, across: -4.2, half: 1.2, spring: 0.95 }, { house: 0, across: -0.6, half: 1.2, spring: 0.95 }, { house: 0, across: 3.3, half: 1.2, spring: 0.95 }, { house: 1, across: 0.5, half: 1.45, spring: 1.7 }],
    foot: -0.9,
  },
  contact: { reach: 1.9, dark: 0.5, eaves: 0.05, above: [0.6, 2.6] },
} as const;

export interface Post {
  readonly station: number;
  readonly x: number;
  readonly z: number;
  readonly run: number;
}

export interface Axes {
  readonly x: number;
  readonly z: number;
  readonly ahead: readonly [number, number];
  readonly land: readonly [number, number];
}

const tag = (stuff: number, seed = 0, nook = 0): Quad => [stuff, 0, seed, -nook];
const toned = (colour: Triple, tone: number): Triple => [colour[0] * tone, colour[1] * tone, colour[2] * tone];

export function axesAt(track: Track, station: number): Axes {
  const { x, z, tx, tz, nx, nz } = frameAlong(track, station, { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 });
  return { x, z, ahead: [tx, tz], land: [nx, nz] };
}

export const headingAt = (track: Track, station: number): number => {
  const { ahead } = axesAt(track, station);
  return Math.atan2(ahead[0], ahead[1]);
};

export const placeIn = ({ x, z, ahead, land }: Axes, forward: number, lateral: number, y: number): Triple => [x + ahead[0] * forward + land[0] * lateral, y, z + ahead[1] * forward + land[1] * lateral];

export function panel(solid: Solid, corners: readonly Triple[], out: Triple, uvs: readonly (readonly [number, number])[], skin: Skin): void {
  const [a, b, c] = corners;
  if (!a || !b || !c) return;
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, faced = nx * out[0] + ny * out[1] + nz * out[2];
  if (Math.hypot(nx, ny, nz) < WORKS.speck) return;
  if (faced >= 0) solid.face(corners, uvs, skin);
  else solid.face([...corners].reverse(), [...uvs].reverse(), skin);
}

function solidFan(solid: Solid, corners: readonly Triple[], out: Triple, skin: Skin, uvs: readonly (readonly [number, number])[] = []): void {
  corners.slice(1, -1).forEach((corner, i) => {
    const [first] = corners, next = corners[i + 2], [a, b = a, c = a] = [uvs[0], uvs[i + 1], uvs[i + 2]];
    if (first && next) panel(solid, [first, corner, next], out, a && b && c ? [a, b, c] : [], skin);
  });
}

export function append(solid: Solid, geometry: THREE.BufferGeometry, matrix: THREE.Matrix4, skin: Skin): void {
  const flat = geometry.getIndex() ? geometry.toNonIndexed() : geometry, position = flat.getAttribute('position'), normal = flat.getAttribute('normal'), uv = flat.getAttribute('uv'), turn = new THREE.Matrix3().getNormalMatrix(matrix), at = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i).applyMatrix4(matrix);
    solid.positions.push(at.x, at.y, at.z);
    at.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize();
    solid.normals.push(at.x, at.y, at.z);
    solid.uvs.push(uv?.getX(i) ?? 0, uv?.getY(i) ?? 0);
    solid.tags.push(...(skin.tag ?? [0, 0, 0, 0]));
    solid.colours.push(...(skin.colour ?? [1, 1, 1]));
  }
}

export function pathOf(track: Track, marks: readonly Mark[], step: number = WORKS.step): Post[] {
  const posts: Post[] = [];
  marks.forEach(([station, lateral], i) => {
    const before = marks[i - 1] ?? [station, lateral], pieces = i === 0 ? 1 : Math.max(1, Math.ceil(Math.max(Math.abs(station - before[0]), Math.abs(lateral - before[1])) / step));
    for (let k = 1; k <= pieces; k++) {
      const share = k / pieces, at = lerp(before[0], station, share), [x, z] = spotAt(track, at, lerp(before[1], lateral, share)), last = posts.at(-1);
      posts.push({ station: at, x, z, run: last ? last.run + Math.hypot(x - last.x, z - last.z) : 0 });
    }
  });
  return posts;
}

interface Upright {
  readonly low: (station: number) => number;
  readonly high: (station: number) => number;
  readonly skin: Skin;
  readonly inward?: boolean;
  readonly off?: number;
  readonly batter?: number;
  readonly holes?: readonly (readonly Triple[])[];
}

function outOf(from: Post, to: Post, inward = false): readonly [number, number] {
  const long = Math.hypot(to.x - from.x, to.z - from.z) || 1, side = inward ? -1 : 1;
  return [-(to.z - from.z) / long * side, (to.x - from.x) / long * side];
}

type Side = readonly [number, number];

export function mitres(posts: readonly Post[], inward = false): Side[] {
  return posts.map((post, i): Side => {
    const before = posts[i - 1], after = posts[i + 1], a: Side = before ? outOf(before, post, inward) : after ? outOf(post, after, inward) : [0, 1], b = after ? outOf(post, after, inward) : a, x = a[0] + b[0], z = a[1] + b[1], square = Math.max(WORKS.sharpest, x * x + z * z);
    return [2 * x / square, 2 * z / square];
  });
}

export function raiseWall(solid: Solid, posts: readonly Post[], { low, high, skin, inward = false, off = 0, batter = WORKS.batter, holes = [] }: Upright): void {
  const sides = mitres(posts, inward), { reach } = WORKS.arches;
  posts.slice(1).forEach((to, i) => {
    const from = posts[i];
    if (!from) return;
    const [ox, oz] = outOf(from, to, inward), long = Math.max(WORKS.speck, Math.hypot(to.x - from.x, to.z - from.z)), wx = (to.x - from.x) / long, wz = (to.z - from.z) / long, a = high(from.station), b = high(to.station), c = low(from.station), d = low(to.station);
    const leaning = (y: number, top: number): number => off + (inward ? 0 : (top - y) * batter), corner = (at: number, y: number, top: number): Triple => {
      const lean = leaning(y, top), post = posts[at] ?? from, [sx, sz] = sides[at] ?? [ox, oz];
      return [post.x + sx * lean, y, post.z + sz * lean];
    };
    const corners = [corner(i, c, a), corner(i, a, a), corner(i + 1, b, b), corner(i + 1, d, b)], along = ([x, , z]: Triple): number => (x - from.x) * wx + (z - from.z) * wz, inside = holes.filter((hole) => hole.every((spot) => along(spot) > 0 && along(spot) < long && Math.abs((spot[0] - from.x) * ox + (spot[2] - from.z) * oz) < reach));
    if (inside.length === 0) return panel(solid, corners, [ox, 0, oz], [[from.run, c], [from.run, a], [to.run, b], [to.run, d]], skin);
    const flat = (spot: Triple): THREE.Vector2 => new THREE.Vector2(along(spot), spot[1]), rim = corners.map(flat), mouths = inside.map((hole) => hole.map(flat));
    const spots = [...corners, ...mouths.flat().map(({ x, y }): Triple => { const lean = leaning(y, lerp(a, b, x / long)); return [from.x + wx * x + ox * lean, y, from.z + wz * x + oz * lean]; })];
    for (const face of THREE.ShapeUtils.triangulateShape(rim, mouths)) {
      const [p, q, r] = face.map((at) => spots[at]);
      if (p && q && r) panel(solid, [p, q, r], [ox, 0, oz], [p, q, r].map((spot): [number, number] => [from.run + along(spot), spot[1]]), skin);
    }
  });
}

interface Spot {
  readonly x: number;
  readonly z: number;
  readonly station: number;
  readonly out: Side;
}

function pointAt(posts: readonly Post[], sides: readonly Side[], run: number): Spot {
  const at = Math.max(1, posts.findIndex((post) => post.run >= run)), to = posts[at] ?? posts.at(-1), from = posts[at - 1] ?? to;
  if (!from || !to) return { x: 0, z: 0, station: 0, out: [0, 1] };
  const share = to.run === from.run ? 0 : (run - from.run) / (to.run - from.run), out = (share < WORKS.ends[0] ? sides[at - 1] : share > WORKS.ends[1] ? sides[at] : null) ?? outOf(from, to);
  return { x: lerp(from.x, to.x, share), z: lerp(from.z, to.z, share), station: lerp(from.station, to.station, share), out };
}

interface Course {
  readonly top: (station: number) => number;
  readonly tall: number;
  readonly deep: number;
  readonly long: readonly [number, number];
  readonly tone: readonly [number, number];
  readonly proud: readonly [number, number];
  readonly chipped: number;
  readonly colour: Triple;
  readonly closed?: boolean;
  readonly bend?: number;
  readonly skips?: (station: number) => boolean;
}

interface Stone {
  readonly a: Spot;
  readonly b: Spot;
  readonly size: number;
  readonly out: number;
  readonly worn: number;
  readonly high: number;
  readonly colour: Triple;
}

const hides = (beside: Stone, stone: Stone): boolean => beside.out > stone.out - WORKS.coping.same && beside.high > stone.high - WORKS.coping.same && beside.worn < stone.worn + WORKS.coping.same;

export function layCoping(solid: Solid, posts: readonly Post[], random: Random, { top, tall, deep, long, tone, proud, chipped, colour, closed = false, bend = WORKS.coping.bend, skips = () => false }: Course): void {
  const total = posts.at(-1)?.run ?? 0, sides = mitres(posts), corners = posts.filter((post, i) => {
    const before = posts[i - 1], after = posts[i + 1];
    if (!before || !after) return false;
    const [ax, az] = outOf(before, post), [bx, bz] = outOf(post, after);
    return ax * bx + az * bz < bend;
  }).map(({ run }) => run);
  const stones: (Stone | null)[] = [], { over, uneven, chip, thickest, worn: plain, rest, stretch, inset, seed } = WORKS.coping;
  for (let run = 0; run < total - rest;) {
    const corner = corners.find((at) => at > run + rest) ?? total, wide = between(random, ...long), end = corner - run < wide * stretch ? corner : run + wide, a = pointAt(posts, sides, run + inset), b = pointAt(posts, sides, end - inset), shade = between(random, ...tone), out = between(random, ...proud), lift = over + (random() - 0.5) * 2 * uneven;
    const worn = random() < chipped ? Math.min(tall * thickest, between(random, ...chip)) : plain, middle = (a.station + b.station) / 2;
    stones.push(skips(middle) ? null : { a, b, size: end - run, out, worn, high: top(middle) + lift, colour: toned(colour, shade) });
    run = end;
  }
  stones.forEach((stone, i) => {
    if (!stone) return;
    const { a, b, size, out, worn, high } = stone, skin = { tag: tag(STUFF.block, size), colour: stone.colour }, low = high - tall, face: Triple = [a.out[0], 0, a.out[1]], front = (at: Spot, y: number, by: number): Triple => [at.x + at.out[0] * by, y, at.z + at.out[1] * by];
    panel(solid, [front(a, low, out), front(a, high - worn, out), front(b, high - worn, out), front(b, low, out)], face, [[0, 0], [0, tall - worn], [size, tall - worn], [size, 0]], skin);
    panel(solid, [front(a, high - worn, out), front(a, high, out - worn), front(b, high, out - worn), front(b, high - worn, out)], [face[0], 1, face[2]], [[0, tall], [0, tall + worn], [size, tall + worn], [size, tall]], skin);
    panel(solid, [front(a, high, out - worn), front(a, high, -deep), front(b, high, -deep), front(b, high, out - worn)], [0, 1, 0], [[0, 0], [0, deep], [size, deep], [size, 0]], skin);
    if (closed) panel(solid, [front(a, low, -deep), front(a, high, -deep), front(b, high, -deep), front(b, low, -deep)], [-face[0], 0, -face[2]], [[0, 0], [0, tall], [size, tall], [size, 0]], skin);
    for (const [at, way, beside] of [[a, -1, stones[i - 1]], [b, 1, stones[i + 1]]] as const) {
      if (beside && hides(beside, stone)) continue;
      const bevel: readonly Triple[] = worn > plain ? [front(at, high - worn, out)] : [], round: readonly (readonly [number, number])[] = worn > plain ? [[1, tall - worn]] : [];
      panel(solid, [front(at, low, out), ...bevel, front(at, high, out - worn), front(at, high, -deep), front(at, low, -deep)], [(b.x - a.x) * way, 0, (b.z - a.z) * way], [[1, 0], ...round, [1, tall], [1 + deep, tall], [1 + deep, 0]], { ...skin, tag: tag(STUFF.block, seed) });
    }
  });
}

function layGround(solid: Solid, track: Track, spans: readonly { readonly from: Mark; readonly to: Mark }[], inner: (station: number) => number, level: (station: number) => number, colour: Triple): void {
  const { wide, deep, under } = WORKS.paving;
  for (const { from, to } of spans) {
    const rows = Math.max(1, Math.ceil((to[0] - from[0]) / wide));
    for (let row = 0; row < rows; row++) {
      const ends = [row / rows, (row + 1) / rows].map((share) => {
        const station = lerp(from[0], to[0], share);
        return { station, outer: lerp(from[1], to[1], share), inner: inner(station) + under };
      }), [a, b] = ends;
      if (!a || !b) continue;
      const cells = Math.max(1, Math.ceil((a.inner - a.outer) / deep));
      for (let cell = 0; cell < cells; cell++) {
        const corner = (end: typeof a, share: number): { readonly place: Triple; readonly uv: readonly [number, number] } => {
          const lateral = lerp(end.outer, end.inner, share), [x, z] = spotAt(track, end.station, lateral);
          return { place: [x, level(end.station), z], uv: [end.station, lateral] };
        }, corners = [corner(a, cell / cells), corner(a, (cell + 1) / cells), corner(b, (cell + 1) / cells), corner(b, cell / cells)];
        panel(solid, corners.map(({ place }) => place), [0, 1, 0], corners.map(({ uv }) => uv), { tag: tag(STUFF.slab), colour });
      }
    }
  }
}

function layRamp(solid: Solid, track: Track): void {
  const { from, until, inner, outer, low } = VILLAGE.slip, { across, down } = WORKS.ramp;
  const corner = (i: number, k: number): { readonly place: Triple; readonly uv: readonly [number, number] } => {
    const station = lerp(from, until, i / across), share = k / down, lateral = lerp(inner, outer, share), [x, z] = spotAt(track, station, lateral);
    return { place: [x, lerp(quayAt(station), SEA_LEVEL + low, share), z], uv: [station, lateral] };
  };
  for (let i = 0; i < across; i++) for (let k = 0; k < down; k++) {
    const corners = [corner(i, k), corner(i + 1, k), corner(i + 1, k + 1), corner(i, k + 1)];
    panel(solid, corners.map(({ place }) => place), [0, 1, 0], corners.map(({ uv }) => uv), { tag: tag(STUFF.slab), colour: WORKS.colours.ramp });
  }
}

export interface Flight {
  readonly station: number;
  readonly foot: number;
  readonly head: number;
  readonly wide: number;
}

export function climb(solid: Solid, track: Track, { station, foot, head, wide }: Flight): void {
  const { rise, cheek, above } = WORKS.flight, axes = axesAt(track, station), low = quayAt(station), high = terraceAt(station), steps = Math.max(1, Math.round((high - low) / rise)), half = wide / 2, up: Triple = [0, 1, 0], sea: Triple = [-axes.land[0], 0, -axes.land[1]];
  const skin = { tag: tag(STUFF.block, wide), colour: WORKS.colours.step }, side = { tag: tag(STUFF.rubble), colour: WORKS.colours.terrace }, at = (share: number): number => lerp(foot, head, share);
  for (let k = 0; k < steps; k++) {
    const near = at(k / steps), far = at((k + 1) / steps), floor = lerp(low, high, k / steps), tread = lerp(low, high, (k + 1) / steps);
    panel(solid, [placeIn(axes, -half, near, floor), placeIn(axes, -half, near, tread), placeIn(axes, half, near, tread), placeIn(axes, half, near, floor)], sea, [[0, 0], [0, rise], [wide, rise], [wide, 0]], { ...skin, tag: tag(STUFF.block, wide, WORKS.flight.nook) });
    panel(solid, [placeIn(axes, -half, near, tread), placeIn(axes, -half, far, tread), placeIn(axes, half, far, tread), placeIn(axes, half, near, tread)], up, [[0, 0], [0, far - near], [wide, far - near], [wide, 0]], skin);
  }
  for (const way of [-1, 1]) {
    const inside = half * way, outside = (half + cheek) * way, out: Triple = [axes.ahead[0] * way, 0, axes.ahead[1] * way], top = above + rise;
    const slope = (forward: number): readonly [Triple, Triple] => [placeIn(axes, forward, foot - WORKS.flight.foot, low + top), placeIn(axes, forward, head, high + top)], [a, b] = slope(inside), [c, d] = slope(outside), long = head - foot;
    panel(solid, [a, b, d, c], up, [[0, 0], [long, 0], [long, cheek], [0, cheek]], { tag: tag(STUFF.block, long), colour: WORKS.colours.coping });
    panel(solid, [c, d, placeIn(axes, outside, head, low), placeIn(axes, outside, foot - WORKS.flight.foot, low)], out, [[0, low + top], [long, high + top], [long, low], [0, low]], side);
    panel(solid, [a, b, placeIn(axes, inside, head, low), placeIn(axes, inside, foot - WORKS.flight.foot, low)], [-out[0], 0, -out[2]], [[0, low + top], [long, high + top], [long, low], [0, low]], side);
    panel(solid, [a, c, placeIn(axes, outside, foot - WORKS.flight.foot, low), placeIn(axes, inside, foot - WORKS.flight.foot, low)], sea, [[0, top], [cheek, top], [cheek, 0], [0, 0]], side);
  }
}

export function moleLine(track: Track): { readonly from: readonly [number, number]; readonly to: readonly [number, number]; readonly way: readonly [number, number]; readonly long: number } {
  const { from, until, lateral } = VILLAGE.mole, a = spotAt(track, from, lateral[0]), b = spotAt(track, until, lateral[1]), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  return { from: a, to: b, way: [(b[0] - a[0]) / long, (b[1] - a[1]) / long], long };
}

export function quayRings(track: Track): Ring[] {
  const { quay, mole: { half, round } } = VILLAGE, { from, to, way } = moleLine(track), { rings: { step }, head: { sides } } = WORKS;
  const corner = ([x, z]: readonly [number, number], off: number): readonly [number, number] => [x + way[1] * off, z - way[0] * off];
  return [
    [...pathOf(track, quay.edge, step), ...pathOf(track, quay.back, step).reverse()].map(({ x, z }) => [x, z] as const),
    [corner(from, half), corner(to, half), corner(to, -half), corner(from, -half)],
    Array.from({ length: sides }, (_, i) => [to[0] + Math.cos(Math.PI * 2 * i / sides) * round, to[1] + Math.sin(Math.PI * 2 * i / sides) * round] as const),
  ];
}

function layMole(solid: Solid, track: Track, random: Random): void {
  const { half, round, top, parapet } = VILLAGE.mole, { from, to, way, long } = moleLine(track), side: readonly [number, number] = [way[1], -way[0]], high = SEA_LEVEL + top, low = SEA_LEVEL - WORKS.under, sides = WORKS.head.sides, { coping, colours, mole } = WORKS;
  const post = (run: number, off: number, station: number): Post => ({ station, run, x: from[0] + way[0] * run + side[0] * off, z: from[1] + way[1] * run + side[1] * off });
  const stops = Array.from({ length: mole.pieces + 1 }, (_, i) => long * i / mole.pieces), turn = Math.asin(half / round), head = Array.from({ length: sides + 1 }, (_, i): Post => {
    const angle = Math.PI - turn - (Math.PI * 2 - turn * 2) * i / sides;
    return { station: 0, run: long + round * (Math.PI - turn - angle), x: to[0] + way[0] * Math.cos(angle) * round + side[0] * Math.sin(angle) * round, z: to[1] + way[1] * Math.cos(angle) * round + side[1] * Math.sin(angle) * round };
  });
  const reach = long - round * Math.cos(turn), sea = stops.map((run) => post(Math.min(run, reach), half, 0)), lee = stops.map((run) => post(Math.min(run, reach), -half, 0)).reverse();
  const whole = [...sea, ...head, ...lee].map((one): Post => ({ ...one, station: VILLAGE.mole.from })).filter((one, i, all) => Math.hypot(one.x - (all[i - 1]?.x ?? 0), one.z - (all[i - 1]?.z ?? 0)) > mole.least), wall = { tag: tag(STUFF.rubble), colour: colours.quay };
  const runs = whole.reduce<Post[]>((posts, one) => {
    const last = posts.at(-1);
    return [...posts, { ...one, run: last ? last.run + Math.hypot(one.x - last.x, one.z - last.z) : 0 }];
  }, []).reverse(), total = runs[0]?.run ?? 0, outward = runs.map((one): Post => ({ ...one, run: total - one.run }));
  raiseWall(solid, outward, { low: () => low, high: () => high - coping.tall + WORKS.tuck, skin: wall });
  layCoping(solid, outward, random, { ...coping, top: () => high, colour: colours.coping, bend: WORKS.head.bend });
  const up: Triple = [0, 1, 0], slab = { tag: tag(STUFF.slab), colour: colours.slab }, flat = high - mole.sunk;
  for (let i = 0; i < mole.pieces; i++) for (let k = 0; k < mole.across; k++) {
    const corner = (run: number, share: number): Triple => { const { x, z } = post(Math.min(run, reach), lerp(-half, half, share), 0); return [x, flat, z]; }, a = stops[i] ?? 0, b = stops[i + 1] ?? 0;
    panel(solid, [corner(a, k / mole.across), corner(b, k / mole.across), corner(b, (k + 1) / mole.across), corner(a, (k + 1) / mole.across)], up, [[a, k], [b, k], [b, k + 1], [a, k + 1]], slab);
  }
  [...head.slice(1), head[0]].forEach((one, i) => {
    const before = head[i];
    if (before && one) panel(solid, [[to[0], flat, to[1]], [before.x, flat, before.z], [one.x, flat, one.z]], up, [[to[0], to[1]], [before.x, before.z], [one.x, one.z]], slab);
  });
  const { thick, cap, tone, long: stones, proud } = WORKS.parapet, screen = stops.filter((run) => run < reach - mole.stop).concat(reach).map((run) => post(run, half - mole.screen, VILLAGE.mole.from)).reverse().map((one): Post => ({ ...one, run: reach - one.run })), crest = high + parapet, above = crest - cap[1] + WORKS.tuck, face = (off: number, y: number): Triple => { const { x, z } = post(reach, half - mole.screen - off, 0); return [x, y, z]; };
  raiseWall(solid, screen, { low: () => high - mole.foot, high: () => above, skin: wall });
  raiseWall(solid, screen, { low: () => high - mole.foot, high: () => above, skin: wall, inward: true, off: thick });
  panel(solid, [face(0, high - mole.foot), face(0, above), face(thick, above), face(thick, high - mole.foot)], [way[0], 0, way[1]], [[0, 0], [0, parapet], [thick, parapet], [thick, 0]], wall);
  layCoping(solid, screen, random, { top: () => crest, tall: cap[1], deep: cap[0] - mole.lap, long: stones, tone, proud, chipped: mole.chipped, colour: colours.coping, closed: true });
}

export function boulder(random: Random): THREE.BufferGeometry {
  const { squash, cuts, near, graze, most, soft, uv: [wide, tall] } = WORKS.boulders, shape = mergeVertices(new THREE.IcosahedronGeometry(1, 1).deleteAttribute('normal').deleteAttribute('uv')), position = shape.getAttribute('position'), at = new THREE.Vector3(), flat = between(random, ...squash);
  const planes = Array.from({ length: cuts }, () => ({ way: new THREE.Vector3(between(random, -1, 1), between(random, -1, 1), between(random, -1, 1)).normalize(), off: between(random, ...near) }));
  for (let i = 0; i < position.count; i++) {
    at.fromBufferAttribute(position, i).normalize();
    const by = Math.min(most, ...planes.map(({ way, off }) => off / Math.max(at.dot(way), graze)));
    position.setXYZ(i, at.x * by, at.y * by * flat, at.z * by);
  }
  shape.computeVertexNormals();
  const round = shape.toNonIndexed(), smooth = round.getAttribute('normal').clone(), spots = round.getAttribute('position');
  round.computeVertexNormals();
  const facet = round.getAttribute('normal');
  for (let i = 0; i < facet.count; i++) {
    at.set(lerp(facet.getX(i), smooth.getX(i), soft), lerp(facet.getY(i), smooth.getY(i), soft), lerp(facet.getZ(i), smooth.getZ(i), soft)).normalize();
    facet.setXYZ(i, at.x, at.y, at.z);
  }
  return round.setAttribute('uv', new THREE.Float32BufferAttribute(Array.from({ length: spots.count }, (_, i) => [spots.getX(i) * wide[0] + spots.getY(i) * wide[1], spots.getY(i) * tall[0] + spots.getZ(i) * tall[1]]).flat(), 2));
}

interface Vault {
  readonly place: (across: number, out: number, up: number) => Triple;
  readonly half: number;
  readonly spring: number;
  readonly low: number;
  readonly out: (up: number) => number;
  readonly far: number;
}

function outline({ half, spring, low }: Vault, wider: number): [number, number][] {
  const { stones } = WORKS.arches;
  return [[-half - wider, low], ...Array.from({ length: stones + 1 }, (_, i): [number, number] => { const angle = Math.PI * (1 - i / stones); return [Math.cos(angle) * (half + wider), spring + Math.sin(angle) * (half + wider)]; }), [half + wider, low]];
}

const mouthOf = (one: Vault): Triple[] => outline(one, WORKS.arches.mouth).map(([across, up]) => one.place(across, one.out(up), up));

function vault(solid: Solid, one: Vault): void {
  const { ring, deep, colour, inside, nook, bend, thin, shortest, into, lip, tones } = WORKS.arches, { place, half, spring, low, out, far } = one, start = place(0, 0, 0), way = (across: number, off: number, up: number): Triple => { const [x, y, z] = place(across, off, up); return [x - start[0], y - start[1], z - start[2]]; }, face = way(0, 1, 0);
  const at = ([across, up]: readonly [number, number], proud: number): Triple => place(across, out(up) + proud, up), inner = outline(one, 0), outer = outline(one, ring);
  solidFan(solid, inner.map((spot) => at(spot, -far)), face, { tag: tag(STUFF.rubble, 0, nook.back), colour: inside }, inner);
  if (far > 0) panel(solid, [at([-half, low], 0), at([half, low], 0), at([half, low], -far), at([-half, low], -far)], [0, 1, 0], [[-half, 0], [half, 0], [half, far], [-half, far]], { tag: tag(STUFF.slab, 0, nook.floor), colour: inside });
  inner.slice(1).forEach((to, i) => {
    const from = inner[i], a = outer[i], b = outer[i + 1];
    if (!from || !a || !b) return;
    const long = Math.max(shortest, Math.hypot(to[0] - from[0], to[1] - from[1])), skin = { tag: tag(STUFF.block, long), colour: toned(colour, i % 2 === 0 ? tones[0] : tones[1]) }, under = way(-from[0] - to[0], 0, spring * 2 - from[1] - to[1]);
    panel(solid, [at(from, deep), at(a, deep), at(b, deep), at(to, deep)], face, [[0, 0], [0, ring], [long, ring], [long, 0]], skin);
    for (const [near, back, held, tint] of far > 0 ? [[deep, -far * bend, nook.lip, skin.colour], [-far * bend, -far, nook.soffit, inside]] as const : [[deep, -thin, nook.lip, skin.colour]] as const) {
      panel(solid, [at(from, near), at(from, back), at(to, back), at(to, near)], under, [[0, -near], [0, -back], [long, -back], [long, -near]], { tag: tag(STUFF.block, long, held), colour: tint });
    }
    panel(solid, [at(a, deep), at(a, -into), at(b, -into), at(b, deep)], way(a[0] + b[0], 0, a[1] + b[1] - spring * 2), [[0, 0], [0, lip], [long, lip], [long, 0]], skin);
  });
}

const inHouse = ({ x, z, yaw }: VillageHouse): ((across: number, deep: number, y: number) => Triple) => {
  const cos = Math.cos(yaw), sin = Math.sin(yaw);
  return (across, deep, y) => [x + across * cos + deep * sin, y, z - across * sin + deep * cos];
};

function vaultsOf(track: Track, houses: readonly VillageHouse[]): { readonly end: readonly Vault[]; readonly slip: readonly Vault[]; readonly under: readonly { readonly house: VillageHouse; readonly vault: Vault }[] } {
  const { proud, end, slip, under, foot, far } = WORKS.arches, { batter, front } = WORKS.base, { terrace } = VILLAGE, stepped = houses.filter(({ row }) => row === 'climb'), last = axesAt(track, end.station);
  return {
    end: end.laterals.map((lateral): Vault => ({ ...end, far: 0, place: (across, out, up) => placeIn(last, -out, lateral + across, SEA_LEVEL + up), out: () => end.out })),
    slip: slip.stations.map((station): Vault => {
      const axes = axesAt(track, station), floor = quayAt(station), crest = terraceAt(station) + terrace.parapet, wall = along(terrace.front, station);
      return { ...slip, place: (across, out, up) => placeIn(axes, across, wall - out, floor + up), out: (up) => (crest - floor - up) * WORKS.batter + proud };
    }),
    under: under.flatMap(({ house: which, across: middle, half, spring }) => {
      const house = stepped[which], form = house && KIT_FORMS[house.kind];
      if (!house || !form) return [];
      const place = inHouse(house);
      return [{ house, vault: { half, spring, low: foot, far, place: (across: number, out: number, up: number) => place(middle + across, form.front + front + out, SEA_LEVEL + up), out: (up: number) => (house.y - SEA_LEVEL - up) * batter + proud } }];
    }),
  };
}

export type SliceSegment = readonly [from: readonly [number, number], to: readonly [number, number], out: readonly [number, number]];

export function sliceAt(shape: THREE.BufferGeometry, height: number): SliceSegment[] {
  const position = shape.getAttribute('position'), index = shape.getIndex(), total = index ? index.count : position.count, cut: SliceSegment[] = [];
  for (let i = 0; i < total; i += 3) {
    const corners = [0, 1, 2].map((k): Triple => {
      const at = index ? index.getX(i + k) : i + k;
      return [position.getX(at), position.getY(at), position.getZ(at)];
    }), [a, b, c] = corners;
    if (!a || !b || !c) continue;
    const met = corners.flatMap((from, k): [number, number][] => {
      const to = corners[(k + 1) % 3] ?? from;
      if (from[1] < height === to[1] < height) return [];
      const share = (height - from[1]) / (to[1] - from[1]);
      return [[lerp(from[0], to[0], share), lerp(from[2], to[2], share)]];
    }), [from, to] = met;
    if (!from || !to || Math.hypot(to[0] - from[0], to[1] - from[1]) < WORKS.plinth.least) continue;
    const nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), long = Math.hypot(nx, nz);
    if (long > WORKS.speck) cut.push([from, to, [nx / long, nz / long]]);
  }
  return cut;
}

export type HouseShape = (kind: number) => THREE.BufferGeometry | undefined;

const isSunk = ({ y, ground }: VillageHouse): boolean => ground - y > WORKS.plinth.sunk;

function footings(solid: Solid, houses: readonly VillageHouse[], shape: HouseShape, random: Random): void {
  const { proud, tall, slice, shortest, bevel, below, into, lip, tone } = WORKS.plinth;
  for (const house of houses) {
    const geometry = shape(house.kind);
    if (!geometry || !isSunk(house) || house.row !== 'front') continue;
    const cos = Math.cos(house.yaw), sin = Math.sin(house.yaw), high = house.ground + between(random, ...tall), low = house.ground - below, skin = { tag: tag(STUFF.rubble), colour: toned(WORKS.colours.plinth, between(random, ...tone)) };
    for (const [from, to, out] of sliceAt(geometry, house.ground - house.y + slice)) {
      const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (long < shortest) continue;
      const way = [(to[0] - from[0]) / long, (to[1] - from[1]) / long] as const, place = ([x, z]: readonly [number, number], stretch: number, off: number, y: number): Triple => {
        const px = x + way[0] * stretch + out[0] * off, pz = z + way[1] * stretch + out[1] * off;
        return [house.x + px * cos + pz * sin, y, house.z - px * sin + pz * cos];
      }, face: Triple = [out[0] * cos + out[1] * sin, 0, -out[0] * sin + out[1] * cos];
      const a = (off: number, y: number): Triple => place(from, -proud, off, y), b = (off: number, y: number): Triple => place(to, proud, off, y);
      panel(solid, [a(proud, low), a(proud, high - bevel), b(proud, high - bevel), b(proud, low)], face, [[0, low], [0, high], [long, high], [long, low]], skin);
      panel(solid, [a(proud, high - bevel), a(-into, high), b(-into, high), b(proud, high - bevel)], [face[0], 1, face[2]], [[0, 0], [0, lip], [long, lip], [long, 0]], skin);
    }
  }
}

function layBases(solid: Solid, houses: readonly VillageHouse[], vaults: ReturnType<typeof vaultsOf>['under'], random: Random): void {
  const { batter, side, front, back, sunk, lap, tone } = WORKS.base, { coping, colours, under } = WORKS;
  for (const house of houses) {
    const form = KIT_FORMS[house.kind];
    if (!form || house.row !== 'climb') continue;
    const place = inHouse(house), left = -form.left - side, right = form.right + side, near = form.front + front, far = -form.back * back, flat = house.y - sunk, up: Triple = [0, 1, 0], paving = { tag: tag(STUFF.slab), colour: colours.slab };
    const posts = ([[left, far], [left, near], [right, near], [right, far]] as const).reduce<Post[]>((made, [across, deep]) => {
      const [x, , z] = place(across, deep, 0), last = made.at(-1);
      return [...made, { station: house.station, x, z, run: last ? last.run + Math.hypot(x - last.x, z - last.z) : 0 }];
    }, []);
    raiseWall(solid, posts, { low: () => SEA_LEVEL - under, high: () => house.y - coping.tall + WORKS.tuck, skin: { tag: tag(STUFF.rubble), colour: toned(colours.base, between(random, ...tone)) }, batter, holes: vaults.filter((one) => one.house === house).map(({ vault: one }) => mouthOf(one)) });
    layCoping(solid, posts, random, { ...coping, deep: side + lap, top: () => house.y, colour: colours.coping });
    for (const [a, b, c, d] of [[[left, near], [left, form.front], [right, form.front], [right, near]], [[left, far], [-form.left, far], [-form.left, form.front], [left, form.front]], [[right, far], [form.right, far], [form.right, form.front], [right, form.front]]] as const) panel(solid, [place(...a, flat), place(...b, flat), place(...c, flat), place(...d, flat)], up, [a, b, c, d], paving);
  }
}

export function contactAt(houses: readonly VillageHouse[]): (x: number, y: number, z: number) => number {
  const { reach, dark, eaves, above } = WORKS.contact, rooms = houses.map(({ kind, x, z, yaw, ground }) => ({ x, z, ground, cos: Math.cos(yaw), sin: Math.sin(yaw), form: KIT_FORMS[kind] }));
  return (x, y, z) => rooms.reduce((light, room) => {
    if (!room.form) return light;
    const dx = x - room.x, dz = z - room.z, across = dx * room.cos - dz * room.sin, deep = dx * room.sin + dz * room.cos, { left, right, back, front } = room.form;
    const away = Math.hypot(Math.max(-left + eaves - across, across - right + eaves, 0), Math.max(-back + eaves - deep, deep - front + eaves, 0)), low = 1 - smoothstep(above[0], above[1], Math.abs(y - room.ground));
    return Math.min(light, 1 - dark * low * (1 - smoothstep(0, reach, away)));
  }, 1);
}

export function* layVillage(solid: Solid, track: Track, shape: HouseShape): Generator<void> {
  const random = seededRandom(WORKS.seed), { quay, terrace, stairs, from, rocks } = VILLAGE, { colours, coping, parapet, under, terrace: ledge } = WORKS, houses = villageHouses(track), vaults = vaultsOf(track, houses), { slip, ring } = WORKS.arches;
  const edge = pathOf(track, quay.edge), sill = pathOf(track, [[from, terrace.back[0][1]], quay.edge[0]]), stone = { tag: tag(STUFF.rubble), colour: colours.quay };
  for (const posts of [sill, edge]) {
    raiseWall(solid, posts, { low: () => SEA_LEVEL - under, high: (station) => quayAt(station) - coping.tall + WORKS.tuck, skin: stone });
    layCoping(solid, posts, random, { ...coping, top: quayAt, colour: colours.coping });
  }
  yield;
  layGround(solid, track, edgeSpans(quay.edge), (station) => Math.max(along(quay.back, station), along(terrace.front, station)), quayAt, colours.slab);
  layRamp(solid, track);
  const opens = (station: number): boolean => stairs.some((flight) => Math.abs(station - flight.station) < flight.wide / 2 / flight.arc), rim = pathOf(track, terrace.front, ledge.step).filter(({ station }) => slip.stations.every((at) => Math.abs(station - at) > slip.half + ring)), end = pathOf(track, [[from + ledge.start, terrace.back[0][1]], terrace.front[0]]), rubble = { tag: tag(STUFF.rubble), colour: colours.terrace };
  const crest = (station: number): number => terraceAt(station) + (opens(station) ? 0 : terrace.parapet - parapet.cap[1] + WORKS.tuck);
  for (const posts of [end, rim]) {
    raiseWall(solid, posts, { low: (station) => quayAt(station) - ledge.foot, high: crest, skin: rubble, holes: vaults.slip.map(mouthOf) });
    raiseWall(solid, posts, { low: (station) => terraceAt(station) - ledge.inner, high: crest, skin: rubble, inward: true, off: parapet.thick });
    yield;
    layCoping(solid, posts, random, { top: (station) => terraceAt(station) + terrace.parapet, tall: parapet.cap[1], deep: parapet.cap[0] - ledge.lap, long: parapet.long, tone: parapet.tone, proud: parapet.proud, chipped: ledge.chipped, colour: colours.coping, closed: true, skips: opens });
  }
  yield;
  layGround(solid, track, edgeSpans(terrace.front), (station) => along(terrace.back, station), terraceAt, colours.slab);
  for (const flight of stairs) climb(solid, track, flight);
  yield;
  layMole(solid, track, random);
  yield;
  for (const one of [...vaults.end, ...vaults.slip, ...vaults.under.map(({ vault: under }) => under)]) vault(solid, one);
  footings(solid, houses, shape, random);
  yield;
  layBases(solid, houses, vaults.under, random);
  yield;
  const shapes = Array.from({ length: WORKS.boulders.shapes }, () => boulder(random)), { size, sunk, tilt, middle, tone } = WORKS.boulders, turn = new THREE.Quaternion(), upright = new THREE.Euler();
  for (const [station, lateral, large] of rocks) {
    const [x, z] = spotAt(track, station, lateral), one = shapes[Math.floor(random() * shapes.length)], scale = large * between(random, ...size);
    if (!one) continue;
    turn.setFromEuler(upright.set((random() - 0.5) * tilt, random() * Math.PI * 2, (random() - 0.5) * tilt));
    append(solid, one, new THREE.Matrix4().compose(new THREE.Vector3(x, SEA_LEVEL + scale * (middle - between(random, ...sunk)), z), turn, new THREE.Vector3(scale, scale, scale)), { tag: tag(STUFF.rubble, 1), colour: toned(colours.rock, between(random, ...tone)) });
  }
}
