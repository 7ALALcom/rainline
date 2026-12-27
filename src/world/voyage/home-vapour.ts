import * as THREE from 'three';
import { smoothAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { HOME_SKY } from './home-sky.ts';
import { basisAt, freshBasis, type RealmTools } from './realm.ts';

export const VAPOUR = {
  tip: [4.4, 0.86, -0.9],
  long: 34,
  steps: 18,
  wide: [0.035, 0.34],
  shows: [[4496, 0], [4545, 1], [4690, 0.85], [4800, 0]],
  thick: 0.26,
  tone: 0.86,
  waves: [2.1, 7.3],
} as const satisfies Record<string, unknown> & { shows: Keys };

const { steps, long, wide } = VAPOUR;

const VERTEX = `attribute vec2 aSide;
uniform vec3 uBack[${steps + 1}];
uniform vec3 uTips[2];
varying vec3 vOn;
void main(){
  int slot = int(position.y + 0.5), next = min(slot + 1, ${steps}), prior = max(slot - 1, 0);
  vec3 tip = aSide.x > 0.0 ? uTips[0] : uTips[1], here = tip + uBack[slot], along = uBack[next] - uBack[prior], across = cross(along / max(length(along), 0.001), normalize(cameraPosition - here));
  float share = position.y / ${number(steps)};
  across /= max(length(across), 0.1);
  vOn = vec3(position.x, share, aSide.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(here + across * position.x * mix(${number(wide[0])}, ${number(wide[1])}, sqrt(share)), 1.0);
}`;

const FRAGMENT = `uniform float uShown, uMetres;
varying vec3 vOn;
void main(){
  float soft = max(1.0 - vOn.x * vOn.x, 0.0), at = uMetres - vOn.y * ${number(long)}, beads = 0.72 + 0.16 * sin(at * ${number(VAPOUR.waves[0])} + vOn.z) + 0.12 * sin(at * ${number(VAPOUR.waves[1])});
  float thick = soft * soft * beads * smoothstep(0.0, 0.12, vOn.y) * pow(max(1.0 - vOn.y, 0.0), 1.5) * uShown * ${number(VAPOUR.thick)};
  gl_FragColor = vec4((${vector(HOME_SKY.sunTone)} * 0.8 + ${vector(HOME_SKY.skyTone)}) * ${number(VAPOUR.tone)} * thick, thick);
}`;

export function buildVapour(path: RealmTools['path']): { readonly mesh: THREE.Mesh; update(v: number, craft: THREE.Matrix4): void } {
  const places: number[] = [], sides: number[] = [], index: number[] = [];
  for (const side of [1, -1]) {
    const base = sides.length / 2;
    for (let i = 0; i <= steps; i++) {
      places.push(-1, i, 0, 1, i, 0);
      sides.push(side, 0, side, 0);
      if (i < steps) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2 + 2);
    }
  }
  const geometry = new THREE.BufferGeometry(), back = Array.from({ length: steps + 1 }, () => new THREE.Vector3()), tips = [new THREE.Vector3(), new THREE.Vector3()] as const, basis = freshBasis(), here = new THREE.Vector3();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('aSide', new THREE.Float32BufferAttribute(sides, 2));
  geometry.setIndex(index);
  const uniforms = { uBack: { value: back }, uTips: { value: [...tips] }, uShown: { value: 0 }, uMetres: { value: 0 } };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 32;
  mesh.name = 'Vapour off the wing tips';
  return {
    mesh,
    update(v, craft) {
      uniforms.uShown.value = Math.max(0, smoothAt(VAPOUR.shows, v));
      mesh.visible = uniforms.uShown.value > 0.002;
      if (!mesh.visible) return;
      uniforms.uMetres.value = v;
      here.copy(basisAt(path, v, 'home', basis).point);
      for (let i = 0; i <= steps; i++) back[i]?.copy(basisAt(path, v - i / steps * long, 'home', basis).point).sub(here);
      const [x, y, z] = VAPOUR.tip;
      tips[0].set(x, y, z).applyMatrix4(craft);
      tips[1].set(-x, y, z).applyMatrix4(craft);
    },
  };
}
