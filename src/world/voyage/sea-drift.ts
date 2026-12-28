import * as THREE from 'three';
import { DRILL } from '../../../sim/mirage/auger.ts';
import { smoothAt, type Keys, type VoyageKit } from '../../../sim/mirage/voyage.ts';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { HOLDS_VEIL } from '../../fx/craft-light.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { FORMS } from './forms.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import type { Pacer } from './sea-grid.ts';
import { drawnInWater, WATER, type Sea } from './sea-water.ts';

export const DRIFT = {
  wash: { seed: 5197, blades: 7, count: 336, light: 196, size: [0.005, 0.021], stern: -2.92, inner: 0.24, outer: 0.416, spread: 0.65, high: 0.17, trail: 3.25, fresh: 0.065, starts: [5, 42], shown: [0.72, 0.98], fades: [390, 575], alpha: 0.38, streak: 0.0014 },
  snow: { seed: 5113, count: 3400, light: 1100, box: 38, ahead: 13, size: [0.009, 0.04], streak: 0.0085, colour: [0.86, 0.82, 0.72], lamp: 0.34, sparkle: 5, flood: 0.34, glow: 1.6, sky: [0.05, 0.115, 0.12], near: [0.9, 3.2], order: 40, least: 0.75, amount: [[46, 0], [90, 0.55], [430, 0.6], [520, 1], [655, 1]] as Keys },
  breath: { seed: 5171, count: 260, size: [0.012, 0.085], blowhole: [0, 0.062, 0.325], back: 9.5, up: 3.6, spread: 0.75, life: 3.4 },
  bubbles: { seed: 5147, count: 3900, light: 1100, from: 28, to: 128, fades: 2.1, out: [2.4, 15], size: [0.014, 0.11], big: 0.022, bigger: [0.13, 0.27], rise: 1.1, climb: 5, fresh: 0.7, surface: [-8.4, -7.5], wobble: 0.16, streak: 0.0075, order: 41, near: [0.7, 2.4], least: 0.8 },
} as const;

const { snow, bubbles } = DRIFT;

const STRETCH = `
vec4 streaked(vec3 place, float size, vec2 corner, float reach, float least, out vec2 at){
  vec4 seen = viewMatrix * vec4(place, 1.0), later = viewMatrix * vec4(place + uCraftAhead * reach, 1.0);
  vec2 run = later.xy / min(later.z, -0.2) - seen.xy / min(seen.z, -0.2);
  run *= -seen.z;
  float trail = length(run), wide = max(size, -seen.z * ${number(0.0011)} * least);
  vec2 way = trail > 0.0001 ? run / trail : vec2(1.0, 0.0);
  seen.xy += way * corner.x * (wide + trail * 0.5) + vec2(-way.y, way.x) * corner.y * wide;
  at = vec2(corner.x * (wide + trail * 0.5) / wide, corner.y);
  return seen;
}`;

const quads = (count: number, notes: Readonly<Record<string, Float32Array>>): THREE.InstancedBufferGeometry => {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [name, values] of Object.entries(notes)) geometry.setAttribute(name, new THREE.InstancedBufferAttribute(values, 4));
  geometry.instanceCount = count;
  return geometry;
};

export interface Drifting {
  readonly mesh: THREE.Mesh;
  update(v: number, speed: number): void;
}

export function buildSnow(sea: Sea): Drifting {
  const count = sea.light ? snow.light : snow.count, random = seededRandom(snow.seed), flakes = new Float32Array(count * 4), amount = { value: 0 }, reach = { value: 0 };
  for (let i = 0; i < count; i++) flakes.set([random() * snow.box, random() * snow.box, random() * snow.box, random()], i * 4);
  const mesh = new THREE.Mesh(quads(count, { aFlake: flakes }), drawnInWater(sea, {
    uniforms: { uAmount: amount, uReach: reach },
    vertex: `attribute vec4 aFlake; uniform float uAmount, uReach; varying vec2 vAt; varying vec4 vSnow;
${STRETCH}
void main(){
  vec3 middle = cameraPosition + uCraftAhead * ${number(snow.ahead)}, drifts = vec3(sin(uVoyageTime * 0.31 + aFlake.w * 40.0), -uVoyageTime * 0.16, cos(uVoyageTime * 0.27 + aFlake.w * 50.0)) * 0.5;
  vec3 off = mod(aFlake.xyz + drifts - middle, vec3(${number(snow.box)})) - ${number(snow.box / 2)};
  vVoyage = middle + off;
  vec3 edge = abs(off) / ${number(snow.box / 2)};
  float metres = distance(vVoyage, cameraPosition), size = mix(${snow.size.map(number).join(', ')}, aFlake.w * aFlake.w * aFlake.w), whole = max(size, metres * ${number(0.0011 * snow.least)});
  vSnow = vec4(aFlake.w, uAmount * (1.0 - smoothstep(0.7, 1.0, max(max(edge.x, edge.y), edge.z))) * smoothstep(${snow.near.map(number).join(', ')}, metres) * min(size * size / (whole * whole) * 2.2, 1.0) * step(vVoyage.y, -7.6), aFlake.xy / ${number(snow.box)});
  gl_Position = projectionMatrix * streaked(vVoyage, size, position.xy, uReach, ${number(snow.least)}, vAt);
}`,
    fragment: `uniform float uReach; varying vec2 vAt; varying vec4 vSnow;
void main(){
  vec2 at = vec2(sign(vAt.x) * max(abs(vAt.x) - max(abs(vAt.x) - 1.0, 0.0) * 0.85, 0.0), vAt.y);
  float flake = 1.0 - smoothstep(0.15, 1.0, length(vec2(min(abs(vAt.x), 1.0), vAt.y)) + (mottle(at * 0.09 + vSnow.zw * 7.0).g - 0.5) * 1.3), alpha = flake * vSnow.y;
  if (alpha < 0.004) discard;
  vec3 way, to = uCraft + uCraftAhead * ${number(WATER.flood.ahead)} - vVoyage;
  float metres = max(length(to), 0.1);
  vec3 lit = (craftLamp(vVoyage, -1.0, way) + craftLamp(vVoyage, 1.0, way)) * ${number(snow.lamp)} + ${vector(WATER.flood.colour)} * (uLamps * ${number(WATER.flood.power * snow.flood)} * smoothstep(-0.2, 0.9, -dot(to, uCraftAhead) / metres) / (metres * metres + 8.0));
  for (int i = 0; i < 6; i++) lit += glowLight(i, vVoyage, way) * ${number(snow.glow)};
  lit *= 1.0 + ${number(snow.sparkle)} * step(0.8, vSnow.x) * pow(max(sin(uVoyageTime * 5.0 + vSnow.z * 90.0), 0.0), 6.0);
  lit += uWaterUp * 1.5 + ${vector(snow.sky)} * uCaustic;
  gl_FragColor = vec4(throughWater(${vector(snow.colour)} * lit * (0.6 + 0.8 * vSnow.x), vVoyage) * alpha, alpha);
}`,
  }, { ...HOLDS_VEIL, depthWrite: false }));
  mesh.name = 'Marine snow';
  mesh.frustumCulled = false;
  mesh.renderOrder = snow.order;
  return {
    mesh,
    update(v, speed) {
      amount.value = smoothAt(snow.amount, v);
      reach.value = speed * snow.streak;
      mesh.visible = amount.value > 0.01;
    },
  };
}

const BUBBLE = `varying vec2 vAt; varying vec2 vShow;
void main(){
  vec2 at = vec2(clamp(vAt.x, -1.0, 1.0), vAt.y);
  float out_ = min(dot(at, at), 1.0), round_ = sqrt(1.0 - out_), rim = pow(max(1.0 - round_, 0.0), 1.6);
  if (out_ >= 1.0) discard;
  vec3 facing = normalize((vec4(at, round_, 0.0) * viewMatrix).xyz), way = normalize(vVoyage - cameraPosition), back = reflect(way, facing);
  vec3 silver = waterColour(back) * 1.5 + vec3(0.5, 0.62, 0.62) * smoothstep(0.1, 0.9, back.y) + vec3(2.6, 2.5, 2.1) * pow(max(dot(back, SEA_SUN), 0.0), 36.0);
  float alpha = min((0.16 + 0.84 * rim + 0.3 * smoothstep(0.2, 0.9, back.y)) * vShow.x * (1.0 - smoothstep(0.86, 1.0, out_)), 1.0);
  gl_FragColor = vec4(throughWater(silver, vVoyage) * alpha, alpha);
}`;

export function buildBreath(sea: Sea, whale: THREE.Matrix4): THREE.Mesh {
  const { count, seed, size, blowhole, back, up, spread, life } = DRIFT.breath, random = seededRandom(seed), looks = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) looks.set([random(), random() * Math.PI * 2, random(), size[0] + (size[1] - size[0]) * random() ** 3], i * 4);
  const mesh = new THREE.Mesh(quads(count, { aLook: looks }), drawnInWater(sea, {
    uniforms: { uWhale: { value: whale } },
    vertex: `attribute vec4 aLook; uniform mat4 uWhale; varying vec2 vAt; varying vec2 vShow;
${STRETCH}
void main(){
  float age = fract(uVoyageTime / ${number(life)} + aLook.x), out_ = ${number(spread)} * sqrt(age) * aLook.z;
  vec3 from = (uWhale * vec4(${vector(blowhole)}, 1.0)).xyz, back = -normalize(uWhale[2].xyz);
  vVoyage = from + back * ${number(back)} * age + vec3(cos(aLook.y), 0.0, sin(aLook.y)) * out_ + vec3(0.0, ${number(up)} * age * age + 0.12 * sin(age * 30.0 + aLook.y), 0.0);
  vShow = vec2(smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(0.55, 1.0, age)), aLook.x);
  gl_Position = projectionMatrix * streaked(vVoyage, aLook.w * (0.6 + 0.6 * age), position.xy, 0.0, 0.8, vAt);
}`,
    fragment: BUBBLE,
  }, { ...HOLDS_VEIL, depthWrite: false }));
  mesh.name = 'Breath of the whale';
  mesh.frustumCulled = false;
  mesh.renderOrder = bubbles.order;
  return mesh;
}

export function* buildBubbles({ path }: Pick<RealmTools, 'path'>, sea: Sea, pacer: Pacer): Generator<void, Drifting> {
  const count = sea.light ? bubbles.light : bubbles.count, random = seededRandom(bubbles.seed), places = new Float32Array(count * 4), looks = new Float32Array(count * 4), basis = freshBasis(), spot = new THREE.Vector3(), reach = { value: 0 }, bounds = new THREE.Box3();
  for (let i = 0; i < count; i++) {
    const share = random() ** bubbles.fades, v = bubbles.from + share * (bubbles.to - bubbles.from), turn = random() * Math.PI * 2, out = between(random, bubbles.out[0], bubbles.out[1]) * (0.55 + 0.45 * random()), large = random() < bubbles.big, size = large ? between(random, bubbles.bigger[0], bubbles.bigger[1]) : between(random, bubbles.size[0], bubbles.size[1]) * (0.4 + 0.6 * random());
    besidePath(basisAt(path, v, 'down', basis), Math.cos(turn) * out, Math.sin(turn) * out, 0, spot);
    if (spot.y > -8) spot.y = -8 - random() * 3;
    places.set([spot.x, spot.y, spot.z, size], i * 4);
    looks.set([random(), 1 - share * 0.65, random(), random()], i * 4);
    bounds.expandByPoint(spot);
    if (i % 64 !== 0 || !pacer.due()) continue;
    yield;
    pacer.rest();
  }
  const geometry = quads(count, { aBubble: places, aLook: looks });
  geometry.boundingSphere = bounds.expandByScalar(6).getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(geometry, drawnInWater(sea, {
    uniforms: { uReach: reach },
    vertex: `attribute vec4 aBubble, aLook; uniform float uReach; varying vec2 vAt; varying vec2 vShow;
${STRETCH}
void main(){
  float ride = uVoyageTime * (1.6 + aLook.x) + aLook.z * 6.2831853;
  float climbed = mod(uVoyageTime * ${number(bubbles.rise)} * (0.6 + aLook.x) + aLook.w * ${number(bubbles.climb)}, ${number(bubbles.climb)});
  vVoyage = aBubble.xyz + vec3(sin(ride) * ${number(bubbles.wobble)}, climbed - ${number(bubbles.climb / 2)}, cos(ride * 0.8) * ${number(bubbles.wobble)});
  float alive = smoothstep(0.0, ${number(bubbles.fresh)}, climbed) * (1.0 - smoothstep(${number(bubbles.climb - bubbles.fresh)}, ${number(bubbles.climb)}, climbed)) * (1.0 - smoothstep(${bubbles.surface.map(number).join(', ')}, vVoyage.y));
  float metres = distance(vVoyage, cameraPosition), whole = max(aBubble.w, metres * ${number(0.0011 * bubbles.least)});
  vShow = vec2(aLook.y * alive * smoothstep(${bubbles.near.map(number).join(', ')}, metres) * min(aBubble.w * aBubble.w / (whole * whole) * 1.6, 1.0), aLook.x);
  gl_Position = projectionMatrix * streaked(vVoyage, aBubble.w, position.xy, uReach, ${number(bubbles.least)}, vAt);
}`,
    fragment: BUBBLE,
  }, { ...HOLDS_VEIL, depthWrite: false }));
  mesh.name = 'Falling bubbles';
  mesh.renderOrder = bubbles.order;
  return {
    mesh,
    update(v, speed) {
      reach.value = speed * bubbles.streak;
      mesh.visible = v < bubbles.to + 12;
    },
  };
}

export function buildWash(sea: Sea): { readonly mesh: THREE.Mesh; update(v: number, speed: number, dt: number, kit: VoyageKit): void } {
  const { wash } = DRIFT, { sub } = FORMS, count = sea.light ? wash.light : wash.count;
  const random = seededRandom(wash.seed), looks = new Float32Array(count * 4), flow = new THREE.Vector4();
  for (let i = 0; i < count; i++) {
    const turn = Math.PI * 2 * (i % wash.blades) / wash.blades + between(random, -0.18, 0.18);
    looks.set([random(), turn, random(), lerp(...wash.size, random() ** 2)], i * 4);
  }
  const mesh = new THREE.Mesh(quads(count, { aLook: looks }), drawnInWater(sea, {
    uniforms: { uFlow: { value: flow } },
    vertex: `attribute vec4 aLook; uniform vec4 uFlow; varying vec2 vAt; varying vec2 vShow;
${STRETCH}
void main(){
  float age = fract(aLook.x + uFlow.x), swirl = aLook.y + uFlow.y - age * (1.25 + aLook.z);
  float radius = mix(${number(wash.inner)}, ${number(wash.outer)}, aLook.z) + ${number(wash.spread)} * age * (aLook.z - 0.24);
  vec3 up = cross(uCraftAhead, uCraftSide);
  vec3 stream = uCraftSide * cos(swirl) + up * sin(swirl);
  vVoyage = uCraft + uCraftAhead * (${number(wash.stern)} - age * ${number(wash.trail)}) + up * (${number(DRILL.axis)} + age * age * ${number(wash.high)}) + stream * radius;
  float alive = smoothstep(0.0, ${number(wash.fresh)}, age) * (1.0 - smoothstep(0.23, 1.0, age));
  vShow = vec2(uFlow.z * alive * smoothstep(1.1, 2.7, distance(cameraPosition, vVoyage)), aLook.x);
  gl_Position = projectionMatrix * streaked(vVoyage, aLook.w * (0.84 + 0.52 * age), position.xy, uFlow.w, 0.62, vAt);
}`,
    fragment: BUBBLE,
  }, { ...HOLDS_VEIL, depthWrite: false }));
  mesh.name = 'Impeller bubbles';
  mesh.frustumCulled = false;
  mesh.renderOrder = bubbles.order;
  return {
    mesh,
    update(v, speed, dt, kit) {
      const turning = smoothstep(...FORMS.plunge, kit.screws) * (1 - smoothstep(...FORMS.bore, kit.head));
      const pace = clamp(speed / sub.run, 0, 1), pressure = smoothstep(...wash.starts, speed) * (1 - smoothstep(...wash.fades, v));
      flow.x = (flow.x + dt * Math.max(speed, 0) / wash.trail) % 1;
      flow.y = (flow.y + dt * turning * lerp(...sub.spin, pace)) % (Math.PI * 2);
      flow.z = pressure * smoothstep(...wash.shown, turning) * wash.alpha;
      flow.w = speed * wash.streak;
      mesh.visible = flow.z > 0.001;
    },
  };
}
