import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { decayed, FAR_SCAR, REJOINED, rejoined, RELAID, SCARS, type Relaid } from './aqueduct-losses.ts';
import { behindRing, broken, faceAt, ringNear, RUIN_WEAR, swell, voussoir } from './aqueduct-wear.ts';
import type { Kit, KitMesh } from './kit.ts';

export interface Run {
  readonly from: number;
  readonly to: number;
  readonly tone?: number;
}

export type Rest = () => Promise<void>;

export const STONES = {
  seed: { mix: [374761393, 668265263, 1274126177], shift: [13, 16] },
  slice: 220,
  corners: 9000,
  reach: 2,
  thin: 0.00001,
  facing: 0.7,
  sheet: 4096,
  inset: { metres: 0.068, most: 0.24 },
  split: { from: 0.68, chance: 0.42 },
  dressed: { tone: [0.46, 0.68], worn: 0.12, joint: [0.12, 0.38] },
  hidden: { tone: [0.32, 0.68] },
  worn: { own: 0.75, power: 2.5, least: 0.14 },
  loose: { worn: 0.6, tone: [0.2, 0.8] },
  joint: { metres: [9.5, 2.6], share: [0.62, 0.42], from: [0.3, 0.9], own: 0.3, turn: [9, 11] },
  soft: 0.88,
  raise: { share: 0.9, corners: 9 },
  backing: 0.06,
  bosses: { spots: [[14.75, 7.6], [18.3, 7.6], [14.75, 12.9], [17.9, 12.9], [-14.6, 7.9], [-20.3, 13.4], [-11.6, 15.3], [12, 15.3], [-20.6, 16.9], [-4.7, 18.1], [5.1, 18.1]], reach: 0.3, front: 2.86, sunk: 0.8 },
  courses: { waves: [[1.83, 0.082, 0.4], [4.9, 0.15, 2.1]], long: { metres: 4.4, most: 0.3, turn: 2.4 }, away: [0.25, 1.7], under: [17, 18.5], impost: [3.1, 3.6, 0.8] },
  lines: {
    at: [-18.38, -17.79, -17.17, -16.46, -15.86, -15.27, -14.69, -13.99, -13.44, -12.85, -12.17, -11.49, -10.81, -10.16, -9.56, -8.84, -8.27, -7.68, -7.06, -6.43, -5.73, -5.15, -4.49, -3.93, -3.3, -2.68, -2.03, -1.36, -0.79, -0.14, 0.49, 1.06, 1.69, 2.41, 3.1, 3.6, 4.31, 5.01, 5.6, 6.23, 6.92, 7.48, 8.18, 8.88, 9.42, 10.03, 10.71, 11.32, 11.88, 12.44, 13.1, 13.75, 14.47, 15.13, 15.7, 16.37, 16.94, 17.57, 18.15, 18.75],
    sag: [[0.045, 0.21, 1, 0], [0.028, 0.57, 0.3, 0], [0.012, 1.7, 0, 1]],
    inside: 0.12,
  },
  donor: { flat: 0.97, off: 0.06, tall: 2, again: 0.4 },
} as const;

const NORMAL = 127, UNIT = 32767, BYTE = 255, BITS = 8, SHORT = 65535;
export const SIZED = { whole: 1, split: -1 } as const;

function mixed(a: number, b: number): number {
  const { mix, shift } = STONES.seed, both = Math.imul(a + 1, mix[0]) ^ Math.imul(b + 1, mix[1]), value = Math.imul(both ^ (both >>> shift[0]), mix[2]);
  return (value ^ (value >>> shift[1])) >>> 0;
}
const byte = (value: number, at: number): number => ((value >>> (at * BITS)) & BYTE) / BYTE;
export const breath: Rest = () => new Promise((resolve) => { setTimeout(resolve); });

async function inSlices(runs: readonly Run[], rest: Rest, each: (run: Run) => void): Promise<void> {
  for (let at = 0; at < runs.length; at += STONES.slice) {
    runs.slice(at, at + STONES.slice).forEach(each);
    await rest();
  }
}

export function runsOf(index: ArrayLike<number>, count: number): Run[] {
  const steps = new Int32Array(count + 1), runs: Run[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] ?? 0, b = index[i + 1] ?? 0, c = index[i + 2] ?? 0, low = Math.min(a, b, c), high = Math.max(a, b, c);
    steps[low + 1] = (steps[low + 1] ?? 0) + 1;
    steps[high + 1] = (steps[high + 1] ?? 0) - 1;
  }
  for (let at = 0, held = 0, from = 0; at < count; at++) {
    held += steps[at + 1] ?? 0;
    if (held > 0) continue;
    runs.push({ from, to: at + 1 });
    from = at + 1;
  }
  return runs;
}

interface Parts {
  readonly places: Float32Array;
  readonly ways: Int8Array;
  readonly uvs: Float32Array;
  readonly count: number;
}

function partsOf(geometry: THREE.BufferGeometry): Parts {
  const { array: places, count } = geometry.getAttribute('position'), { array: ways } = geometry.getAttribute('normal'), { array: uvs } = geometry.getAttribute('uv');
  if (!(places instanceof Float32Array && ways instanceof Int8Array && uvs instanceof Float32Array)) throw new Error('The stones came in another shape');
  return { places, ways, uvs, count };
}

function facing(ways: Int8Array, { from, to }: Run): readonly [number, number, number] {
  let x = 0, y = 0, z = 0;
  for (let v = from; v < to; v++) {
    x += ways[v * 3] ?? 0;
    y += ways[v * 3 + 1] ?? 0;
    z += ways[v * 3 + 2] ?? 0;
  }
  const long = Math.max(Math.hypot(x, y, z), STONES.thin);
  return [x / long, y / long, z / long];
}

export async function arrises({ places, ways, count }: Pick<Parts, 'places' | 'ways' | 'count'>, runs: readonly Run[], rest: Rest = breath): Promise<Uint8Array> {
  const size = 2 ** Math.ceil(Math.log2(count * 2 + 2)), table = new Int32Array(size).fill(-1), sharp = new Uint8Array(count), turned = new Float32Array(count * 3), bits = new Int32Array(places.buffer, places.byteOffset, places.length);
  for (const run of runs) {
    const way = facing(ways, run);
    for (let v = run.from; v < run.to; v++) turned.set(way, v * 3);
  }
  for (let v = 0; v < count; v++) {
    if (v % STONES.corners === 0) await rest();
    const x = bits[v * 3] ?? 0, y = bits[v * 3 + 1] ?? 0, z = bits[v * 3 + 2] ?? 0;
    let slot = mixed(mixed(x, y), z) % size;
    for (let other = table[slot] ?? -1; other >= 0; other = table[slot] ?? -1) {
      if (bits[other * 3] === x && bits[other * 3 + 1] === y && bits[other * 3 + 2] === z && (turned[v * 3] ?? 0) * (turned[other * 3] ?? 0) + (turned[v * 3 + 1] ?? 0) * (turned[other * 3 + 1] ?? 0) + (turned[v * 3 + 2] ?? 0) * (turned[other * 3 + 2] ?? 0) < STONES.facing) sharp[v] = sharp[other] = 1;
      slot = (slot + 1) % size;
    }
    table[slot] = v;
  }
  return sharp;
}

function jointAt(x: number, y: number, z: number): number {
  const { metres, share, from, turn } = STONES.joint, broad = Math.PI * 2 / metres[0], fine = Math.PI * 2 / metres[1];
  return smoothstep(...from, 0.5 + (share[0] * swell(x * broad, y * broad, z * broad, turn[0]) + share[1] * swell(x * fine, y * fine, z * fine, turn[1])) / 2);
}

interface Marks {
  readonly stone: Int16Array;
  readonly kind: Uint8Array;
}

function mark({ places, ways, uvs }: Parts, run: Run, sharp: Uint8Array, loose: boolean, { stone, kind }: Marks): void {
  const { reach, thin, sheet, inset, split, dressed, hidden, worn, joint, soft } = STONES, { from, to } = run, count = to - from, way = facing(ways, run);
  let lowU = Infinity, highU = -Infinity, lowV = Infinity, highV = -Infinity, x = 0, y = 0;
  for (let v = from; v < to; v++) {
    const u = uvs[v * 2] ?? 0, w = uvs[v * 2 + 1] ?? 0;
    lowU = Math.min(lowU, u);
    highU = Math.max(highU, u);
    lowV = Math.min(lowV, w);
    highV = Math.max(highV, w);
    x += (places[v * 3] ?? 0) / count;
    y += (places[v * 3 + 1] ?? 0) / count;
  }
  const midU = (lowU + highU) / 2, midV = (lowV + highV) / 2, halfU = (highU - lowU) / 2, halfV = (highV - lowV) / 2, seed = mixed(Math.round(midU * sheet), Math.round(midV * sheet));
  if (halfU < thin || halfV < thin) {
    for (let v = from; v < to; v++) {
      stone.set([0, 0, UNIT, UNIT], v * 4);
      kind.set([BYTE / 2, BYTE / 2, BYTE / 2, 0], v * 4);
      way.forEach((share, k) => { places[v * 3 + k] = (places[v * 3 + k] ?? 0) - share * STONES.backing; });
    }
    return;
  }
  const along = [0, 0, 0], rise = [0, 0, 0];
  let wide = 0, high = 0;
  for (let v = from; v < to; v++) {
    const s = ((uvs[v * 2] ?? 0) - midU) / halfU, t = ((uvs[v * 2 + 1] ?? 0) - midV) / halfV;
    wide += s * s;
    high += t * t;
    for (let k = 0; k < 3; k++) {
      along[k] = (along[k] ?? 0) + s * (places[v * 3 + k] ?? 0);
      rise[k] = (rise[k] ?? 0) + t * (places[v * 3 + k] ?? 0);
    }
  }
  const halfLong = Math.hypot(...along) / wide, halfHigh = Math.hypot(...rise) / high, front = Math.abs(way[2]) > Math.abs(way[0]) + Math.abs(way[1]);
  const reachAlong = (outX: number, outY: number): number => 2 * (Math.abs((along[0] ?? 0) * outX + (along[1] ?? 0) * outY) / wide + Math.abs((rise[0] ?? 0) * outX + (rise[1] ?? 0) * outY) / high);
  const ring = !loose && (front ? voussoir(x, y, reachAlong) : ringNear(x, y) !== undefined), tone = run.tone ?? (loose ? lerp(...STONES.loose.tone, byte(seed, 0)) : ring ? lerp(...dressed.tone, byte(seed, 0)) : front ? byte(seed, 0) : lerp(...hidden.tone, byte(seed, 0)));
  const rough = loose ? STONES.loose.worn : ring ? dressed.worn : Math.max(worn.least, worn.own * byte(seed, 2) ** worn.power, broken(x, y), decayed(x, y)), cut = !loose && front && !ring && byte(seed, 3) < split.chance;
  const lift = count < STONES.raise.corners ? 0 : STONES.raise.share;
  let crest = -Infinity;
  for (let v = from; v < to; v++) crest = Math.max(crest, way[0] * (places[v * 3] ?? 0) + way[1] * (places[v * 3 + 1] ?? 0) + way[2] * (places[v * 3 + 2] ?? 0));
  const keptU = 1 - Math.min(inset.metres / Math.max(halfLong, thin), inset.most), keptV = 1 - Math.min(inset.metres / Math.max(halfHigh, thin), inset.most), sizeS = Math.min(halfLong / reach, 1) * (cut && halfLong > split.from ? SIZED.split : SIZED.whole), sizeT = Math.min(halfHigh / reach, 1) * (cut && halfHigh > split.from ? SIZED.split : SIZED.whole);
  for (let v = from; v < to; v++) {
    const s = ((uvs[v * 2] ?? 0) - midU) / halfU, t = ((uvs[v * 2 + 1] ?? 0) - midV) / halfV, edge = sharp[v] === 1 || loose;
    const open = edge ? 0 : ring ? lerp(...dressed.joint, byte(seed, 1)) : clamp(jointAt(places[v * 3] ?? 0, places[v * 3 + 1] ?? 0, places[v * 3 + 2] ?? 0) + (byte(seed, 1) - 0.5) * joint.own, 0, 1);
    stone.set([Math.round(s * UNIT), Math.round(t * UNIT), Math.round(sizeS * UNIT), Math.round(sizeT * UNIT)], v * 4);
    kind.set([Math.round(tone * BYTE), Math.round(byte(seed, 1) * BYTE), Math.round(rough * BYTE), Math.round(open * BYTE)], v * 4);
    uvs[v * 2] = midU + s * halfU * keptU;
    uvs[v * 2 + 1] = midV + t * halfV * keptV;
    if (edge) continue;
    const flat = soft * (1 - open), up = (front && !ring && behindRing(places[v * 3] ?? 0, places[v * 3 + 1] ?? 0) ? 0 : lift) * (1 - open) * (crest - way[0] * (places[v * 3] ?? 0) - way[1] * (places[v * 3 + 1] ?? 0) - way[2] * (places[v * 3 + 2] ?? 0));
    way.forEach((share, k) => {
      ways[v * 3 + k] = Math.round(lerp(ways[v * 3 + k] ?? 0, share * NORMAL, flat));
      places[v * 3 + k] = (places[v * 3 + k] ?? 0) + share * up;
    });
  }
}

export async function markStones(geometry: THREE.BufferGeometry, runs: readonly Run[], sharp: Uint8Array, loose = false, rest: Rest = breath): Promise<void> {
  const parts = partsOf(geometry), marks: Marks = { stone: new Int16Array(parts.count * 4), kind: new Uint8Array(parts.count * 4) };
  await inSlices(runs, rest, (run) => mark(parts, run, sharp, loose, marks));
  geometry.setAttribute('aStone', new THREE.BufferAttribute(marks.stone, 4, true));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(marks.kind, 4, true));
}

interface Donor extends Run {
  readonly low: readonly [number, number];
  readonly high: readonly [number, number];
  readonly face: number;
}

function donorsOf(geometry: THREE.BufferGeometry, runs: readonly Run[]): Donor[] {
  const { flat, off } = STONES.donor, { places, ways, uvs } = partsOf(geometry), donors: Donor[] = [];
  for (const run of runs) {
    let lowX = Infinity, highX = -Infinity, lowY = Infinity, highY = -Infinity, front = -Infinity, lowU = Infinity, highU = -Infinity;
    for (let v = run.from; v < run.to; v++) {
      const x = places[v * 3] ?? 0, y = places[v * 3 + 1] ?? 0, u = uvs[v * 2] ?? 0;
      lowX = Math.min(lowX, x);
      highX = Math.max(highX, x);
      lowY = Math.min(lowY, y);
      highY = Math.max(highY, y);
      front = Math.max(front, places[v * 3 + 2] ?? 0);
      lowU = Math.min(lowU, u);
      highU = Math.max(highU, u);
    }
    const middle = (lowX + highX) / 2, course = (lowY + highY) / 2;
    if (highU - lowU > STONES.thin && facing(ways, run)[2] > flat && Math.abs(front - faceAt(course)) < off && !voussoir(middle, course, () => highY - lowY)) donors.push({ ...run, low: [lowX, lowY], high: [highX, highY], face: faceAt(course) });
  }
  return donors;
}

interface Laid {
  readonly geometry: THREE.BufferGeometry;
  readonly runs: readonly Run[];
}

export async function layStones(geometry: THREE.BufferGeometry, runs: readonly Run[], laid: readonly Relaid[], rest: Rest = breath): Promise<Laid> {
  const { tall, again } = STONES.donor, donors = donorsOf(geometry, runs), index = geometry.getIndex(), sizes = donors.map(({ low, high }) => [high[0] - low[0], high[1] - low[1]] as const), used = donors.map(() => 0);
  if (!index || !donors[0]) return { geometry, runs };
  await rest();
  const picks: { readonly donor: Donor; readonly block: Relaid }[] = [];
  for (const block of laid) {
    const [from, to, low, high] = block;
    let best = 0, least = Infinity;
    sizes.forEach(([wide, deep], i) => {
      const off = Math.abs(wide - to + from) + tall * Math.abs(deep - high + low) + again * (used[i] ?? 0);
      if (off < least) [least, best] = [off, i];
    });
    used[best] = (used[best] ?? 0) + 1;
    picks.push({ donor: donors[best] ?? donors[0], block });
  }
  await rest();
  const { count } = geometry.getAttribute('position'), more = picks.reduce((sum, { donor }) => sum + donor.to - donor.from, 0), owner = new Int32Array(count).fill(-1), faces = new Map<number, number[]>();
  for (const { donor } of picks) owner.fill(donor.from, donor.from, donor.to);
  for (const from of new Set(picks.map(({ donor }) => donor.from))) faces.set(from, []);
  for (let i = 0; i < index.count; i++) {
    const corner = index.getX(i), from = owner[corner] ?? -1;
    if (from >= 0) faces.get(from)?.push(corner - from);
  }
  const made = new THREE.BufferGeometry(), corners: number[] = [], added: Run[] = [];
  for (const [name, { array, itemSize, normalized }] of Object.entries(geometry.attributes)) {
    const Kind = array.constructor as new (length: number) => typeof array, grown = new Kind((count + more) * itemSize);
    grown.set(array);
    let at = count;
    for (const { donor, block: [from, to, low, high, , back] } of picks) for (let v = donor.from; v < donor.to; v++, at++) {
      for (let k = 0; k < itemSize; k++) grown[at * itemSize + k] = array[v * itemSize + k] ?? 0;
      if (name !== 'position') continue;
      grown[at * 3] = from + ((array[v * 3] ?? 0) - donor.low[0]) / (donor.high[0] - donor.low[0]) * (to - from);
      grown[at * 3 + 1] = low + ((array[v * 3 + 1] ?? 0) - donor.low[1]) / (donor.high[1] - donor.low[1]) * (high - low);
      grown[at * 3 + 2] = faceAt((low + high) / 2) + (array[v * 3 + 2] ?? 0) - donor.face - back;
    }
    made.setAttribute(name, new THREE.BufferAttribute(grown, itemSize, normalized));
  }
  let at = count;
  for (const { donor, block } of picks) {
    for (const corner of faces.get(donor.from) ?? []) corners.push(at + corner);
    added.push({ from: at, to: at + donor.to - donor.from, tone: block[4] });
    at += donor.to - donor.from;
  }
  const whole = count + more > SHORT ? new Uint32Array(index.count + corners.length) : new Uint16Array(index.count + corners.length);
  whole.set(index.array);
  whole.set(corners, index.count);
  made.setIndex(new THREE.BufferAttribute(whole, 1));
  return { geometry: made, runs: [...runs, ...added] };
}

export function courseOf(x: number, y: number, up: number): number {
  const { at, sag, inside } = STONES.lines, flat = y - up * inside - sag.reduce((sum, [most, along, turn, high]) => sum + most * Math.sin(x * along + turn + y * high), 0), found = at.findIndex((line) => line > flat);
  return found < 0 ? at.length : found;
}

export function courseShare(x: number, y: number): number {
  const { away, under, impost } = STONES.courses;
  let share = (1 - smoothstep(...under, y)) * smoothstep(0, impost[2], Math.max(impost[0] - y, y - impost[1], 0)) * (1 - broken(x, y)) * (1 - decayed(x, y));
  for (const [middle, spring, radius, deep] of RUIN_WEAR.rings) share *= smoothstep(...away, (y > spring ? Math.hypot(x - middle, y - spring) - deep : Math.abs(x - middle)) - radius);
  return share;
}

export function courseShift(x: number, y: number, course: number): readonly [number, number] {
  const { waves, long } = STONES.courses, share = courseShare(x, y);
  if (share <= 0) return [0, 0];
  return [share * long.most * Math.sin(x * Math.PI * 2 / long.metres + course * long.turn), share * waves.reduce((sum, [metres, most, turn]) => sum + most * Math.sin(y * Math.PI * 2 / metres + turn), 0)];
}

export async function shiftCourses(geometry: THREE.BufferGeometry, runs: readonly Run[], rest: Rest = breath): Promise<void> {
  const { bosses } = STONES, { places, ways } = partsOf(geometry);
  await inSlices(runs, rest, ({ from, to }) => {
    let low = Infinity, high = -Infinity, x = 0, deep = -Infinity;
    for (let v = from; v < to; v++) {
      low = Math.min(low, places[v * 3 + 1] ?? 0);
      high = Math.max(high, places[v * 3 + 1] ?? 0);
      x += (places[v * 3] ?? 0) / (to - from);
      deep = Math.max(deep, places[v * 3 + 2] ?? 0);
    }
    const middle = (low + high) / 2, course = courseOf(x, middle, facing(ways, { from, to })[1]), sunk = deep > bosses.front && bosses.spots.some(([bossX, bossY]) => Math.abs(x - bossX) < bosses.reach && Math.abs(middle - bossY) < bosses.reach) ? bosses.sunk : 0;
    for (let v = from; v < to; v++) {
      const [along, up] = courseShift(places[v * 3] ?? 0, places[v * 3 + 1] ?? 0, course);
      places[v * 3] = (places[v * 3] ?? 0) + along;
      places[v * 3 + 1] = (places[v * 3 + 1] ?? 0) + up;
      places[v * 3 + 2] = (places[v * 3 + 2] ?? 0) - sunk;
    }
  });
}

export function rejoin(sharp: Uint8Array, places: ArrayLike<number>): void {
  for (let v = 0; v < sharp.length; v++) {
    const x = places[v * 3] ?? 0, y = places[v * 3 + 1] ?? 0;
    if (sharp[v] === 1 && (places[v * 3 + 2] ?? 0) > faceAt(y) - REJOINED.skin && rejoined(x, y)) sharp[v] = 0;
  }
}

export async function freeEdges(geometry: THREE.BufferGeometry, runs: readonly Run[], rest: Rest = breath): Promise<Uint8Array> {
  const parts = partsOf(geometry), sharp = await arrises(parts, runs, rest);
  rejoin(sharp, parts.places);
  return sharp;
}

const FAR_RELAID: readonly Relaid[] = [...RELAID, ...SCARS.flatMap(({ blocks }) => blocks.map((block): Relaid => [...block, FAR_SCAR.tone, FAR_SCAR.back]))];

async function dress(name: string, bare: THREE.BufferGeometry, rest: Rest): Promise<THREE.BufferGeometry> {
  const index = bare.getIndex(), loose = !RUIN_WEAR.pieces.some(([piece]) => piece === name);
  if (!index) throw new Error(`The stones of ${name} have no faces`);
  const found = runsOf(index.array, bare.getAttribute('position').count);
  await rest();
  const { geometry, runs } = loose ? { geometry: bare, runs: found } : await layStones(bare, found, name === 'far' ? FAR_RELAID : RELAID, rest);
  await rest();
  const sharp = await freeEdges(geometry, runs, rest);
  await rest();
  if (!loose) await shiftCourses(geometry, runs, rest);
  await markStones(geometry, runs, sharp, loose, rest);
  return geometry;
}

export async function dressKit(kit: Kit, rest: Rest = breath): Promise<Kit> {
  const made = new Map<string, readonly KitMesh[]>();
  for (const [name, meshes] of kit) {
    const dressed: KitMesh[] = [];
    for (const { material, geometry } of meshes) dressed.push({ material, geometry: await dress(name, geometry, rest) });
    made.set(name, dressed);
  }
  return made;
}
