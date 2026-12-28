import * as THREE from 'three';

export const PAINTED = { wide: 64, tall: 32, box: 5, sigma: 0.03, near: 0.1, far: 20 } as const;

export type Paint = (way: THREE.Vector3, into: THREE.Color) => void;
export type Bake = (sky: THREE.Scene, sigma: number, near: number, far: number) => THREE.Texture;

export interface SkyPainter {
  paint(paint: Paint): THREE.Texture;
  dispose(): void;
}

const VERTEX = `varying vec3 vWay;
void main() {
  vWay = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tSky;
varying vec3 vWay;
#include <common>
void main() {
  gl_FragColor = vec4(texture2D(tSky, equirectUv(normalize(vWay))).rgb, 1.0);
}`;

export function createSkyPainter(bake: Bake): SkyPainter {
  const { wide, tall, box, sigma, near, far } = PAINTED, data = new Float32Array(wide * tall * 4), way = new THREE.Vector3(), colour = new THREE.Color();
  const picture = new THREE.DataTexture(data, wide, tall, THREE.RGBAFormat, THREE.FloatType);
  picture.magFilter = picture.minFilter = THREE.NearestFilter;
  const material = new THREE.ShaderMaterial({ name: 'painted-sky', uniforms: { tSky: { value: picture } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.BackSide, blending: THREE.NoBlending, depthTest: false, depthWrite: false });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(box, box, box), material), sky = new THREE.Scene().add(walls);
  return {
    paint(paint) {
      for (let row = 0; row < tall; row++) {
        for (let column = 0; column < wide; column++) {
          const turn = ((column + 0.5) / wide - 0.5) * Math.PI * 2, rise = ((row + 0.5) / tall - 0.5) * Math.PI;
          way.set(Math.cos(rise) * Math.cos(turn), Math.sin(rise), Math.cos(rise) * Math.sin(turn));
          paint(way, colour.setRGB(0, 0, 0));
          data.set([colour.r, colour.g, colour.b, 1], (row * wide + column) * 4);
        }
      }
      picture.needsUpdate = true;
      return bake(sky, sigma, near, far);
    },
    dispose() {
      picture.dispose();
      material.dispose();
      walls.geometry.dispose();
    },
  };
}
