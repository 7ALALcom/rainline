import * as THREE from 'three';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import type { Vent } from './sea-vents.ts';
import { drawnInWater, WATER, type Sea } from './sea-water.ts';
import { GLOWS } from './voyage-light.ts';

export const PLUME = {
  seed: 4621,
  pictures: ['mirage/launch/puff-light.webp', 'mirage/launch/puff-shade.webp'],
  puffs: 24, light: 11,
  life: 9, tall: [17, 27], drift: [1.6, 4.2], curl: 0.75,
  size: [0.8, 7.4], grows: 0.8, spin: 0.09,
  dark: [0.2, 0.186, 0.172],
  dense: 0.94, opens: [0, 0.05], thins: [0.42, 1],
  lamp: 760, flat: 0.24, ambient: [0.05, 0.072, 0.086], glow: 3.4,
  under: { colour: [1.0, 0.4, 0.12], power: 1.9, fades: 5.2 },
  cells: 4, cell: 0.982, cut: 0.004, near: [2.5, 7],
  order: 30, shown: 446,
} as const;

const VERTEX = `attribute vec4 aFrom, aWay, aLook;
varying vec4 vAt; varying vec3 vPuff;
void main(){
  float share = fract(uVoyageTime / ${number(PLUME.life)} + aFrom.w), high = 1.0 - (1.0 - share) * (1.0 - share) * 0.55 - (1.0 - share) * 0.45;
  vec3 place = aFrom.xyz + vec3(aWay.x, 0.0, aWay.z) * share * share + vec3(0.0, aWay.y * high, 0.0);
  place += vec3(sin(share * 9.0 + aLook.w * 6.28 + aFrom.x), 0.0, cos(share * 7.3 + aLook.w * 6.28)) * ${number(PLUME.curl)} * share;
  float size = mix(aLook.y, aLook.z, pow(max(share, 0.0001), ${number(PLUME.grows)})), spin = aLook.w * 6.2831853 + uVoyageTime * ${number(PLUME.spin)} * (aLook.w > 0.5 ? 1.0 : -1.0), c = cos(spin), s = sin(spin);
  vec2 turned = vec2(c * position.x + s * position.y, c * position.y - s * position.x);
  mat3 seen = mat3(viewMatrix);
  vVoyage = place + (vec3(seen[0].x, seen[1].x, seen[2].x) * position.x + vec3(seen[0].y, seen[1].y, seen[2].y) * position.y) * size * 0.5;
  vAt = vec4((vec2(mod(aLook.x, 4.0), floor(aLook.x * 0.25)) + 0.5 + vec2(turned.x, -turned.y) * ${number(0.5 * PLUME.cell)}) * 0.25, c, s);
  vPuff = vec3(share, smoothstep(${PLUME.opens.map(number).join(', ')}, share) * (1.0 - smoothstep(${PLUME.thins.map(number).join(', ')}, share)) * smoothstep(${PLUME.near.map(number).join(', ')}, distance(place, cameraPosition)), length(position.xy));
  gl_Position = projectionMatrix * viewMatrix * vec4(vVoyage, 1.0);
}`;

const FRAGMENT = `uniform sampler2D tPuffLight, tPuffShade;
varying vec4 vAt; varying vec3 vPuff;
float sixWay(vec3 world, vec3 near, vec3 far){
  vec3 seen = (viewMatrix * vec4(world, 0.0)).xyz, way = vec3(vAt.z * seen.x + vAt.w * seen.y, vAt.z * seen.y - vAt.w * seen.x, seen.z), up = max(way, vec3(0.0)), down = max(-way, vec3(0.0));
  return dot(up * up, near) + dot(down * down, far);
}
void main(){
  vec4 near = texture2D(tPuffLight, vAt.xy);
  vec2 shade = texture2D(tPuffShade, vAt.xy).rg;
  near.a *= 1.0 - smoothstep(0.86, 1.0, vPuff.z);
  float worn = vPuff.x * 0.8, alpha = near.a * smoothstep(worn - 0.4, worn + 0.16, near.b * 0.7 + near.a * 0.3) * vPuff.y * ${number(PLUME.dense)};
  if (alpha < ${number(PLUME.cut)}) discard;
  vec3 far = vec3(shade, 0.1 + 0.9 * exp(-near.a * 3.0)), to = uCraft + uCraftAhead * ${number(WATER.flood.ahead)} - vVoyage;
  float even = (near.r + near.g + near.b + shade.r + shade.g) * 0.2, metres = max(length(to), 0.1), wide = smoothstep(-0.8, 0.6, -dot(to, uCraftAhead) / metres);
  vec3 lit = ${vector(PLUME.ambient)} * (near.g + 0.5 * even) + ${vector(WATER.flood.colour)} * exp(-${vector(WATER.flood.take)} * metres) * (uLamps * ${number(PLUME.lamp)} * wide / (metres * metres + ${number(WATER.flood.soft)}) * mix(sixWay(to / metres, near.rgb, far), even, ${number(PLUME.flat)}));
  lit += ${vector(PLUME.under.colour)} * (${number(PLUME.under.power)} * exp(-vPuff.x * ${number(PLUME.under.fades)})) * mix(sixWay(vec3(0.0, -1.0, 0.0), near.rgb, far), even, 0.35);
  for (int i = 0; i < ${GLOWS}; i++) {
    vec3 way, warm = glowLight(i, vVoyage, way);
    lit += warm * ${number(PLUME.glow)} * mix(sixWay(way, near.rgb, far), even, 0.25);
  }
  gl_FragColor = vec4(throughWater(${vector(PLUME.dark)} * lit, vVoyage) * alpha, alpha);
}`;

export function buildPlumes(sea: Sea, vents: readonly Vent[], light: THREE.Texture, shade: THREE.Texture): THREE.Mesh {
  const random = seededRandom(PLUME.seed), from: number[] = [], way: number[] = [], look: number[] = [], puffs = sea.light ? PLUME.light : PLUME.puffs, bounds = new THREE.Box3();
  for (const { mouths } of vents) for (const [k, mouth] of mouths.entries()) {
    if (k > 2) continue;
    const tall = between(random, PLUME.tall[0], PLUME.tall[1]) * (k === 0 ? 1 : 0.7), turn = random() * 7, drift = between(random, PLUME.drift[0], PLUME.drift[1]), phase = random();
    for (let i = 0; i < puffs; i++) {
      from.push(mouth.x, mouth.y - 0.1, mouth.z, (i + random() * 0.6) / puffs + phase);
      way.push(Math.cos(turn) * drift, tall * between(random, 0.9, 1.1), Math.sin(turn) * drift, 0);
      look.push(Math.floor(random() * 16), PLUME.size[0] * between(random, 0.8, 1.2), PLUME.size[1] * between(random, 0.75, 1.2) * (k === 0 ? 1 : 0.7), random());
    }
    bounds.expandByPoint(mouth);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('aFrom', new THREE.InstancedBufferAttribute(new Float32Array(from), 4));
  geometry.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(new Float32Array(look), 4));
  geometry.instanceCount = look.length / 4;
  geometry.boundingSphere = bounds.expandByScalar(PLUME.tall[1] + 6).getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(geometry, drawnInWater(sea, { vertex: VERTEX, fragment: FRAGMENT, uniforms: { tPuffLight: { value: light }, tPuffShade: { value: shade } } }, { ...HOLDS_VEIL, depthWrite: false }));
  mesh.name = 'Black smoke of the vents';
  mesh.renderOrder = PLUME.order;
  return mesh;
}
