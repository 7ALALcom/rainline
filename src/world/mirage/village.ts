import * as THREE from 'three';
import type { Track } from '../../../sim/track.ts';
import { captureModeOf } from '../../capture-mode.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { mirageAssets } from './assets.ts';
import type { Dress } from './dress.ts';
import type { MirageUniforms } from './finish.ts';
import { HARBOUR } from './harbour.ts';
import type { Kit } from './kit.ts';
import { buildLampPoints } from './lamp-points.ts';
import type { LandmarkMaker } from './landmarks.ts';
import { Solid } from './solid.ts';
import { baysOf } from './town-bays.ts';
import { frontOf } from './town-life.ts';
import { townShade } from './town-shade.ts';
import { villageRows } from './village-dress.ts';
import { villageHouses } from './village-plan.ts';
import { dressVillage, villageLamps, villageLights, type HouseFronts } from './village-props.ts';
import { laySkiffs } from './village-skiffs.ts';
import { villageSkin } from './village-skin.ts';
import { contactAt, layVillage, STUFF } from './village-works.ts';

export const VILLAGE_SHOW = {
  name: 'village',
  waitFrames: 40,
  slice: 3000,
  fadeSeconds: 1.4,
  fadeFrames: 60,
  spill: { reach: 13, near: 2.6, bright: 1.9, least: 0.22, most: 0.85, closest: 0.01 },
} as const;

const shapeIn = (kit: Kit, kind: number, level: 'near' | 'far'): THREE.BufferGeometry | undefined => kit.get(`house-${String(kind).padStart(2, '0')}-${level}`)?.[0]?.geometry;

function foremostIn(geometry: THREE.BufferGeometry, [from, to]: readonly [number, number], [low, high]: readonly [number, number]): number {
  const position = geometry.getAttribute('position'), index = geometry.getIndex(), total = index ? index.count : position.count;
  let most = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < total; i += 3) {
    const corners = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k)), across = corners.map((k) => position.getX(k)), up = corners.map((k) => position.getY(k));
    if (Math.max(...across) > from && Math.min(...across) < to && Math.max(...up) > low && Math.min(...up) < high) most = Math.max(most, ...corners.map((k) => position.getZ(k)));
  }
  return most;
}

export function frontsOf(kit: Kit): HouseFronts {
  const walls = new Map<number, ReturnType<typeof frontOf>>();
  return {
    bays: (kind) => {
      const shape = shapeIn(kit, kind, 'near');
      return shape ? baysOf(shape) : [];
    },
    wall: (kind, across, up) => {
      const shape = shapeIn(kit, kind, 'far'), wall = walls.get(kind) ?? (shape ? frontOf(shape) : null);
      if (!wall) return Number.NEGATIVE_INFINITY;
      walls.set(kind, wall);
      return wall(across, up);
    },
    foremost: (kind, across, up) => {
      const shape = shapeIn(kit, kind, 'near');
      return shape ? foremostIn(shape, across, up) : Number.NEGATIVE_INFINITY;
    },
  };
}

export function* layStone(track: Track, kit: Kit): Generator<void, THREE.BufferGeometry> {
  const solid = new Solid();
  yield* layVillage(solid, track, (kind) => shapeIn(kit, kind, 'far'));
  yield;
  yield* dressVillage(solid, track, frontsOf(kit));
  yield;
  laySkiffs(solid, track);
  yield;
  const { positions, normals, tags } = solid, contact = contactAt(villageHouses(track)), lamps = villageLamps(track).map(({ at }) => at), { reach, near, bright, least, most, closest } = VILLAGE_SHOW.spill;
  for (let i = 0; i < solid.count; i++) {
    if (i % VILLAGE_SHOW.slice === 0) yield;
    const at = i * 3, x = positions[at] ?? 0, y = positions[at + 1] ?? 0, z = positions[at + 2] ?? 0, stuff = tags[i * 4] ?? 0;
    if (stuff <= STUFF.slab) tags[i * 4 + 3] = contact(x, y, z) * (1 + (tags[i * 4 + 3] ?? 0)) - 1;
    let glow = 0;
    for (const [lx, ly, lz] of lamps) {
      const dx = lx - x, dy = ly - y, dz = lz - z, away = Math.hypot(dx, dy, dz);
      if (away > reach) continue;
      const faced = (dx * (normals[at] ?? 0) + dy * (normals[at + 1] ?? 0) + dz * (normals[at + 2] ?? 0)) / Math.max(away, closest);
      glow += bright * Math.max(faced, least * Math.max(0, faced + 1)) / (1 + (away / near) ** 2) * (1 - away / reach);
    }
    tags[i * 4 + 1] = Math.min(most, glow);
  }
  yield;
  return solid.geometry();
}

export function stoneMesh(geometry: THREE.BufferGeometry, track: Track, kit: Kit, dress: Dress, shared: MirageUniforms, shown: THREE.IUniform<number>): THREE.Mesh {
  const shade = townShade({ ...dress, houses: villageRows(track, dress.note.paints.length) }, dress.note.houses.map((name) => kit.get(`${name}-far`)?.[0]?.geometry)), mesh = new THREE.Mesh(geometry, villageSkin(shared, shade, shown));
  mesh.name = VILLAGE_SHOW.name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  return mesh;
}

export const buildVillage: LandmarkMaker = ({ track, shared, stage }) => {
  const group = new THREE.Group(), shown = { value: 0 }, lamps = buildLampPoints(villageLights(track)), filmed = captureModeOf(typeof window === 'undefined' ? '' : window.location.search) !== null;
  let frames = 0, built = false;
  const start = async (): Promise<void> => {
    const { dress, town: { kit } } = mirageAssets(), steps = layStone(track, kit);
    let step = steps.next();
    while (!step.done) {
      await new Promise<void>((resume) => { setTimeout(resume, 0); });
      step = steps.next();
    }
    const mesh = stoneMesh(step.value, track, kit, dress, shared, shown);
    await stage.settleIn(mesh);
    group.add(mesh);
    if (filmed) shown.value = 1;
    built = true;
  }, begin = (): void => { start().catch((error: unknown) => console.error(error)); };
  group.name = VILLAGE_SHOW.name;
  group.add(lamps.points);
  if (filmed) begin();
  return {
    group,
    overlays: [group],
    update({ dt, night, station }) {
      if (++frames === VILLAGE_SHOW.waitFrames && !filmed) begin();
      group.visible = station < HARBOUR.hidden[0] || station > HARBOUR.hidden[1];
      if (built) shown.value = Math.min(1, shown.value + Math.max(dt / VILLAGE_SHOW.fadeSeconds, 1 / VILLAGE_SHOW.fadeFrames));
      if (group.visible) lamps.update(night, shared.uTime.value, stage.drawnSize().height);
    },
  };
};
