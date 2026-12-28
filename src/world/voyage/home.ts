import * as THREE from 'three';
import { clamp } from '../../../sim/math.ts';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { puffSheets } from '../../fx/puff-sheets.ts';
import { buildHomeClouds } from './home-clouds.ts';
import { HOME_SKY, homeSun } from './home-sky.ts';
import { buildVapour } from './home-vapour.ts';
import { basisAt, disposeGroup, freshBasis, freshLight, type Realm, type RealmTools } from './realm.ts';
import { buildMist } from './space-mist.ts';
import { HOME_LOOK } from './voyage-looks.ts';

export const HOME = {
  cover: [[4440, 1], [4470, 0.96], [4492, 0.8], [4520, 0.6], [4556, 0]],
  hole: [[4440, 0], [4452, 0.4], [4476, 7], [4510, 20], [4556, 44]],
  bright: [0.74, 0.64, 0.595],
  shade: [0.25, 0.338, 0.353],
  order: 34,
  under: [0.2, 0.205, 0.2],
} as const satisfies Record<string, unknown> & { cover: Keys; hole: Keys };

export const homeCover = (v: number): number => clamp(smoothAt(HOME.cover, v), 0, 1);

export async function* buildHome(tools: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), light = freshLight(HOME_LOOK), sheets = puffSheets(), basis = freshBasis(), { path } = tools, [r, g, b] = HOME_SKY.skyTone, [ur, ug, ub] = HOME.under;
  light.from = light.to = tools.environment((way, into) => { into.setRGB(way.y > 0 ? r : ur, way.y > 0 ? g : ug, way.y > 0 ? b : ub); });
  light.sun.copy(homeSun());
  light.lampDay = 1;
  yield;
  const [deck] = await Promise.all([tools.picture('voyage/space/deck.webp', { anisotropy: 1 }), sheets.load()]);
  yield;
  const clouds = buildHomeClouds(path, sheets, tools.light), vapour = buildVapour(path), mist = buildMist(deck, HOME, HOME.order, tools.light);
  group.add(...clouds, vapour.mesh, mist.mesh);
  yield;
  return {
    group, light, overlays: [...clouds, vapour.mesh, mist.mesh],
    update({ v, half, craft, eye }) {
      basisAt(path, v, half, basis);
      mist.show({ v, eye, basis, sun: light.sun }, homeCover, Math.max(0, smoothAt(HOME.hole, v)));
      vapour.update(v, craft);
    },
    dispose: () => { disposeGroup(group); },
  };
}
