import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { PLATE_WAVE } from '../../../sim/mirage/world.ts';
import { captureModeOf } from '../../capture-mode.ts';
import { UNREFLECTED_LAYER } from '../../render/reflection.ts';
import { holdsLess, ownDevice } from '../../render/small-pictures.ts';
import { planPlates } from './ground.ts';
import type { Landmark, LandmarkSite, LandmarkView } from './landmarks.ts';
import { crumbField, planCrumbs, type CrumbField } from './plate-crumbs.ts';
import { PLATE_TAKES, planPlateDust, platesGone } from './plate-dust.ts';
import { createDustClock, showDust } from './rise-dust.ts';
import { planRims, platePhase, RIM_LANES, ROAD_PLATES, waveFront, type Rims } from './road-plates.ts';
import { SLAB_SHAPE, slabShape } from './slab-shape.ts';
import { slabSkin } from './slab-skin.ts';
import { poseTile, type Tile, type TilePose } from './tiles.ts';

export const PLATE_SLABS = { waitFrames: 45, most: 260 } as const;

const UP = new THREE.Vector3(0, 1, 0), ALONG = new THREE.Vector3(0, 0, 1), ACROSS = new THREE.Vector3(1, 0, 0);
const pose: TilePose = { across: 0, up: 0, lift: 0, roll: 0, pitch: 0, scale: 1, width: 1 }, turned = new THREE.Quaternion(), turn = new THREE.Quaternion(), spot = new THREE.Vector3(), size = new THREE.Vector3();

export const slabBase = ({ yaw, pitch, lean }: Tile): THREE.Quaternion => new THREE.Quaternion().setFromAxisAngle(UP, yaw).multiply(new THREE.Quaternion().setFromAxisAngle(ACROSS, pitch)).multiply(new THREE.Quaternion().setFromAxisAngle(ALONG, lean));

export function slabMatrix(tile: Tile, base: THREE.Quaternion, phase: number, into: THREE.Matrix4): THREE.Matrix4 {
  const { sink } = SLAB_SHAPE;
  poseTile('peel', phase, tile, pose);
  turned.copy(base).multiply(turn.setFromAxisAngle(ALONG, pose.roll)).multiply(turn.setFromAxisAngle(ACROSS, pose.pitch));
  spot.set(pose.across, pose.up, 0).applyQuaternion(base);
  spot.x += tile.x;
  spot.y += tile.y - sink.metres * (1 - smoothstep(0, sink.until, phase));
  spot.z += tile.z;
  return into.compose(spot, turned, size.set(tile.size[0] * pose.scale, pose.scale, tile.size[2] * pose.scale));
}

export interface SlabField {
  readonly mesh: THREE.InstancedMesh;
  update(front: number): void;
}

export function slabField(plates: readonly Tile[], rims: Rims, geometry: THREE.BufferGeometry, material: THREE.Material): SlabField {
  const order = plates.map((tile, at) => ({ tile, at, late: tile.station + tile.delay })).sort((a, b) => a.late - b.late), bases = order.map(({ tile }) => slabBase(tile)), most = Math.min(PLATE_SLABS.most, order.length), { sides } = ROAD_PLATES, matrix = new THREE.Matrix4();
  const mesh = new THREE.InstancedMesh(geometry, material, most), lanes = [
    ['aPlace', 4, order.flatMap(({ tile }) => [...tile.place])] as const,
    ['aStation', 2, order.flatMap(({ tile, late }) => [tile.station, late])] as const,
    ...RIM_LANES.map((name) => [name, sides, order.flatMap(({ at }) => [...rims[name].subarray(at * sides, (at + 1) * sides)])] as const),
  ].map(([name, wide, all]) => {
    const shown = new THREE.InstancedBufferAttribute(new Float32Array(most * wide), wide).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, shown);
    return { wide, all: new Float32Array(all), shown };
  });
  let shownFrom = -1, shownTo = -1;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = mesh.visible = false;
  return {
    mesh,
    update(front) {
      let from = 0;
      while (from < order.length && (order[from]?.late ?? 0) <= front - PLATE_WAVE.flipMetres) from++;
      let to = from;
      while (to < order.length && to - from < most && (order[to]?.late ?? 0) < front) to++;
      mesh.visible = to > from;
      if (!mesh.visible) return;
      mesh.count = to - from;
      if (from !== shownFrom || to !== shownTo) for (const { wide, all, shown } of lanes) {
        shown.array.set(all.subarray(from * wide, to * wide));
        shown.needsUpdate = true;
      }
      [shownFrom, shownTo] = [from, to];
      for (let i = from; i < to; i++) {
        const one = order[i], base = bases[i];
        if (one && base) mesh.setMatrixAt(i - from, slabMatrix(one.tile, base, platePhase(front, one.tile), matrix));
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

export function buildPlateSlabs({ track, shared, stage }: LandmarkSite): Landmark {
  const group = new THREE.Group(), filmed = captureModeOf(typeof window === 'undefined' ? '' : window.location.search) !== null, clock = createDustClock(PLATE_TAKES);
  let frames = 0, slabs: SlabField | null = null, crumbs: CrumbField | null = null, dust: ReturnType<typeof showDust> | null = null;
  const start = async (): Promise<void> => {
    const plates = planPlates(track), field = slabField(plates, planRims(plates.length), slabShape(holdsLess(ownDevice())), slabSkin(shared)), pieces = crumbField(planCrumbs(track, plates), slabSkin(shared, 'plate-crumb')), puffs = showDust('plates', planPlateDust(track, plates), shared), root = new THREE.Group();
    field.mesh.name = 'plate-slabs';
    field.mesh.castShadow = field.mesh.receiveShadow = pieces.mesh.receiveShadow = true;
    for (const mesh of [field.mesh, pieces.mesh]) mesh.layers.set(UNREFLECTED_LAYER);
    root.add(field.mesh, pieces.mesh, puffs.group);
    group.add(root);
    await stage.settleIn(root);
    [slabs, crumbs, dust] = [field, pieces, puffs];
  }, begin = (): void => { start().catch((error: unknown) => console.error(error)); };
  group.name = 'plate slabs';
  if (filmed) begin();
  return {
    group, overlays: [group],
    update({ station, night, dt }: LandmarkView) {
      if (++frames === PLATE_SLABS.waitFrames && !filmed) begin();
      const now = clock(platesGone(station), dt);
      slabs?.update(waveFront(station));
      crumbs?.update(now);
      dust?.update(now, night);
    },
  };
}
