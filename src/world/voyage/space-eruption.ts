import * as THREE from 'three';
import { puffSheets } from '../../fx/puff-sheets.ts';
import { basisAt, freshBasis, type RealmTools, type RealmView } from './realm.ts';
import { buildAsh } from './space-ash.ts';
import { buildBillows } from './space-billows.ts';
import { buildBolts } from './space-bolts.ts';
import { buildBombs } from './space-bombs.ts';
import { burstAt, burstShown, createBurstUniforms } from './space-burst.ts';
import { deckCover } from './space-decks.ts';
import { buildIsland } from './space-island.ts';
import { buildMist } from './space-mist.ts';
import type { SpaceState } from './space-plan.ts';
import { buildPuffs } from './space-puffs.ts';

export const PUNCH = { look: { bright: [0.82, 0.61, 0.4], shade: [0.09, 0.15, 0.215] }, order: 44 } as const;

export interface Eruption {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(state: SpaceState, view: Pick<RealmView, 'eye' | 'seconds'>): void;
}

export async function* buildEruption(tools: RealmTools, { billow, deck }: { readonly billow: THREE.Texture; readonly deck: THREE.Texture }): AsyncGenerator<void, Eruption> {
  const uniforms = createBurstUniforms(), sheets = puffSheets(), basis = freshBasis(), { light, path } = tools, group = new THREE.Group(), near = new THREE.Group();
  await sheets.load();
  yield;
  const ash = buildAsh(uniforms, billow, light);
  yield;
  const { land, shore } = buildIsland(uniforms, billow, light);
  yield;
  const { solid, trails, sparks } = buildBombs(uniforms, billow, light);
  yield;
  const bolts = buildBolts(uniforms), puffs = buildPuffs(uniforms, sheets, light), mist = buildMist(deck, PUNCH.look, PUNCH.order, light), billows = buildBillows(path, sheets, light);
  near.add(ash, land, shore, solid, trails, sparks, bolts.mesh, puffs.mesh);
  group.add(near, billows.mesh, mist.mesh);
  group.name = 'Eruption';
  yield;
  return {
    group, overlays: [shore, trails, sparks, bolts.mesh, puffs.mesh, billows.mesh, mist.mesh],
    update(state, { eye, seconds }) {
      const { v, sun } = state;
      near.visible = burstShown(v);
      basisAt(path, v, 'home', basis);
      if (near.visible) {
        burstAt(uniforms, state, basis.point.y, seconds);
        bolts.update();
        puffs.update(eye, basis.point.y);
      }
      billows.update(v, sun);
      mist.show({ v, eye, basis, sun }, deckCover);
    },
  };
}
