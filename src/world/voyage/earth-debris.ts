import * as THREE from 'three';
import { smoothstep } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as n } from '../mirage/glsl.ts';
import { planeGeometry } from './earth-crystals.ts';
import { stonePlanes } from './earth-gems.ts';
import { COMMON_GLSL, GRAIN_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { BORE, LAYERS, sowing, type Layer } from './earth-plan.ts';
import { createSleeve } from './earth-sleeve.ts';
import { litByVoyage } from './voyage-light.ts';

export const DEBRIS = {
  chips: { seed: 77, sides: 11, count: 230, cycle: 27, ends: 23, from: 0.7, size: [0.03, 0.2], far: [1.95, 4.5], most: 5.3, back: [1, 1.5], fling: [0.01, 0.16], spin: 0.85, eye: [0.9, 2.8], squash: [0.45, 1] },
  sparks: { count: 270, cycle: 11, from: 0.36, back: [0.9, 1.9], fling: [0.3, 1.05], near: 0.2, long: [0.16, 0.85], wide: 0.0065, pixel: 0.0009, bright: 4.4, eye: [1.4, 5], fades: 0.55 },
  dust: { from: -7.6, to: 5.1, wide: [3.1, 5.35], rings: 14, around: 40, broad: [2, 0.031], fine: [5, 0.083], drift: 0.35, thin: [0.4, 0.86], most: 0.54, ends: [2.4, 0.7], lit: 2.3, litAhead: true, eye: [0.6, 3] },
  bite: { chips: 1.5, dust: [0.52, 1], hot: [0.2, 0.075, 0.02] },
} as const;

const { chips, sparks, dust, bite } = DEBRIS;

const PLACE_GLSL = `uniform float uDrilling, uBite;
uniform vec3 uDrill;
uniform vec3 uHere, uLeft, uUp, uForward;
vec3 cutOrigin(float behind){
  return uHere + uLeft * uDrill.x + uUp * uDrill.y + uForward * (uDrill.z - behind);
}`;

const chipVertexPars = `${GRAIN_GLSL}
${PLACE_GLSL}
attribute vec4 aSeed;
varying vec3 vChip;`;

const CHIP_VERTEX = `float chipRun = uMetres + aSeed.x * ${n(chips.cycle)}, chipAge = mod(chipRun, ${n(chips.cycle)}), chipTurn = floor(chipRun / ${n(chips.cycle)});
vec2 chipDice = speck2(vec2(aSeed.y * 91.7, chipTurn * 3.1)), chipMore = speck2(vec2(chipTurn * 5.3 + 2.0, aSeed.z * 57.1));
float chipBehind = ${n(chips.from)} + chipAge * mix(${n(chips.back[0])}, ${n(chips.back[1])}, chipDice.x);
float chipFar = min(mix(${n(chips.far[0])}, ${n(chips.far[1])}, chipDice.y) + chipAge * mix(${n(chips.fling[0])}, ${n(chips.fling[1])}, chipMore.x), ${n(chips.most)}), chipRound = (aSeed.y + chipMore.y) * 6.2832;
vec3 chipAt = cutOrigin(chipBehind) + uLeft * (cos(chipRound) * chipFar) + uUp * (sin(chipRound) * chipFar);
float chipSize = mix(${n(chips.size[0])}, ${n(chips.size[1])}, aSeed.w * aSeed.w * aSeed.w) * (1.0 + uBite * ${n(bite.chips)}) * smoothstep(0.0, 0.9, chipAge) * (1.0 - smoothstep(${n(chips.ends)}, ${n(chips.cycle)}, chipAge)) * smoothstep(${n(chips.eye[0])}, ${n(chips.eye[1])}, distance(chipAt, cameraPosition)) * smoothstep(aSeed.z * 0.8, aSeed.z * 0.8 + 0.2, uDrilling);
vec3 chipAxis = normalize(vec3(chipDice - 0.5, chipMore.x - 0.5) + vec3(0.001, 0.0, 0.002));
float chipSpin = chipAge * ${n(chips.spin)} + chipMore.y * 40.0, chipCos = cos(chipSpin), chipSin = sin(chipSpin);
vec3 chipForm = transformed * vec3(mix(${n(chips.squash[0])}, ${n(chips.squash[1])}, chipMore.x), mix(${n(chips.squash[0])}, ${n(chips.squash[1])}, chipMore.y), 1.0);
transformed = chipAt + chipSize * (chipForm * chipCos + cross(chipAxis, chipForm) * chipSin + chipAxis * dot(chipAxis, chipForm) * (1.0 - chipCos));
vNormal = normalize(normalMatrix * (normal * chipCos + cross(chipAxis, normal) * chipSin + chipAxis * dot(chipAxis, normal) * (1.0 - chipCos)));
vChip = position + aSeed.xyz * 7.0;`;

export interface Debris {
  readonly group: THREE.Group;
  readonly overlays: readonly THREE.Object3D[];
  update(v: number, drilling: number, biting: number): void;
}

function seeds(count: number, seed: number): THREE.InstancedBufferAttribute {
  const roll = sowing(seed), values = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) values.set([(i + roll()) / count, roll(), roll(), roll()], i * 4);
  return new THREE.InstancedBufferAttribute(values, 4);
}

function repeated(shape: THREE.BufferGeometry, count: number, seed: number): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(shape.index);
  geometry.setAttribute('aSeed', seeds(count, seed));
  geometry.instanceCount = count;
  return geometry;
}

const alone = (mesh: THREE.Mesh, name: string): THREE.Mesh => {
  mesh.name = name;
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  return mesh;
};

export function layerToneAt(at: number, dark: THREE.Color, light: THREE.Color): void {
  let i = 0;
  while (i < LAYERS.length - 1 && at >= (LAYERS[i + 1]?.at ?? Number.POSITIVE_INFINITY)) i++;
  const here: Layer = LAYERS[i] ?? LAYERS[0], next = LAYERS[i + 1] ?? here, share = next === here ? 0 : smoothstep(next.at - BORE.wide * 1.2, next.at, at);
  dark.setRGB(...here.dark).lerp(blend.setRGB(...next.dark), share);
  light.setRGB(...here.light).lerp(blend.setRGB(...next.light), share);
}

const blend = new THREE.Color();

const SPARK_VERTEX = `${GRAIN_GLSL}
${PLACE_GLSL}
uniform float uMetres, uTall;
attribute vec4 aSeed;
varying vec3 vSpark;
void main(){
  float run = uMetres + aSeed.x * ${n(sparks.cycle)}, age = mod(run, ${n(sparks.cycle)}), turn = floor(run / ${n(sparks.cycle)});
  vec2 dice = speck2(vec2(aSeed.y * 71.3, turn * 2.7)), more = speck2(vec2(turn * 4.1 + 1.0, aSeed.z * 33.7));
  float around = (dice.x + aSeed.y) * 6.2832, back = mix(${n(sparks.back[0])}, ${n(sparks.back[1])}, more.x), fling = mix(${n(sparks.fling[0])}, ${n(sparks.fling[1])}, dice.y * dice.y), life = age / ${n(sparks.cycle)};
  vec3 beside = uLeft * cos(around) + uUp * sin(around), way = beside * fling - uForward * back;
  vec3 at = cutOrigin(${n(sparks.from)}) + beside * ${n(sparks.near)} + way * age;
  float reach = mix(${n(sparks.long[0])}, ${n(sparks.long[1])}, more.y) * min(age, 1.0);
  vec3 place = at - normalize(way) * reach * (0.5 - position.y);
  vec4 eye = viewMatrix * vec4(place, 1.0), ahead = viewMatrix * vec4(way, 0.0);
  float metres = max(-eye.z, 0.05), wide = max(${n(sparks.wide)} * (0.5 + aSeed.w), metres * ${n(sparks.pixel)});
  vec2 side = normalize(vec2(-ahead.y * eye.z + ahead.z * eye.y, ahead.x * eye.z - ahead.z * eye.x) + vec2(0.00001, 0.0));
  eye.xy += side * position.x * wide;
  float shows = smoothstep(${n(sparks.eye[0])}, ${n(sparks.eye[1])}, metres) * (1.0 - smoothstep(${n(sparks.fades)}, 1.0, life)) * smoothstep(aSeed.z * 0.85, aSeed.z * 0.85 + 0.15, uDrilling) * (${n(sparks.wide)} * (0.5 + aSeed.w) / wide);
  float hot = 1.0 - life * (0.55 + 0.45 * dice.y);
  vSpark = mix(vec3(1.0, 0.12, 0.012), vec3(1.0, 0.62, 0.24), smoothstep(0.25, 0.95, hot)) * hot * hot * shows * ${n(sparks.bright)};
  gl_Position = shows > 0.0 ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const SPARK_FRAGMENT = `varying vec3 vSpark;
void main(){ gl_FragColor = vec4(vSpark, 0.0); }`;

export function createDebris(uniforms: EarthUniforms, light: boolean): Debris {
  const group = new THREE.Group(), drilling = { value: 0 }, biting = { value: 0 }, dusty = { value: 0 }, dark = { value: new THREE.Color() }, pale = { value: new THREE.Color() }, share = light ? 0.5 : 1;
  const stones = new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0, fog: false }), stone = planeGeometry(stonePlanes(sowing(chips.seed), chips.sides));
  litByVoyage(stones, uniforms, {
    key: 'earth-chip',
    uniforms: { ...uniforms, uDrilling: drilling, uBite: biting, uChipDark: dark, uChipPale: pale, uLamps: uniforms.uRockLamps },
    vertexPars: chipVertexPars,
    vertex: CHIP_VERTEX,
    fragmentPars: `varying vec3 vChip;\nuniform vec3 uChipDark, uChipPale;\n${COMMON_GLSL}`,
    colour: 'diffuseColor.rgb = mix(uChipDark, uChipPale, smoothstep(0.25, 0.75, texture2D(tGrain, vChip.xy * 0.17 + vChip.z * 0.11).r));',
    last: THROUGH_AIR,
  });
  const chipMesh = alone(new THREE.Mesh(repeated(stone, Math.round(chips.count * share), 501), stones), 'Rock chips');
  const line = new THREE.PlaneGeometry(2, 1);
  line.translate(0, 0.5, 0);
  const spark = new THREE.ShaderMaterial({ uniforms: { ...uniforms, uDrilling: drilling, uBite: biting }, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT, fog: false, side: THREE.DoubleSide, ...HOLDS_VEIL });
  const sparkMesh = alone(new THREE.Mesh(repeated(line, Math.round(sparks.count * share), 733), spark), 'Sparks');
  const smoke = createSleeve(uniforms, dust, dusty, 'Drill dust');
  smoke.hot.setRGB(...bite.hot);
  sparkMesh.renderOrder = 6;
  group.name = 'Debris';
  group.add(chipMesh, smoke.mesh, sparkMesh);
  return {
    group, overlays: [chipMesh, smoke.mesh, sparkMesh],
    update(at, amount, burst) {
      drilling.value = amount;
      biting.value = burst;
      dusty.value = amount * (bite.dust[0] + (bite.dust[1] - bite.dust[0]) * burst);
      group.visible = amount > 0;
      layerToneAt(at + uniforms.uDrill.value.z, dark.value, pale.value);
      smoke.tone.copy(dark.value).lerp(pale.value, 0.55).multiplyScalar(0.8);
    },
  };
}
