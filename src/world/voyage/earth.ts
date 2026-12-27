import * as THREE from 'three';
import { disposeGroup, freshLight, type Realm, type RealmTools } from './realm.ts';
import { EARTH_LOOK } from './voyage-looks.ts';

export async function* buildEarth({ environment }: RealmTools): AsyncGenerator<void, Realm> {
  const group = new THREE.Group(), light = freshLight(EARTH_LOOK);
  light.from = light.to = environment((way, into) => { into.setRGB(0.2 + way.y * 0.1, 0.2, 0.2); });
  yield;
  return { group, light, update: () => undefined, dispose: () => { disposeGroup(group); } };
}
