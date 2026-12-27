import * as THREE from 'three';

export const HOME_SKY = {
  sun: [0.6, 0.25, 0.55],
  sunTone: [0.86, 0.66, 0.43],
  skyTone: [0.19, 0.225, 0.27],
} as const;

export const homeSun = (): THREE.Vector3 => new THREE.Vector3(...HOME_SKY.sun).normalize();
