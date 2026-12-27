import * as THREE from 'three';
import { frameAlong, type Track } from '../../../sim/track.ts';
import { between, seededRandom, type Random } from '../random.ts';
import { breaksAt, PLATE_FLIP } from './plate-dust.ts';
import type { Tile } from './tiles.ts';

export const CRUMBS = {
  seed: 7717,
  every: 2,
  late: [0.04, 0.18],
  out: [-3, 3],
  on: [-2.5, 1.5],
  up: [1.5, 5.2],
  size: { from: 0.03, to: 0.23, small: 2.4, flat: [0.5, 1] },
  spin: [3, 10],
  axis: [1, 0.4, 1],
  above: 0.3,
  sinks: 0.7,
  falls: 9.81,
  layers: [0.03, 0.12, 0.12, 0.21],
  rough: { seed: 9302, least: 0.68, most: 1.12, grid: 1000 },
} as const;

type Triple = readonly [number, number, number];

export interface Crumb {
  readonly at: Triple;
  readonly fly: Triple;
  readonly size: Triple;
  readonly axis: Triple;
  readonly spin: number;
  readonly released: number;
  readonly lasts: number;
  readonly seed: number;
  readonly deep: number;
}

const pick = (random: Random, [low, high]: readonly [number, number]): number => between(random, low, high);

export function planCrumbs(track: Track, plates: readonly Tile[]): Crumb[] {
  const { seed, every, late, out, on, up, size, spin, axis: lean, above, sinks, falls, layers } = CRUMBS, random = seededRandom(seed), frame = { x: 0, z: 0, tx: 0, tz: 1, nx: 1, nz: 0 };
  return plates.filter((_, at) => at % every === 0).map(({ x, y, z, station, delay, size: [wide, , long] }) => {
    const { nx, nz, tx, tz } = frameAlong(track, station, frame), big = size.from + (size.to - size.from) * random() ** size.small, side = (random() - 0.5) * wide, along = (random() - 0.5) * long, [outwards, onwards, rises] = [pick(random, out), pick(random, on), pick(random, up)];
    const [ax, ay, az] = lean.map((most) => between(random, -most, most)), axis = new THREE.Vector3(ax, ay, az || 1).normalize(), drop = above + big * sinks;
    return {
      at: [x + nx * side + tx * along, y + above, z + nz * side + tz * along], fly: [nx * outwards + tx * onwards, rises, nz * outwards + tz * onwards], size: [big, big * pick(random, size.flat), big * pick(random, size.flat)], axis: [axis.x, axis.y, axis.z],
      spin: pick(random, spin), released: breaksAt(station + delay) + PLATE_FLIP * pick(random, late), lasts: (rises + Math.sqrt(rises ** 2 + 2 * falls * drop)) / falls, seed: random(), deep: layers[Math.floor(random() * layers.length)] ?? layers[1],
    };
  });
}

const spot = new THREE.Vector3(), turned = new THREE.Quaternion(), way = new THREE.Vector3(), scale = new THREE.Vector3();

export function crumbMatrix({ at, fly, size, axis, spin }: Crumb, age: number, into: THREE.Matrix4): THREE.Matrix4 {
  spot.set(at[0] + fly[0] * age, at[1] + fly[1] * age - CRUMBS.falls / 2 * age * age, at[2] + fly[2] * age);
  return into.compose(spot, turned.setFromAxisAngle(way.set(...axis), spin * age), scale.set(...size));
}

export function crumbShape(): THREE.BufferGeometry {
  const { seed, least, most, grid } = CRUMBS.rough, shape = new THREE.IcosahedronGeometry(1, 0), spots = shape.getAttribute('position'), random = seededRandom(seed), reach = new Map<string, number>();
  for (let i = 0; i < spots.count; i++) {
    const at = [spots.getX(i), spots.getY(i), spots.getZ(i)] as const, name = at.map((part) => Math.round(part * grid)).join(' '), long = reach.get(name) ?? between(random, least, most);
    reach.set(name, long);
    spots.setXYZ(i, at[0] * long, at[1] * long, at[2] * long);
  }
  shape.deleteAttribute('uv');
  shape.computeVertexNormals();
  return shape;
}

export interface CrumbField {
  readonly mesh: THREE.InstancedMesh;
  update(now: number | null): void;
}

export function crumbField(crumbs: readonly Crumb[], material: THREE.Material): CrumbField {
  const shape = crumbShape(), own = new THREE.InstancedBufferAttribute(new Float32Array(crumbs.length * 2), 2).setUsage(THREE.DynamicDrawUsage), matrix = new THREE.Matrix4();
  shape.setAttribute('aCrumb', own);
  const mesh = new THREE.InstancedMesh(shape, material, crumbs.length);
  mesh.name = 'plate-crumbs';
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = mesh.visible = false;
  return {
    mesh,
    update(now) {
      let count = 0;
      if (now !== null) for (const crumb of crumbs) {
        const age = now - crumb.released;
        if (age <= 0 || age >= crumb.lasts) continue;
        own.setXY(count, crumb.seed, crumb.deep);
        mesh.setMatrixAt(count++, crumbMatrix(crumb, age, matrix));
      }
      mesh.visible = count > 0;
      if (count === 0) return;
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = own.needsUpdate = true;
    },
  };
}
