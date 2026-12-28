import * as THREE from 'three';
import { MOLTEN } from '../../../sim/mirage/molten.ts';
import { pipeMaterial, roomSkin } from './earth-bore.ts';
import { buildPillars } from './earth-columns.ts';
import type { EarthUniforms } from './earth-glsl.ts';
import { fallGeometry, FALLS, POOL, poolGeometry, type Lava } from './earth-lava.ts';
import { LAKE, ROOMS } from './earth-plan.ts';
import type { RockPictures } from './earth-strata.ts';
import { buildPipe, showPipe, type Skin } from './earth-tube.ts';
import { buildStreams } from './earth-streams.ts';
import { basisAt, freshBasis, mirrored, type RealmTools } from './realm.ts';

export const CHAMBER = { step: 4.5, around: 96, rings: 16, lighter: { step: 9, around: 60 }, brim: 4, beyond: 5, shown: [ROOMS.magma.from - 14, LAKE + 10] } as const;

const inside = roomSkin(ROOMS.magma);
export const chamberSkin = (metres: number, angle: number, into: Skin): void => inside(Math.min(metres, LAKE - CHAMBER.brim), angle, into);

export interface Chamber {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
}

export async function* buildChamber(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures, lava: Lava): AsyncGenerator<void, Chamber> {
  const group = new THREE.Group(), { step, around } = tools.light ? CHAMBER.lighter : CHAMBER;
  group.name = 'Magma chamber';
  const wall = yield* buildPipe(tools.path, { half: 'down', from: ROOMS.magma.from, to: LAKE + CHAMBER.beyond, step, around, rings: CHAMBER.rings, skin: chamberSkin });
  group.add(mirrored(showPipe(wall, pipeMaterial(uniforms, rocks, 'room'), 'Chamber wall')));
  const pool = new THREE.Mesh(poolGeometry(POOL.wide, POOL.rings, POOL.around), lava.pool), { left, up, forward, point } = basisAt(tools.path, LAKE, 'down', freshBasis());
  pool.name = 'Lake of lava';
  pool.matrixAutoUpdate = false;
  pool.matrix.makeBasis(left, up, forward).setPosition(point);
  yield;
  const falls = new THREE.Mesh(yield* fallGeometry(tools.path, FALLS), lava.fall);
  falls.name = 'Falls of lava';
  group.add(mirrored(pool), mirrored(falls), mirrored(yield* buildPillars(tools, uniforms, rocks)));
  const streams = buildStreams(uniforms, MOLTEN.lake, tools.path);
  group.add(streams);
  return { group, overlays: [falls, streams] };
}
