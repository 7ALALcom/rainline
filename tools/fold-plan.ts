import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FOLD, foldLamps, foldLots } from '../sim/mirage/fold.ts';
import { foldCross } from '../sim/mirage/fold-ride.ts';
import { SKY_PHOTO } from '../src/render/sky-photo.ts';
import { mirageAssets } from '../src/world/mirage/assets.ts';
import { foldBarriersGeometry, foldDeckGeometry } from '../src/world/mirage/fold-deck.ts';
import { foldFoundation, foldHouse } from '../src/world/mirage/fold-houses.ts';
import { foldMatrix } from '../src/world/mirage/fold-layout.ts';
import { FOLD_FIELD } from '../src/world/mirage/fold-light.ts';
import { foldSheet, STREET } from '../src/world/mirage/fold-street.ts';
import { NIGHT as CITY } from '../src/world/mirage/night.ts';
import { NIGHT_HILLS } from '../src/world/mirage/night-hills.ts';
import { NIGHT_SKY } from '../src/world/mirage/sky.ts';
import { TOWN_BAYS } from '../src/world/mirage/town-bays.ts';
import { BAKE_PLAN, BAKE_WORLD, type Soup } from './mirage-plan.ts';

const BAKE = {
  asphalt: [0.095, 0.094, 0.09],
  paving: [0.23, 0.2, 0.18],
  concrete: [0.25, 0.22, 0.19],
  paint: 0.56,
  window: [0.53, 0.32, 0.17],
  candle: 230,
  inside: 0.23,
  margin: 12,
  rideMargin: 4,
  rideHeight: [-3, 6],
  reach: 72,
} as const;

const { track } = BAKE_WORLD;
const point = new THREE.Vector3();
type Triple = readonly [number, number, number];
const components = ({ x, y, z }: THREE.Vector3): Triple => [x, y, z];

export function foldScene(): Soup {
  const soup: Soup = { corners: [], paint: [], glow: [] }, sites = foldLots();
  const face = (a: Triple, b: Triple, c: Triple, paint: Triple, glow: Triple = [0, 0, 0]): void => {
    soup.corners.push(...a, ...b, ...c);
    soup.paint.push(...paint);
    soup.glow.push(...glow);
  };
  const sheet = foldSheet(track);
  sheet.update(FOLD.sweep[1] + FOLD.lag);
  const surface = sheet.geometry.getAttribute('position'), uv = sheet.geometry.getAttribute('uv'), triangles = sheet.geometry.getIndex();
  if (!triangles) throw new Error('Missing street triangles');
  const floor = (i: number): Triple => components(point.fromBufferAttribute(surface, triangles.getX(i)));
  for (let k = 0; k < triangles.count; k += 3) {
    const centroid = (read: (i: number) => number): number => (read(triangles.getX(k)) + read(triangles.getX(k + 1)) + read(triangles.getX(k + 2))) / 3;
    const across = centroid((i) => uv.getX(i)), along = centroid((i) => uv.getY(i));
    const cross = along >= 0 && Math.abs(along - Math.round(along / FOLD.crossing) * FOLD.crossing) < STREET.crossing;
    const road = FOLD.streets.some((centre) => Math.abs(centre - across) < (centre === FOLD.streets[2] ? FOLD.boulevard.edge : STREET.edge));
    face(floor(k), floor(k + 1), floor(k + 2), road || cross ? BAKE.asphalt : BAKE.paving);
  }
  const crossing = (geometry: THREE.BufferGeometry, paint: Triple): void => {
    const index = geometry.getIndex(), position = geometry.getAttribute('position'), count = index?.count ?? position.count;
    if (!count || count % 3 !== 0) throw new Error('Missing crossing triangles');
    const corner = (k: number): Triple => components(point.fromBufferAttribute(position, index?.getX(k) ?? k));
    for (let k = 0; k < count; k += 3) face(corner(k), corner(k + 1), corner(k + 2), paint);
  };
  crossing(foldDeckGeometry(track), BAKE.asphalt);
  crossing(foldBarriersGeometry(track), BAKE.concrete);
  sites.forEach((site, i) => {
    const { name, scale, colour } = foldHouse(i, sites.length), model = mirageAssets().town.kit.get(`${name}-near`)?.[0];
    if (!model) throw new Error(`No bake mesh for ${name}`);
    const geometry = foldFoundation(model.geometry), matrix = foldMatrix(track, site).scale(new THREE.Vector3(...scale));
    const index = geometry.getIndex(), pos = geometry.getAttribute('position'), tone = geometry.getAttribute('color');
    if (!index || !tone) throw new Error(`Missing triangles or window masks in ${name}`);
    const corner = (k: number): Triple => components(point.fromBufferAttribute(pos, index.getX(k)).applyMatrix4(matrix));
    const wall = components(point.set(...colour).multiplyScalar(BAKE.paint));
    for (let k = 0; k < index.count; k += 3) {
      const window = [k, k + 1, k + 2].every((at) => tone.getZ(index.getX(at)) > TOWN_BAYS.glass);
      face(corner(k), corner(k + 1), corner(k + 2), wall, window ? BAKE.window : undefined);
    }
  });
  if (!soup.glow.some((value) => value > 0)) throw new Error('The folded windows are dark');
  return soup;
}

export function foldPlan() {
  const { from, to, lamp, hinge, radius } = FOLD;
  const { pitch, floor, height, mark } = FOLD_FIELD;
  const road = track.samples.filter(({ s }) => s >= from - BAKE.margin && s <= to + BAKE.margin).map(({ s, x, z, nx, nz }) => {
    const { lateral, y, tilt } = foldCross(s, 0);
    return [x, z, nx, nz, lateral, y, Math.cos(tilt), Math.sin(tilt)];
  });
  const ride = { width: track.wallOffset + BAKE.rideMargin, height: BAKE.rideHeight };
  const lamps = foldLamps().map((site) => {
    const matrix = foldMatrix(track, site);
    return {
      at: point.set(0, lamp.height - BAKE.inside, lamp.reach).applyMatrix4(matrix).toArray(),
      way: point.set(0, -1, 0).transformDirection(matrix).toArray(),
      candela: BAKE.candle, colour: CITY.streetLight,
    };
  });
  const edge = [hinge - radius - BAKE.margin, Math.max(hinge + FOLD.width - Math.PI * radius, track.wallOffset) + BAKE.margin];
  const shot = { ...NIGHT_SKY, sky: NIGHT_HILLS.sky, gain: SKY_PHOTO.encodeGain, stops: SKY_PHOTO.encodeStops };
  const plan = { lamps, mark, pitch, floor, height, road, ride, edge, reach: BAKE.reach, shot, look: BAKE_PLAN.plan.night, city: BAKE_PLAN.plan.lamps };
  const scene = foldScene(), digest = createHash('sha256');
  for (const file of ['blender/fold_light.py', 'tools/fold-plan.ts', `public/${SKY_PHOTO.clear}`]) digest.update(readFileSync(file));
  const precision = (value: number): number => Number(value.toPrecision(10));
  digest.update(JSON.stringify({ plan, signature: BAKE_PLAN.plan.signature }, (_key, value: unknown) => typeof value === 'number' ? precision(value) : value));
  for (const values of [scene.corners, scene.paint, scene.glow]) digest.update(new Float32Array(values));
  return { scene, plan: { ...plan, signature: digest.digest('hex') } };
}
