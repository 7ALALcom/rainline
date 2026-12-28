import * as THREE from 'three';
import { SKY_SHOT } from '../mirage/sky-shot.ts';

export const HOME_SKY = {
  sun: SKY_SHOT.dusk.sun,
  sunTone: [0.88, 0.57, 0.486],
  skyTone: [0.155, 0.251, 0.263],
} as const;

export const homeSun = (): THREE.Vector3 => new THREE.Vector3(...HOME_SKY.sun).normalize();
