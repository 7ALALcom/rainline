import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import type { Track } from '../../../sim/track.ts';
import { Solid, type Skin, type Triple } from './solid.ts';
import { edgeAt, quayAt, spotAt, VILLAGE } from './village-plan.ts';
import { append, headingAt, panel, STUFF } from './village-works.ts';

export type Lying = 'afloat' | 'cove' | 'slip' | 'over';
export type Skiff = readonly [lying: Lying, station: number, inside: number, turn: number, size: number, hull: number, trim: number];

export const SKIFFS = {
  shape: { long: 4.4, wide: 1.6, deep: 0.62, ribs: 8, planks: 3, sheer: 0.34, full: 2.4, thick: 0.93, floor: 0.09, rocker: [0.62, 4], flare: [0.7, 2], flat: 0.5 },
  gunwale: { tall: 0.13, out: 0.045, in: 0.06, up: 0.02 },
  benches: { along: [-0.95, 0.25, 1.2], wide: 0.24, thick: 0.045, up: 0.7, fit: 1.72 },
  draught: 0.17,
  keel: 0.03,
  heel: 0.13,
  inside: [0.35, 0.27, 0.185],
  bench: [0.42, 0.32, 0.21],
  wear: 0.4,
  paints: [[0.035, 0.095, 0.17], [0.33, 0.06, 0.04], [0.04, 0.12, 0.135], [0.5, 0.47, 0.41], [0.38, 0.22, 0.06], [0.045, 0.11, 0.085], [0.42, 0.16, 0.08]],
  boats: [
    ['afloat', 1809.4, -3.6, 0.12, 1.02, 3, 0], ['afloat', 1812.3, -3.3, -0.16, 0.92, 1, 3], ['afloat', 1826.6, -3.2, 0.1, 1, 0, 3], ['afloat', 1837.2, -3.5, -0.08, 1.04, 4, 3], ['afloat', 1851.7, -1.9, 1.56, 0.92, 2, 3], ['afloat', 1862, -3.3, 0.04, 1, 5, 3],
    ['afloat', 1884.4, -3.4, 0.14, 0.94, 6, 3], ['afloat', 1894.2, -3.5, -0.1, 1.05, 3, 1], ['afloat', 1911.8, -3.3, 0.06, 0.98, 0, 3], ['afloat', 1916.2, -3.5, -0.08, 1.04, 1, 3], ['afloat', 1937.4, -3.3, 0.08, 1, 4, 0],
    ['afloat', 1943.4, -3.5, -0.14, 0.95, 2, 3], ['afloat', 1957.6, -3.3, 0.1, 1.02, 3, 2], ['afloat', 1964.4, -3.2, -0.1, 0.94, 6, 3], ['afloat', 1980.4, -3.1, 0.12, 1, 0, 3], ['afloat', 1987.2, -3, -0.06, 0.92, 1, 3], ['afloat', 1997.4, -2.9, 0.1, 0.96, 5, 3], ['cove', 2021.2, -37.2, 1.62, 0.96, 0, 3],
    ['slip', 1868.2, -3.6, 1.45, 1, 3, 0], ['slip', 1872.8, -5.2, 1.62, 1.06, 1, 3], ['slip', 1877.2, -3.2, 1.5, 0.96, 2, 3],
    ['over', 1828.4, 1.75, 0.12, 1, 0, 3], ['over', 1899.5, 1.7, -0.1, 1.02, 1, 3], ['over', 1979.2, 1.65, 0.1, 0.94, 5, 3],
  ] as readonly Skiff[],
} as const;

export interface SkiffParts {
  readonly outside: THREE.BufferGeometry;
  readonly inside: THREE.BufferGeometry;
  readonly rim: THREE.BufferGeometry;
  readonly benches: THREE.BufferGeometry;
}

const { long, wide, deep, ribs, planks, sheer, full, thick, floor, rocker, flare, flat } = SKIFFS.shape;

export const floats = ({ skiff: [lying] }: Pick<SkiffPlace, 'skiff'>): boolean => lying === 'afloat' || lying === 'cove';
const startOf = (lying: Lying, station: number): number => (lying === 'cove' ? 0 : lying === 'slip' ? VILLAGE.slip.inner : edgeAt(station));

export const beamAt = (share: number): number => wide / 2 * Math.max(0, 1 - Math.abs(share * 2 - 1) ** full);
export const railAt = (share: number): number => deep + sheer * (share * 2 - 1) ** 2;

function shell(scale: number, lift: number, inward: boolean): THREE.BufferGeometry {
  const positions: number[] = [], indices: number[] = [], row = planks * 2 + 1;
  for (let i = 0; i <= ribs; i++) for (let k = 0; k < row; k++) {
    const share = i / ribs, side = (k - planks) / planks, keel = lift + sheer * rocker[0] * (share * 2 - 1) ** rocker[1];
    positions.push(beamAt(share) * scale * Math.sign(side) * Math.abs(side) ** flare[0], lerp(keel, railAt(share), Math.abs(side) ** flare[1]), lerp(-long / 2, long / 2, share) * (inward ? scale : 1));
  }
  for (let i = 0; i < ribs; i++) for (let k = 0; k < row - 1; k++) {
    const at = i * row + k, corners = [at, at + row, at + 1, at + 1, at + row, at + row + 1];
    indices.push(...(inward ? corners : corners.reverse()));
  }
  const made = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)).setIndex(indices);
  made.computeVertexNormals();
  const normal = made.getAttribute('normal'), turn = inward ? 1 : -1;
  for (let i = 0; i < normal.count; i++) if (Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)) < flat) normal.setXYZ(i, 0, turn, 0);
  return made;
}

export function skiffParts(): SkiffParts {
  const rim = new Solid(), seats = new Solid(), { tall, out, in: within, up: top } = SKIFFS.gunwale, { along, wide: board, thick: plank, up, fit } = SKIFFS.benches;
  const rail = (share: number, side: number, off: number, y: number): Triple => [(beamAt(share) + off) * side, railAt(share) + y, lerp(-long / 2, long / 2, share) + (share === 0 ? -off : share === 1 ? off : 0)];
  for (let i = 0; i < ribs; i++) for (const side of [-1, 1]) {
    const a = i / ribs, b = (i + 1) / ribs;
    panel(rim, [rail(a, side, out, -tall), rail(a, side, out, top), rail(b, side, out, top), rail(b, side, out, -tall)], [side, 0, 0], [], {});
    panel(rim, [rail(a, side, out, top), rail(a, side, -within, top), rail(b, side, -within, top), rail(b, side, out, top)], [0, 1, 0], [], {});
  }
  for (const z of along) {
    const share = z / long + 0.5, y = lerp(floor, railAt(share), up);
    seats.box({ x: 0, y, z, yaw: 0, size: [beamAt(share) * fit, plank, board] });
  }
  return { outside: shell(1, 0, false), inside: shell(thick, floor, true), rim: rim.geometry(), benches: seats.geometry() };
}

export interface SkiffPlace {
  readonly skiff: Skiff;
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export function skiffPlaces(track: Track): SkiffPlace[] {
  return SKIFFS.boats.map((skiff) => {
    const [lying, station, inside, , size] = skiff, { slip } = VILLAGE, lateral = startOf(lying, station) + inside, [x, z] = spotAt(track, station, lateral), share = (lateral - slip.inner) / (slip.outer - slip.inner);
    const y = floats({ skiff }) ? SEA_LEVEL - SKIFFS.draught * size : lying === 'slip' ? lerp(quayAt(station), SEA_LEVEL + slip.low, share) + SKIFFS.keel : quayAt(station) + railAt(1) * size;
    return { skiff, x, y, z };
  });
}

function poseOf(track: Track, { skiff, x, y, z }: SkiffPlace): THREE.Matrix4 {
  const [lying, station, , turn, size] = skiff, { slip } = VILLAGE, heading = headingAt(track, station) + (floats({ skiff }) ? turn + Math.PI / 2 : turn), pose = new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY(heading));
  if (lying === 'slip') pose.multiply(new THREE.Matrix4().makeRotationX(-Math.atan2(quayAt(station) - SEA_LEVEL - slip.low, slip.inner - slip.outer))).multiply(new THREE.Matrix4().makeRotationZ(SKIFFS.heel));
  if (lying === 'over') pose.multiply(new THREE.Matrix4().makeRotationZ(Math.PI));
  return pose.scale(new THREE.Vector3(size, size, size));
}

export function laySkiffs(solid: Solid, track: Track): void {
  const { outside, inside, rim, benches } = skiffParts(), { paints, wear, bench } = SKIFFS;
  skiffPlaces(track).forEach((place, i) => {
    const [lying, , , , , hull, trim] = place.skiff, pose = poseOf(track, place), key = floats(place) ? (i + 1) / (SKIFFS.boats.length + 1) : 0, coat = (colour: Triple, worn = 0): Skin => ({ tag: [STUFF.paint, 0, worn, key], colour });
    append(solid, outside, pose, coat(paints[hull] ?? paints[0], wear));
    append(solid, rim, pose, coat(paints[trim] ?? paints[0]));
    if (lying === 'over') return;
    append(solid, inside, pose, coat(SKIFFS.inside, wear));
    append(solid, benches, pose, coat(bench));
  });
}
