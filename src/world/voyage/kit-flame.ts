import * as THREE from 'three';
import { jetGeometry } from '../../fx/jet-flame.ts';
import { UNREFLECTED_LAYER, WATER_LAYER } from '../../render/reflection.ts';
import { glslNumber as n, glslVector } from '../mirage/glsl.ts';
import { flameSteps } from './flame-steps.ts';
import { rocketBurn, vacuumAt } from './kit-rockets.ts';

export const FLAME = {
  steps: 16,
  long: [4.6, 5.25],
  wide: [0.62, 1.08],
  mouth: 0.33,
  heart: { radius: [0.21, 0.22], fades: [0.3, 0.42], colour: [1, 0.8, 0.46], gain: [2.9, 0.85] },
  orbit: { core: [0.63, 0.91, 1.38], fringe: [0.095, 0.26, 0.95] },
  cells: { metres: 0.78, first: 0.5, deep: 0.085, wide: 0.13, fades: 0.42, colour: [1, 0.9, 0.68], gain: 11 },
  sheath: { swells: [0.13, 0.38], fades: [0.5, 0.36], colour: [1, 0.36, 0.075], gain: [2.2, 0.29], torn: 0.75 },
  breath: { metres: 0.17, colour: [0.13, 0.5, 0.86], gain: 1 },
  noise: { across: 5.2, along: 1.7, runs: 15 },
  burst: { peak: 0.6, gain: 0.9 },
  shake: 0.05,
  order: 2.2,
  least: 0.004,
  clock: 600,
} as const;

const { heart, cells, sheath, breath, noise } = FLAME, both = ([near, far]: readonly [number, number]): string => `mix(${n(near)}, ${n(far)}, uVacuum)`;

const VERTEX = `uniform float uVacuum;
varying vec3 vLocal, vEye;
void main(){
  mat4 mouth = modelMatrix * instanceMatrix;
  mouth[2].xyz /= max(length(mouth[2].xyz), 0.0001);
  float wide = ${both(FLAME.wide)}, deep = ${both(FLAME.long)};
  vLocal = vec3(position.xy * wide, position.z * deep);
  vEye = inverse(mat3(mouth)) * (cameraPosition - mouth[3].xyz);
  gl_Position = projectionMatrix * viewMatrix * mouth * vec4(vLocal, 1.0);
}`;

const FRAGMENT = `uniform float uPower, uVacuum, uClock, uSteps;
varying vec3 vLocal, vEye;
float fireHash(vec3 at){
  at = fract(at * vec3(0.1031, 0.1030, 0.0973));
  at += dot(at, at.yxz + 33.33);
  return fract((at.x + at.y) * at.z);
}
float fireNoise(vec3 at){
  vec3 cell = floor(at), part = fract(at);
  part = part * part * (3.0 - 2.0 * part);
  vec4 low = vec4(fireHash(cell), fireHash(cell + vec3(1.0, 0.0, 0.0)), fireHash(cell + vec3(0.0, 1.0, 0.0)), fireHash(cell + vec3(1.0, 1.0, 0.0)));
  vec4 high = vec4(fireHash(cell + vec3(0.0, 0.0, 1.0)), fireHash(cell + vec3(1.0, 0.0, 1.0)), fireHash(cell + vec3(0.0, 1.0, 1.0)), fireHash(cell + vec3(1.0, 1.0, 1.0)));
  vec4 mid = mix(low, high, part.z);
  return mix(mix(mid.x, mid.y, part.x), mix(mid.z, mid.w, part.x), part.y);
}
vec3 fireAt(vec3 at, float deep, float wide){
  float down = max(-at.z, 0.0), share = down / deep, from = length(at.xy);
  float torn = fireNoise(vec3(at.xy * ${n(noise.across)}, down * ${n(noise.along)} - uClock * ${n(noise.runs)}));
  float r = from * (1.0 + (torn - 0.5) * ${n(sheath.torn)} * smoothstep(0.02, 0.6, share) * (1.0 - 0.55 * uVacuum));
  float core = ${both(heart.radius)} * (1.0 - 0.72 * smoothstep(0.0, 0.85, share)), swell = ${n(FLAME.mouth)} + ${both(sheath.swells)} * smoothstep(0.0, 0.9, share) * (0.6 + 0.4 * share);
  float inner = exp(-pow(max(r / core, 0.0), 2.0) - share / ${both(heart.fades)}) * ${both(heart.gain)};
  float place = down / ${n(cells.metres)} - ${n(cells.first)}, cell = (place - floor(place + 0.5)) * ${n(cells.metres)}, spot = ${n(cells.wide)} * (1.0 - 0.5 * share);
  float knot = step(-0.5, place) * exp(-pow(max(abs(cell) / ${n(cells.deep)}, 0.0), 2.0) - pow(max(from / spot, 0.0), 2.0) - share / ${n(cells.fades)}) * ${n(cells.gain)} * (1.0 - uVacuum);
  float outer = exp(-pow(max(r / swell, 0.0), 3.0) - share / ${both(sheath.fades)}) * ${both(sheath.gain)} * (0.55 + 0.9 * torn) * smoothstep(0.0, 0.12, share);
  float blue = exp(-down / ${n(breath.metres)} - pow(max(from / ${n(FLAME.mouth)}, 0.0), 4.0)) * ${n(breath.gain)};
  vec3 centre = mix(${glslVector(heart.colour)}, ${glslVector(FLAME.orbit.core)}, uVacuum);
  vec3 fringe = mix(${glslVector(sheath.colour)}, ${glslVector(FLAME.orbit.fringe)}, uVacuum);
  vec3 light = centre * inner + ${glslVector(cells.colour)} * knot + fringe * outer + ${glslVector(breath.colour)} * blue;
  return light * (1.0 - smoothstep(wide * 0.62, wide * 0.98, from)) * (1.0 - smoothstep(0.7, 1.0, share));
}
void main(){
  if (uPower < ${n(FLAME.least)}) discard;
  float wide = ${both(FLAME.wide)}, deep = ${both(FLAME.long)};
  vec3 way = normalize(vLocal - vEye);
  float flatWay = max(dot(way.xy, way.xy), 0.000001), toward = dot(vEye.xy, way.xy), room = toward * toward - flatWay * (dot(vEye.xy, vEye.xy) - wide * wide);
  if (room <= 0.0) discard;
  float chord = sqrt(room), along = abs(way.z) < 0.0001 ? 0.0001 : way.z, one = -vEye.z / along, two = (-deep - vEye.z) / along;
  float from = max(max((-toward - chord) / flatWay, min(one, two)), 0.0), to = min((-toward + chord) / flatWay, max(one, two));
  if (to <= from) discard;
  float stride = (to - from) / max(uSteps, 1.0);
  vec3 light = vec3(0.0);
  for (int i = 0; i < ${FLAME.steps} && float(i) < uSteps; i++) light += fireAt(vEye + way * (from + (float(i) + 0.5) * stride), deep, wide);
  float shake = 1.0 + ${n(FLAME.shake)} * sin(uClock * 47.0) * sin(uClock * 19.3);
  gl_FragColor = vec4(light * stride * uPower * shake, 0.0);
}`;

export interface RocketFlame {
  readonly mesh: THREE.InstancedMesh;
  readonly mouths: Float32Array;
  update(share: number, v: number, dt: number): void;
  dispose(): void;
}

export const flamePower = (share: number): number => {
  const burn = rocketBurn(share);
  return burn * (1 + FLAME.burst.gain * Math.exp(-(((burn - FLAME.burst.peak) / 0.2) ** 2)));
};

export function createRocketFlame(): RocketFlame {
  const uniforms = { uPower: { value: 0 }, uVacuum: { value: 0 }, uClock: { value: 0 }, uSteps: flameSteps }, mouths = new Float32Array(32);
  const material = new THREE.ShaderMaterial({ name: 'voyage-flame', uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, premultipliedAlpha: true, depthWrite: false, side: THREE.BackSide });
  const geometry = jetGeometry(), mesh = new THREE.InstancedMesh(geometry, material, 2);
  mesh.name = 'Voyage rocket flame';
  mesh.instanceMatrix = new THREE.InstancedBufferAttribute(mouths, 16).setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = FLAME.order;
  mesh.layers.set(UNREFLECTED_LAYER);
  mesh.layers.enable(WATER_LAYER);
  mesh.visible = false;
  return {
    mesh,
    mouths,
    update(share, v, dt) {
      uniforms.uPower.value = flamePower(share);
      uniforms.uVacuum.value = vacuumAt(v);
      uniforms.uClock.value = (uniforms.uClock.value + dt) % FLAME.clock;
      mesh.visible = uniforms.uPower.value > FLAME.least;
      mesh.instanceMatrix.needsUpdate = mesh.visible;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
      mesh.dispose();
    },
  };
}
