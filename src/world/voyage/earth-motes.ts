import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as n } from '../mirage/glsl.ts';
import { GRAIN_GLSL, type EarthUniforms } from './earth-glsl.ts';
import { sowing, type Mood, type MoodMix, type Triple } from './earth-plan.ts';

export interface MoteLook {
  readonly colour: Triple;
  readonly bright: number;
  readonly wide: number;
  readonly amount: number;
  readonly twinkle: number;
  readonly drift: number;
}

const NONE: MoteLook = { colour: [0, 0, 0], bright: 0, wide: 0.006, amount: 0, twinkle: 0, drift: 0 };

export const MOTES = {
  seed: 902,
  count: 640,
  behind: 9,
  cycle: 74,
  near: 2.2,
  far: 27,
  shutter: 0.55,
  least: 0.16,
  pixel: 0.001,
  eye: [2, 7],
  fades: [44, 62],
  wander: 0.7,
} as const;

export const MOTE_LOOKS: Readonly<Record<Mood, MoteLook>> = {
  clay: NONE,
  bore: NONE,
  gallery: { colour: [0.7, 0.8, 0.85], bright: 0.4, wide: 0.005, amount: 0.4, twinkle: 0.5, drift: 0 },
  crystals: { colour: [0.67, 0.94, 1], bright: 0.9, wide: 0.005, amount: 0.36, twinkle: 0.6, drift: 0.1 },
  hot: NONE,
  magma: { colour: [1, 0.3, 0.04], bright: 3.2, wide: 0.02, amount: 1, twinkle: 0.45, drift: 0.55 },
  mantle: NONE,
  melt: NONE,
  core: { colour: [1, 0.74, 0.4], bright: 2.6, wide: 0.026, amount: 0.8, twinkle: 0.2, drift: 0.5 },
  cooling: { colour: [1, 0.6, 0.24], bright: 2.4, wide: 0.026, amount: 0.8, twinkle: 0.2, drift: 0.5 },
  throat: { colour: [1, 0.3, 0.045], bright: 4.4, wide: 0.022, amount: 1, twinkle: 0.45, drift: -0.35 },
  crater: { colour: [1, 0.36, 0.07], bright: 3.4, wide: 0.022, amount: 0.8, twinkle: 0.45, drift: -0.35 },
};

const { behind, cycle, near, far, shutter, least, pixel, eye, fades, wander } = MOTES;

const VERTEX = `${GRAIN_GLSL}
uniform float uMetres, uVoyageTime;
uniform vec3 uHere, uLeft, uUp, uForward, uMote;
uniform vec4 uMoteKind;
attribute vec4 aSeed;
varying vec4 vMote;
void main(){
  float run = aSeed.x * ${n(cycle)} - uMetres * (1.0 + uMoteKind.w), along = mod(run, ${n(cycle)}), turn = floor(run / ${n(cycle)}), angle = (aSeed.y + speck(vec2(turn, aSeed.z * 91.0))) * 6.2832;
  float reach = mix(${n(near)}, ${n(far)}, sqrt(speck(vec2(aSeed.w * 57.0, turn)))), swing = uVoyageTime * (0.6 + aSeed.z) + aSeed.w * 6.2832;
  vec3 at = uHere + uForward * (along - ${n(behind)}) + uLeft * (cos(angle) * reach + sin(swing) * ${n(wander)}) + uUp * (sin(angle) * reach + cos(swing * 1.3) * ${n(wander)});
  float lengthwise = max(${n(least)}, ${n(shutter)} * (1.0 + uMoteKind.w) * (0.5 + aSeed.w));
  vec3 place = at + uForward * lengthwise * (position.y - 0.5);
  vec4 seen = viewMatrix * vec4(place, 1.0), ahead = viewMatrix * vec4(uForward, 0.0);
  float metres = max(-seen.z, 0.05), size = uMoteKind.x * (0.45 + 1.1 * aSeed.z * aSeed.z), wide = max(size, metres * ${n(pixel)});
  vec2 side = normalize(vec2(-ahead.y * seen.z + ahead.z * seen.y, ahead.x * seen.z - ahead.z * seen.x) + vec2(0.00001, 0.0));
  seen.xy += side * position.x * wide;
  float shows = smoothstep(${n(eye[0])}, ${n(eye[1])}, metres) * (1.0 - smoothstep(${n(fades[0])}, ${n(fades[1])}, along)) * smoothstep(0.0, 3.0, along) * smoothstep(aSeed.z, aSeed.z + 0.1, uMoteKind.y * 1.1) * (size / wide);
  shows *= mix(1.0, pow(max(0.5 + 0.5 * sin(uMetres * (0.35 + aSeed.w) + aSeed.y * 40.0), 0.0), 3.0) * 1.8, uMoteKind.z);
  vMote = vec4(uMote * shows * (0.4 + aSeed.w), position.x);
  gl_Position = shows > 0.002 ? projectionMatrix * seen : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const FRAGMENT = `varying vec4 vMote;
void main(){ gl_FragColor = vec4(vMote.rgb * (1.0 - vMote.w * vMote.w), 0.0); }`;

export interface Motes {
  readonly mesh: THREE.Mesh;
  update(mix: MoodMix): void;
}

export function createMotes(uniforms: EarthUniforms, light: boolean): Motes {
  const count = Math.round(MOTES.count * (light ? 0.5 : 1)), roll = sowing(MOTES.seed), seeds = new Float32Array(count * 4), shape = new THREE.PlaneGeometry(2, 1), geometry = new THREE.InstancedBufferGeometry();
  shape.translate(0, 0.5, 0);
  for (let i = 0; i < count; i++) seeds.set([(i + roll()) / count, roll(), roll(), roll()], i * 4);
  geometry.setIndex(shape.index);
  geometry.setAttribute('position', shape.getAttribute('position'));
  geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
  geometry.instanceCount = count;
  const mote = { value: new THREE.Vector3() }, kind = { value: new THREE.Vector4() };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms: { ...uniforms, uMote: mote, uMoteKind: kind }, vertexShader: VERTEX, fragmentShader: FRAGMENT, fog: false, side: THREE.DoubleSide, ...HOLDS_VEIL }));
  mesh.name = 'Motes';
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = 7;
  return {
    mesh,
    update({ from, to, share }) {
      const a = MOTE_LOOKS[from], b = MOTE_LOOKS[to], swaps = a.amount > 0 && b.amount > 0 && a.drift !== b.drift, amount = lerp(a.amount, b.amount, share) * (swaps ? Math.abs(1 - share * 2) : 1), lit = lerp(a.bright, b.bright, share);
      mesh.visible = amount > 0.001;
      if (!mesh.visible) return;
      const one = a.amount > 0 ? a : b, two = b.amount > 0 ? b : a;
      mote.value.set(lerp(one.colour[0], two.colour[0], share), lerp(one.colour[1], two.colour[1], share), lerp(one.colour[2], two.colour[2], share)).multiplyScalar(lit);
      kind.value.set(lerp(one.wide, two.wide, share), amount, lerp(one.twinkle, two.twinkle, share), share < 0.5 ? one.drift : two.drift);
    },
  };
}
