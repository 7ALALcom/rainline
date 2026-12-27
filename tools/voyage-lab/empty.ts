import * as THREE from 'three';
import { freshLight, type Realm } from '../../src/world/voyage/realm.ts';
import { HOME_LOOK } from '../../src/world/voyage/voyage-looks.ts';

export async function* buildNothing(): AsyncGenerator<void, Realm> {
  yield;
  return { group: new THREE.Group(), light: freshLight(HOME_LOOK), update: () => undefined, dispose: () => undefined };
}
