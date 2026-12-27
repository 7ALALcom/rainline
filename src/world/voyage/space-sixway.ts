import * as THREE from 'three';
import { clamp, lerp } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import type { PuffSheets } from '../../fx/puff-sheets.ts';
import { glslNumber as number } from '../mirage/glsl.ts';
import { between, seededRandom, type Random } from '../random.ts';

export const SIX_WAY = { cells: 16, across: 4, cell: 0.985, rim: [0.8, 1], far: { least: 0.08, most: 0.92, thick: 3 }, cut: 0.004 } as const;

const { across, cell, rim, far } = SIX_WAY;

export const PUFF_VERTEX_GLSL = `varying vec4 vAt;
varying vec3 vSun, vOver, vPlace;
varying float vThick;
void puffAt(vec3 middle, float size, float cell, float spin, vec3 sunWay){
  float c = cos(spin), s = sin(spin);
  mat3 seen = mat3(viewMatrix);
  vec2 corner = position.xy, turned = vec2(c * corner.x + s * corner.y, c * corner.y - s * corner.x);
  vPlace = middle + (vec3(seen[0].x, seen[1].x, seen[2].x) * corner.x + vec3(seen[0].y, seen[1].y, seen[2].y) * corner.y) * size * 0.5;
  vAt = vec4((vec2(mod(cell, ${number(across)}), floor(cell / ${number(across)})) + 0.5 + vec2(turned.x, -turned.y) * ${number(cell / 2)}) / ${number(across)}, turned);
  vec3 sun = seen * sunWay, over = seen[1];
  vSun = vec3(c * sun.x + s * sun.y, c * sun.y - s * sun.x, sun.z);
  vOver = vec3(c * over.x + s * over.y, c * over.y - s * over.x, over.z);
}`;

export const PUFF_FRAGMENT_GLSL = `uniform sampler2D tLight, tShade;
varying vec4 vAt;
varying vec3 vSun, vOver, vPlace;
varying float vThick;
struct Puff { float body, sunny, over, under, inner; };
float sixWay(vec3 way, vec3 near, vec3 far){
  vec3 up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
Puff puffSeen(){
  vec4 near = texture2D(tLight, vAt.xy);
  vec3 far = vec3(texture2D(tShade, vAt.xy).rg, ${number(far.least)} + ${number(far.most)} * exp(-near.a * ${number(far.thick)})), over = normalize(vOver);
  return Puff(near.a * (1.0 - smoothstep(${number(rim[0])}, ${number(rim[1])}, length(vAt.zw))) * vThick, sixWay(normalize(vSun), near.rgb, far), sixWay(over, near.rgb, far), sixWay(-over, near.rgb, far), near.b);
}`;

export function puffQuads(count: number): THREE.InstancedBufferGeometry {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = count;
  return geometry;
}

type Rgb = readonly [number, number, number];
type Span = readonly [number, number];

export interface CloudPuff {
  readonly at: readonly [number, number, number];
  readonly size: number;
  readonly thick: number;
  readonly lit: number;
}

export interface Heap {
  readonly wide: number;
  readonly tall: number;
  readonly puffs: number;
  readonly size: Span;
  readonly thick: Span;
}

export interface PuffLook {
  readonly sun: Rgb;
  readonly sky: Rgb;
  readonly milky: number;
  readonly under: Span;
  readonly near: Span;
}

export const HEAPS = { rises: 1.6, narrows: 0.7, shrinks: 0.45, sits: 0.2, lit: [0.62, 0.55], least: 0.3, most: 1.15, base: [0.42, 0.45], spin: 0.35 } as const;

export function heapPuffs(random: Random, middle: THREE.Vector3, up: THREE.Vector3, sun: THREE.Vector3, { wide, tall, puffs, size, thick }: Heap): CloudPuff[] {
  const side = new THREE.Vector3().crossVectors(up, sun).normalize(), across = new THREE.Vector3().crossVectors(side, up), spot = new THREE.Vector3();
  return Array.from({ length: puffs }, () => {
    const turn = random() * Math.PI * 2, out = Math.sqrt(random()), rise = random() ** HEAPS.rises * (1 - out * HEAPS.narrows), grown = between(random, size[0], size[1]) * (1 + HEAPS.shrinks * (0.4 - out));
    spot.set(0, 0, 0).addScaledVector(side, Math.cos(turn) * out * wide).addScaledVector(across, Math.sin(turn) * out * wide).addScaledVector(up, rise * tall + grown * HEAPS.sits);
    const lit = clamp(HEAPS.lit[0] + HEAPS.lit[1] * spot.dot(sun) / wide, HEAPS.least, HEAPS.most) * lerp(HEAPS.base[0], 1, clamp(rise / HEAPS.base[1], 0, 1));
    return { at: spot.add(middle).toArray(), size: grown, thick: between(random, thick[0], thick[1]), lit };
  });
}

const CLOUD_VERTEX = `attribute vec4 aSpot;
attribute vec4 aLook;
uniform vec3 uSun;
uniform vec2 uNear;
varying float vLit;
${PUFF_VERTEX_GLSL}
void main(){
  puffAt(aSpot.xyz, aSpot.w, aLook.x, aLook.y, uSun);
  vThick = aLook.z * smoothstep(uNear.x, uNear.y, distance(cameraPosition, aSpot.xyz));
  vLit = aLook.w;
  gl_Position = projectionMatrix * viewMatrix * vec4(vPlace, 1.0);
}`;

const CLOUD_FRAGMENT = `${PUFF_FRAGMENT_GLSL}
uniform vec3 uSunTone, uSkyTone;
uniform vec2 uUnder;
uniform float uMilky, uShown;
varying float vLit;
void main(){
  Puff puff = puffSeen();
  float body = puff.body * uShown;
  if (body < ${number(SIX_WAY.cut)}) discard;
  gl_FragColor = vec4((uSunTone * mix(puff.sunny, 0.5, uMilky) * vLit + uSkyTone * mix(uUnder.x, uUnder.y, puff.over)) * body, body);
}`;

export function puffClouds(puffs: readonly CloudPuff[], { light, shade }: Pick<PuffSheets, 'light' | 'shade'>, sun: THREE.Vector3, look: PuffLook, order: number): { readonly mesh: THREE.Mesh; readonly shown: THREE.IUniform<number> } {
  const random = seededRandom(puffs.length), geometry = puffQuads(puffs.length), shown = { value: 1 }, box = new THREE.Box3(), spot = new THREE.Vector3();
  geometry.setAttribute('aSpot', new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap(({ at, size }) => [...at, size])), 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(puffs.flatMap(({ thick, lit }, i) => [i * 5 % SIX_WAY.cells, between(random, -HEAPS.spin, HEAPS.spin), thick, lit])), 4));
  for (const { at, size } of puffs) box.expandByPoint(spot.set(...at).addScalar(size)).expandByPoint(spot.set(...at).addScalar(-size));
  geometry.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
  const uniforms = { tLight: { value: light }, tShade: { value: shade }, uSun: { value: sun }, uSunTone: { value: new THREE.Vector3(...look.sun) }, uSkyTone: { value: new THREE.Vector3(...look.sky) }, uUnder: { value: new THREE.Vector2(...look.under) }, uNear: { value: new THREE.Vector2(...look.near) }, uMilky: { value: look.milky }, uShown: shown };
  const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: CLOUD_VERTEX, fragmentShader: CLOUD_FRAGMENT, ...HOLDS_VEIL }));
  mesh.renderOrder = order;
  return { mesh, shown };
}
