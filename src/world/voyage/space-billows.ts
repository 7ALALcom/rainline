import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { linearAt, type Keys } from '../../../sim/mirage/voyage.ts';
import type { PuffSheets } from '../../fx/puff-sheets.ts';
import { seededRandom } from '../random.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { freshSpace, spaceAt } from './space-plan.ts';
import { heapPuffs, puffClouds, type CloudPuff } from './space-sixway.ts';

export const BILLOWS = {
  seed: 2790,
  heaps: [
    { v: 2757, turn: 2.75, out: 33, wide: 12, tall: 9, puffs: 9 }, { v: 2766, turn: 0.35, out: 52, wide: 19, tall: 12, puffs: 12 }, { v: 2774, turn: 3.95, out: 40, wide: 13, tall: 8, puffs: 9 }, { v: 2786, turn: 5.75, out: 36, wide: 12, tall: 8, puffs: 9 },
    { v: 2796, turn: 3.05, out: 74, wide: 25, tall: 15, puffs: 14 }, { v: 2803, turn: 0.75, out: 88, wide: 24, tall: 14, puffs: 13 }, { v: 2812, turn: 4.4, out: 46, wide: 15, tall: 9, puffs: 10 }, { v: 2824, turn: 5.4, out: 58, wide: 18, tall: 10, puffs: 11 },
    { v: 2838, turn: 3.5, out: 66, wide: 20, tall: 10, puffs: 11 }, { v: 2850, turn: 5.95, out: 72, wide: 20, tall: 9, puffs: 10 },
  ],
  size: [17, 34],
  thick: [0.66, 1],
  phone: 0.5,
  shows: [[2737, 0], [2738, 1], [2872, 1], [2905, 0]],
  look: { sun: [0.9, 0.63, 0.38], sky: [0.055, 0.105, 0.16], milky: 0.12, under: [0.6, 1.1], near: [8, 26] },
  order: 40,
} as const satisfies Record<string, unknown> & { shows: Keys };

export function billowPuffs(path: RealmTools['path'], light: boolean): readonly CloudPuff[] {
  const random = seededRandom(BILLOWS.seed), basis = freshBasis(), state = freshSpace(), { size, thick } = BILLOWS;
  return [...BILLOWS.heaps].sort((a, b) => b.v - a.v).flatMap(({ v, turn, out, wide, tall, puffs }) => {
    const { point, left, up } = basisAt(path, v, 'home', basis), { up: skyward, sun } = spaceAt(v, state), middle = point.clone().addScaledVector(left, Math.cos(turn) * out).addScaledVector(up, Math.sin(turn) * out);
    return heapPuffs(random, middle, skyward, sun, { wide, tall, size, thick, puffs: Math.round(puffs * (light ? BILLOWS.phone : 1)) });
  });
}

export function buildBillows(path: RealmTools['path'], sheets: Pick<PuffSheets, 'softLight' | 'softShade'>, light: boolean): { readonly mesh: THREE.Mesh; update(v: number, sun: THREE.Vector3): void } {
  const sunWay = new THREE.Vector3(0, 1, 0), { mesh, shown } = puffClouds(billowPuffs(path, light), { light: sheets.softLight, shade: sheets.softShade }, sunWay, BILLOWS.look, BILLOWS.order);
  mesh.name = 'Billows beside the way up';
  return {
    mesh,
    update(v, sun) {
      shown.value = clamp(linearAt(BILLOWS.shows, v), 0, 1);
      mesh.visible = shown.value > 0;
      sunWay.copy(sun);
    },
  };
}
