import * as THREE from 'three';
import { disposeGroup, freshLight, type Realm, type RealmTools } from './realm.ts';
import { SPACE_LOOK } from './voyage-looks.ts';

export async function* buildSpace({ environment }: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), light = freshLight(SPACE_LOOK);
  light.from = light.to = environment((way, into) => { into.setRGB(0.2 + way.y * 0.1, 0.2, 0.2); });
  yield;
  return { group, light, update: () => undefined, dispose: () => { disposeGroup(group); } };
}
