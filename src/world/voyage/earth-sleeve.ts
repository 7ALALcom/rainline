import * as THREE from 'three';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as n } from '../mirage/glsl.ts';
import { GRAIN_GLSL, type EarthUniforms } from './earth-glsl.ts';

export interface SleeveLook {
  readonly from: number;
  readonly to: number;
  readonly wide: readonly [behind: number, ahead: number];
  readonly rings: number;
  readonly around: number;
  readonly broad: readonly [around: number, along: number];
  readonly fine: readonly [around: number, along: number];
  readonly drift: number;
  readonly thin: readonly [number, number];
  readonly most: number;
  readonly ends: readonly [behind: number, ahead: number];
  readonly lit: number;
  readonly litAhead: boolean;
  readonly eye: readonly [number, number];
}

export interface Sleeve {
  readonly mesh: THREE.Mesh;
  readonly tone: THREE.Color;
  readonly hot: THREE.Color;
}

const VERTEX = ({ from, to, wide }: SleeveLook): string => `uniform vec3 uHere, uLeft, uUp, uForward;
varying vec3 vSleeve, vPlace;
void main(){
  float share = position.y, angle = position.x * 6.2832, along = mix(${n(from)}, ${n(to)}, share), reach = mix(${n(wide[0])}, ${n(wide[1])}, smoothstep(0.0, 1.0, share));
  vec3 place = uHere + uForward * along + (uLeft * cos(angle) + uUp * sin(angle)) * reach;
  vSleeve = vec3(position.x, along, share);
  vPlace = place;
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}`;

const FRAGMENT = ({ from, to, broad, fine, drift, thin, most, ends, lit, litAhead, eye }: SleeveLook): string => `${GRAIN_GLSL}
uniform float uMetres, uVoyageTime, uAmount;
uniform vec3 uTone, uHot;
varying vec3 vSleeve, vPlace;
void main(){
  float at = vSleeve.y + uMetres;
  float body = texture2D(tGrain, vec2(vSleeve.x * ${n(broad[0])}, at * ${n(broad[1])} + uVoyageTime * ${n(drift)})).r * 0.62 + texture2D(tGrain, vec2(vSleeve.x * ${n(fine[0])} + 0.3, at * ${n(fine[1])} + uVoyageTime * ${n(drift * 1.7)})).r * 0.38;
  float fade = smoothstep(${n(from)}, ${n(from + ends[0])}, vSleeve.y) * (1.0 - smoothstep(${n(to - ends[1])}, ${n(to)}, vSleeve.y)) * smoothstep(${n(eye[0])}, ${n(eye[1])}, distance(vPlace, cameraPosition));
  float cover = smoothstep(${n(thin[0])}, ${n(thin[1])}, body) * fade * uAmount * ${n(most)}, near = exp(-${litAhead ? `(${n(to)} - vSleeve.y)` : `(vSleeve.y - ${n(from)})`} / ${n(lit)});
  gl_FragColor = vec4((uTone * near + uHot * near * near) * cover, cover);
}`;

export function createSleeve(uniforms: EarthUniforms, look: SleeveLook, amount: THREE.IUniform<number>, name: string): Sleeve {
  const shape = new THREE.PlaneGeometry(1, 1, look.around, look.rings), tone = new THREE.Color(), hot = new THREE.Color();
  shape.translate(0.5, 0.5, 0);
  const mesh = new THREE.Mesh(shape, new THREE.ShaderMaterial({ uniforms: { ...uniforms, uAmount: amount, uTone: { value: tone }, uHot: { value: hot } }, vertexShader: VERTEX(look), fragmentShader: FRAGMENT(look), fog: false, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 4;
  return { mesh, tone, hot };
}
