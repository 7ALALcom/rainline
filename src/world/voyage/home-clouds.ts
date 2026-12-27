import * as THREE from 'three';
import type { PuffSheets } from '../../fx/puff-sheets.ts';
import { seededRandom } from '../random.ts';
import { HOME_SKY, homeSun } from './home-sky.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';
import { heapPuffs, puffClouds, type CloudPuff } from './space-sixway.ts';

export const HOME_CLOUDS = {
  seed: 5512,
  heaps: [
    { v: 4540, across: 44, high: 4, wide: 26, tall: 15, puffs: 20 }, { v: 4574, across: -52, high: -10, wide: 32, tall: 17, puffs: 24 }, { v: 4648, across: 66, high: 24, wide: 36, tall: 19, puffs: 24 },
    { v: 4716, across: -78, high: 42, wide: 42, tall: 21, puffs: 26 }, { v: 4830, across: 104, high: 84, wide: 50, tall: 24, puffs: 28 }, { v: 4965, across: -128, high: 128, wide: 56, tall: 26, puffs: 28 },
  ],
  phone: 0.5,
  size: [14, 29],
  thick: [0.4, 0.8],
  look: { sun: HOME_SKY.sunTone, sky: HOME_SKY.skyTone, milky: 0.08, under: [0.5, 1.12], near: [8, 28] },
  veil: { grows: 1.7, thick: 0.62 },
  order: 30,
} as const;

export function homePuffs(path: RealmTools['path'], light: boolean): readonly CloudPuff[] {
  const random = seededRandom(HOME_CLOUDS.seed), basis = freshBasis(), up = new THREE.Vector3(0, 1, 0), sun = homeSun(), { size, thick } = HOME_CLOUDS;
  return [...HOME_CLOUDS.heaps].sort((a, b) => b.v - a.v).flatMap(({ v, across, high, wide, tall, puffs }) => {
    const { point, left } = basisAt(path, v, 'home', basis), middle = point.clone().addScaledVector(left, across).addScaledVector(up, high);
    return heapPuffs(random, middle, up, sun, { wide, tall, size, thick, puffs: Math.round(puffs * (light ? HOME_CLOUDS.phone : 1)) });
  });
}

export function buildHomeClouds(path: RealmTools['path'], { light, shade, softLight, softShade }: Pick<PuffSheets, 'light' | 'shade' | 'softLight' | 'softShade'>, fewer: boolean): readonly THREE.Mesh[] {
  const { look, order, veil } = HOME_CLOUDS, puffs = homePuffs(path, fewer), sun = homeSun(), core = puffClouds(puffs, { light, shade }, sun, look, order).mesh;
  const soft = puffClouds(puffs.map((puff) => ({ ...puff, size: puff.size * veil.grows, thick: puff.thick * veil.thick })), { light: softLight, shade: softShade }, sun, look, order + 1).mesh;
  core.name = 'Fair weather clouds';
  soft.name = 'Soft edges of the clouds';
  return [core, soft];
}
