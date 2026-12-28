import * as THREE from 'three';
import { SEA_LEVEL } from '../../../sim/mirage/sky-way.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import { SEA_SUN } from './sea-light.ts';
import { drawnInWater, type Sea } from './sea-water.ts';

export const SHAFTS = {
  seed: 5209, count: 104, light: 64,
  runs: [30, 453], across: [6, 46],
  wide: [1.1, 4.7], below: [36, 58], spreads: 1.25,
  strength: 0.225, fades: 1.75, near: [4, 18],
  sway: 0.7, order: 20, until: 510,
  streams: [[74, 7], [103, -9], [154, 13], [203, -7], [241, 9], [295, -11], [334, 11], [375, -12], [418, 8]],
  cluster: 4, separation: 2.3, bright: 1.34,
} as const;

export function buildShafts({ path }: Pick<RealmTools, 'path'>, sea: Sea): { readonly mesh: THREE.Mesh; update(v: number): void } {
  const random = seededRandom(SHAFTS.seed), count = sea.light ? SHAFTS.light : SHAFTS.count, tops = new Float32Array(count * 4), looks = new Float32Array(count * 4), basis = freshBasis(), spot = new THREE.Vector3();
  const streamCount = SHAFTS.streams.length * SHAFTS.cluster;
  for (let i = 0; i < count; i++) {
    const stream = SHAFTS.streams[Math.floor(i / SHAFTS.cluster)], off = i % SHAFTS.cluster;
    const v = stream ? stream[0] + between(random, -3, 3) : SHAFTS.runs[0] + (i - streamCount + random()) / (count - streamCount) * (SHAFTS.runs[1] - SHAFTS.runs[0]);
    const across = stream ? stream[1] + (off - 1.5) * SHAFTS.separation : (random() < 0.5 ? -1 : 1) * between(random, SHAFTS.across[0], SHAFTS.across[1]);
    basisAt(path, v, 'down', basis);
    besidePath(basis, across, 0, 0, spot);
    const run = Math.max(0, SEA_LEVEL - spot.y) / SEA_SUN[1], width = SHAFTS.wide[0] + (SHAFTS.wide[1] - SHAFTS.wide[0]) * random() ** 1.7;
    tops.set([spot.x + SEA_SUN[0] * run, spot.z + SEA_SUN[2] * run, stream && off ? width * 0.47 : width, random()], i * 4);
    looks.set([run + between(random, SHAFTS.below[0], SHAFTS.below[1]), stream ? SHAFTS.bright : between(random, 0.35, 1), random(), 0], i * 4);
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 0.34, 0, -1, 0.34, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
  geometry.setAttribute('aTop', new THREE.InstancedBufferAttribute(tops, 4));
  geometry.setAttribute('aLook', new THREE.InstancedBufferAttribute(looks, 4));
  geometry.instanceCount = count;
  const mesh = new THREE.Mesh(geometry, drawnInWater(sea, {
    vertex: `attribute vec4 aTop, aLook; varying vec4 vBeam;
const vec3 AXIS = vec3(${SEA_SUN.map((part) => number(-part)).join(', ')});
void main(){
  float slow = uVoyageTime * 0.23 + aTop.w * 40.0;
  vec3 place = vec3(aTop.x + sin(slow) * ${number(SHAFTS.sway)}, ${number(SEA_LEVEL - 0.2)}, aTop.y + cos(slow * 0.8) * ${number(SHAFTS.sway)}) + AXIS * position.y * aLook.x, aside = cross(AXIS, place - cameraPosition);
  place += aside / max(length(aside), 0.001) * position.x * aTop.z * (1.0 + ${number(SHAFTS.spreads)} * position.y);
  vVoyage = place;
  vBeam = vec4(position.xy, aTop.w, aLook.y * (0.72 + 0.28 * sin(uVoyageTime * 0.9 + aLook.z * 30.0)));
  gl_Position = projectionMatrix * viewMatrix * vec4(place, 1.0);
}`,
    fragment: `varying vec4 vBeam;
void main(){
  float across = 1.0 - vBeam.x * vBeam.x, metres = distance(vVoyage, cameraPosition), clear = seaClear(metres);
  vec3 speck = mottle(vec2(vBeam.x * 0.13 + vBeam.z * 7.0 + uVoyageTime * 0.004, vBeam.z * 3.0 + uVoyageTime * 0.013));
  float strands = 0.29 + 0.86 * smoothstep(0.3, 0.8, speck.r) + 0.75 * smoothstep(0.5, 0.87, speck.b);
  float bright = across * across * strands * smoothstep(0.0, 0.05, vBeam.y) * exp(-vBeam.y * ${number(SHAFTS.fades)}) * (1.0 - smoothstep(0.7, 1.0, vBeam.y)) * smoothstep(${SHAFTS.near.map(number).join(', ')}, metres) * clear;
  bright *= 0.4 + 0.6 * smoothstep(-0.6, 0.15, (vVoyage.y - cameraPosition.y) / max(0.1, metres));
  gl_FragColor = vec4(uShafts * (bright * vBeam.w * ${number(SHAFTS.strength)}), 0.0);
}`,
  }, { ...HOLDS_VEIL, depthWrite: false, side: THREE.DoubleSide }));
  mesh.name = 'Shafts of the evening sun';
  mesh.frustumCulled = false;
  mesh.renderOrder = SHAFTS.order;
  return { mesh, update: (v) => { mesh.visible = v < SHAFTS.until; } };
}
