import * as THREE from 'three';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import type { PuffSheets } from '../../fx/puff-sheets.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { BURST, BURST_GLSL, ashRise, bentAt, lipAt, type BurstUniforms } from './space-burst.ts';
import { PUFF_FRAGMENT_GLSL, PUFF_VERTEX_GLSL, puffQuads, SIX_WAY } from './space-sixway.ts';

export const PUFFS = {
  seed: 1883,
  count: { desktop: 64, phone: 30 },
  size: [13, 34],
  beyond: [2, 27],
  over: [-24, 19],
  opening: { share: 0.34, over: [-60, 6] },
  thick: [0.55, 0.95],
  spin: 0.12,
  near: [5, 17],
  tone: [0.2, 0.18, 0.165],
  sun: 0.95,
  sky: 1.25,
  lava: { over: 26, share: 0.42 },
} as const;

interface Spot { readonly turn: number; readonly out: number; readonly over: number; readonly size: number }

export function puffSpots(count: number): readonly Spot[] {
  const random = seededRandom(PUFFS.seed), { beyond, over, opening, size } = PUFFS;
  return Array.from({ length: count }, (_, i) => {
    const open = i < count * opening.share, turn = open ? BURST.lip.turn + between(random, -1.15, 1.15) : BURST.lip.turn + Math.PI + between(random, -2, 2);
    const wide = between(random, size[0], size[1]) * (open ? 0.72 : 1);
    return { turn, size: wide, out: BURST.inner + BURST.flare[0] + wide * 0.22 + between(random, beyond[0], beyond[1]), over: open ? between(random, opening.over[0], opening.over[1]) : between(random, over[0], over[1]) };
  });
}

const { tone } = PUFFS;

const VERTEX = `attribute vec4 aSpot;
attribute vec4 aLook;
${BURST_GLSL}
${PUFF_VERTEX_GLSL}
void main(){
  vec3 middle = AXIS + outAt(aSpot.x) * aSpot.y;
  middle.y = lipAt(aSpot.x) + aSpot.z;
  middle += TO_COURSE * bentAt(middle.y);
  puffAt(middle, aSpot.w, aLook.x, aLook.y + uClock * aLook.w, uSunWay);
  vThick = aLook.z * smoothstep(${number(PUFFS.near[0])}, ${number(PUFFS.near[1])}, distance(cameraPosition, middle));
  gl_Position = projectionMatrix * viewMatrix * vec4(nearer(vPlace), 1.0);
}`;

const FRAGMENT = `${BURST_GLSL}
${PUFF_FRAGMENT_GLSL}
void main(){
  Puff puff = puffSeen();
  if (puff.body < ${number(SIX_WAY.cut)}) discard;
  vec3 light = SUN_TONE * puff.sunny * ${number(PUFFS.sun / Math.PI)} + mix(SKY_BELOW, SKY_ABOVE, puff.over) * (0.25 + 0.75 * puff.over) * ${number(PUFFS.sky)} + LAVA_TONE * puff.under * exp(-max(vPlace.y - uGlowY, 0.0) / ${number(PUFFS.lava.over)}) * ${number(PUFFS.lava.share)} + flashLight(vPlace, vec3(0.0)) * puff.inner;
  gl_FragColor = vec4(hazed(${vector(tone)} * light, distance(cameraPosition, vPlace)) * puff.body, puff.body);
}`;

export function buildPuffs(uniforms: BurstUniforms, sheets: Pick<PuffSheets, 'softLight' | 'softShade' | 'light' | 'shade'>, light: boolean): { readonly mesh: THREE.Mesh; update(eye: THREE.Vector3, craftY: number): void } {
  const count = light ? PUFFS.count.phone : PUFFS.count.desktop, spots = puffSpots(count), random = seededRandom(PUFFS.seed + 1), geometry = puffQuads(count);
  const looks = spots.map((_, i): readonly [number, number, number, number] => [i * 7 % SIX_WAY.cells, random() * Math.PI * 2, between(random, PUFFS.thick[0], PUFFS.thick[1]), between(random, -PUFFS.spin, PUFFS.spin)]);
  const spot = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), look = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4), order = spots.map((_, i) => i), away = new Float32Array(count);
  spot.setUsage(THREE.DynamicDrawUsage);
  look.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('aSpot', spot);
  geometry.setAttribute('aLook', look);
  const material = new THREE.ShaderMaterial({ uniforms: { ...uniforms, tLight: { value: sheets.light }, tShade: { value: sheets.shade } }, vertexShader: VERTEX, fragmentShader: FRAGMENT, ...HOLDS_VEIL });
  const mesh = new THREE.Mesh(geometry, material), at = new THREE.Vector3(), { axis, left, course } = BURST;
  mesh.frustumCulled = false;
  mesh.renderOrder = 20;
  mesh.name = 'Ash puffs';
  return {
    mesh,
    update(eye, craftY) {
      const rise = ashRise(craftY);
      for (let i = 0; i < count; i++) {
        const each = spots[i];
        if (!each) continue;
        const y = lipAt(each.turn) + rise + each.over, bent = bentAt(y), c = Math.cos(each.turn) * each.out, s = Math.sin(each.turn) * each.out + bent;
        away[i] = at.set(axis[0] + left[0] * c + course[0] * s, y, axis[2] + left[2] * c + course[2] * s).distanceToSquared(eye);
      }
      for (let i = 1; i < count; i++) {
        const own = order[i] ?? 0, far2 = away[own] ?? 0;
        let k = i - 1;
        for (; k >= 0 && (away[order[k] ?? 0] ?? 0) < far2; k--) order[k + 1] = order[k] ?? 0;
        order[k + 1] = own;
      }
      for (let slot = 0; slot < count; slot++) {
        const own = order[slot] ?? 0, each = spots[own], shown = looks[own];
        if (!each || !shown) continue;
        spot.setXYZW(slot, each.turn, each.out, each.over, each.size);
        look.setXYZW(slot, shown[0], shown[1], shown[2], shown[3]);
      }
      spot.needsUpdate = look.needsUpdate = true;
    },
  };
}
