import * as THREE from 'three';
import { linearAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import { lyretail, LYRE_COLOUR, LYRE_ROUGHNESS, LYRE_THROUGH } from './sea-lyretail.ts';
import { underWater, type Sea } from './sea-water.ts';

const SARDINE: Keys = [[0, 0.02], [0.08, 0.07], [0.22, 0.105], [0.42, 0.12], [0.64, 0.09], [0.82, 0.04], [0.9, 0.028]];
const SALEMA: Keys = [[0, 0.03], [0.08, 0.115], [0.2, 0.175], [0.4, 0.21], [0.62, 0.17], [0.82, 0.065], [0.9, 0.045]];

export const FISH = {
  sunrise: { seed: 6079, count: 240, light: 158, v: 108, across: -1.5, high: 1.6, reach: [17, 4.2], hollow: 0, size: [0.45, 0.76], turns: 0, wave: 2.25, opens: 4.8, shown: [12, 166], thins: [[24, 1], [70, 0.54], [96, 0]] as Keys, swims: [0.91, 0.09, 0.23], pace: 0.24 },
  stripes: { seed: 6029, count: 270, light: 160, v: 202, across: 2, high: 1.8, reach: [17, 4.2], hollow: 0, size: [0.48, 0.83], turns: 0, wave: 1.9, opens: 5.1, shown: [86, 268], sides: 8, rows: [0, 0.07, 0.2, 0.42, 0.66, 0.84, 0.9], thins: [[35, 1], [85, 0.6], [116, 0]] as Keys, swims: [-0.52, 0.02, 0.24], pace: 0.3 },
  ball: { seed: 6011, count: 1710, light: 1190, v: 304, across: 0.4, high: 2, reach: [14.5, 8.2], hollow: 0.11, size: [0.37, 0.6], turns: 0.46, wave: 2.1, opens: 5.6, shown: [170, 372], sides: 6, rows: [0, 0.16, 0.5, 0.89], thins: [[20, 1], [84, 0.38], [134, 0]] as Keys },
  sunset: { seed: 6103, count: 204, light: 148, v: 424, across: 1.5, high: 0.7, reach: [16, 3.3], hollow: 0, size: [0.5, 0.78], turns: 0, wave: 1.5, opens: 4.8, shown: [329, 486], thins: [[21, 1], [36, 0.76], [54, 0.62], [95, 0]] as Keys, swims: [-0.85, 0.24, -0.23], pace: 0.23 },
  swim: { beat: 13, bend: 0.115, waves: 5.8 },
  flees: { ahead: [38, 8], behind: [-55, -25], turn: 0.92 },
  lyretail: 'voyage/sea/lyretail.jpg',
  pod: { margin: 0.85, girth: 0.16, wake: 3.4, tail: -0.49, head: 0.4, bow: [2.5, 5.2] },
  taper: 0.17,
  thin: 0.46,
  tail: { long: 0.17, high: 0.15 },
  silver: { back: [0.045, 0.075, 0.085], flank: [0.74, 0.78, 0.8], belly: [0.82, 0.83, 0.8] },
  gold: { back: [0.085, 0.105, 0.075], flank: [0.56, 0.58, 0.5], belly: [0.3, 0.33, 0.31], stripe: [0.84, 0.49, 0.04], lines: 9, lane: [0.5, 0.72], share: 0.42 },
} as const;

export function fishShape(outline: Keys, sides: number, steps: readonly number[]): THREE.BufferGeometry {
  const places: number[] = [], notes: number[] = [], index: number[] = [], { thin, tail } = FISH;
  const nose = steps[0] ?? 0, stem = steps.at(-1) ?? 0.9, rings = steps.slice(1, -1), last = 1 + rings.length * sides;
  places.push(0, 0, 0.5 - nose);
  notes.push(nose, 0);
  rings.forEach((s, row) => {
    const high = linearAt(outline, s);
    for (let i = 0; i < sides; i++) {
      const turn = i / sides * Math.PI * 2;
      places.push(Math.sin(turn) * high * thin, Math.cos(turn) * high, 0.5 - s);
      notes.push(s, Math.cos(turn));
      const a = 1 + row * sides + i, b = 1 + row * sides + (i + 1) % sides;
      if (row === 0) index.push(0, b, a);
      if (row === rings.length - 1) index.push(a, b, last);
      else index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  places.push(0, 0, 0.5 - stem);
  notes.push(stem, 0);
  const fin = (points: readonly (readonly [number, number])[]): void => {
    const first = places.length / 3;
    for (const [y, z] of points) { places.push(0, y, z); notes.push(0.5 - z, 2); }
    for (let i = 1; i < points.length - 1; i++) index.push(first, first + i, first + i + 1);
  };
  const end = 0.5 - stem + 0.035, high = linearAt(outline, 0.42);
  fin([[0.012, end], [tail.high, end - tail.long], [0, end - tail.long * 0.55], [-tail.high, end - tail.long], [-0.012, end]]);
  fin([[high * 0.92, 0.16], [high * 1.42, 0.05], [high * 1.1, -0.14], [high * 0.7, -0.17]]);
  fin([[-high * 0.8, -0.06], [-high * 1.34, -0.13], [-high * 0.62, -0.22]]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('aFish', new THREE.BufferAttribute(new Float32Array(notes), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

const { swim, flees, silver, gold, pod } = FISH;

const PARS = `attribute vec2 aFish; attribute vec4 aHome; attribute vec4 aOwn;
uniform vec3 uCraft, uCraftSide, uCraftAhead, uSchool, uCurrent;
uniform float uTurns, uOpens, uWave, uVisible, uTaper;
varying vec2 vFish; varying vec3 vOwn;
#ifdef REEF_POD
uniform mat4 uWhale, uCalf;
uniform float uPodLive;
float podPressure(vec3 at, mat4 animal) {
  vec3 line = animal[2].xyz, from = at - animal[3].xyz;
  float station = clamp(dot(from, line) / max(0.01, dot(line, line)), ${number(pod.tail)}, ${number(pod.head)});
  vec3 off = from - line * station;
  float radius = length(line) * ${number(pod.girth)} + ${number(pod.margin)};
  float wash = 1.0 - smoothstep(radius, radius + ${number(pod.wake)}, length(off));
  return max(0.0, off.y + radius) * wash;
}
#endif`;

const VERTEX = `
  float spin = aHome.w + uVoyageTime * uTurns * aOwn.w, wander = uVoyageTime * (0.7 * aOwn.w) + aOwn.z * 6.2831853;
  vec3 acrossSchool = vec3(uCurrent.z, 0.0, -uCurrent.x);
  float wave = uTurns > 0.0 ? spin * 2.0 + aHome.y * 0.16 : aHome.x * 0.24 + aHome.z * 0.06 - uVoyageTime * 1.1;
  wave += 0.38 * sin(wander + 0.27 * aHome.z) + 0.16 * sin(2.3 * wander);
  vec3 home = uTurns > 0.0 ? uSchool + vec3(cos(spin) * aHome.x, aHome.y, sin(spin) * aHome.x) : uSchool + uCurrent * (aHome.x + 1.2 * sin(wander)) + acrossSchool * (aHome.z * 0.64 + 1.9 * sin(wave * 0.83));
  home.y += (uTurns > 0.0 ? 0.0 : aHome.y) + uWave * sin(wave) + sin(wander) * aOwn.y;
  vec3 going = uTurns > 0.0 ? vec3(-sin(spin), 0.34 * cos(wave), cos(spin)) : uCurrent + acrossSchool * (0.35 * cos(wave * 0.83) + 0.15 * sin(wander)) + vec3(0.0, 0.32 * cos(wave), 0.0);
  vec3 off = home - uCraft;
  float ahead = dot(off, uCraftAhead);
  vec3 aside = off - uCraftAhead * ahead;
  float away = length(aside), signal = ahead + (aOwn.z - 0.5) * 8.0 + 2.0 * sin(wander);
  float opened = uOpens * smoothstep(${number(-flees.ahead[0])}, ${number(-flees.ahead[1])}, -signal) * smoothstep(${flees.behind.map(number).join(', ')}, ahead) * (0.88 + 0.38 * aOwn.z);
  float pushed = pow(max(away * away * away + opened * opened * opened, 0.0), 0.33333);
  vec3 out_ = away < 0.001 ? uCraftSide : aside / max(away, 0.001);
  float alarm = smoothstep(0.0, uOpens * 0.68, pushed - away);
  vec3 wake = cross(uCraftAhead, out_);
  vec3 spot = home + out_ * (pushed - away) + wake * alarm * (aOwn.y - 0.4) * 3.2;
  #ifdef REEF_POD
    float dip = smoothstep(${pod.bow.map(number).join(', ')}, ahead) * max(podPressure(spot, uWhale), podPressure(spot, uCalf)) * uPodLive;
    spot.y -= dip * (1.0 + aOwn.y * 0.52);
    going.y -= dip * 0.21;
  #endif
  going = normalize(mix(going, out_ * 0.88 + uCraftAhead * 0.46 + wake * (aOwn.y - 0.4), alarm * ${number(flees.turn)}) + vec3(0.0001, 0.0, 0.0));
  vec3 flank = normalize(cross(vec3(0.0, 1.0, 0.0), going) + vec3(0.00001, 0.0, 0.0)), top = cross(going, flank);
  float roll = (aOwn.z - 0.5) * 0.43 + 0.27 * sin(wander * 1.7) + (0.28 + alarm * 0.51) * cos(wave);
  vec3 rolled = flank * cos(roll) + top * sin(roll);
  top = top * cos(roll) - flank * sin(roll);
  float beat = uVoyageTime * ${number(swim.beat)} * (0.8 + 0.5 * aOwn.z) + alarm * 3.3 + aOwn.z * 40.0 - aFish.x * ${number(swim.waves)};
  float bend = ${number(swim.bend)} * sin(beat) * (0.12 + aFish.x * aFish.x) * (1.0 + alarm * 0.36);
  float scaleFish = aOwn.x * smoothstep(0.0, uTaper, uVisible - float(gl_InstanceID));
  transformed = spot + (rolled * (transformed.x + bend) + top * transformed.y + going * transformed.z) * scaleFish;
  vFish = aFish;
  vOwn = vec3(aOwn.z, position.y, position.z);
  float tiltTail = ${number(swim.bend)} * (${number(swim.waves)} * cos(beat) * (0.12 + aFish.x * aFish.x) - 2.0 * aFish.x * sin(beat));
  vNormal = normalize(mat3(viewMatrix) * (rolled * objectNormal.x + top * objectNormal.y + going * (objectNormal.z - tiltTail * objectNormal.x)));`;

const COMMON = `varying vec2 vFish; varying vec3 vOwn;`;

const SILVER = `
  float up = vFish.y > 1.5 ? 0.2 : vFish.y;
  vec3 scales = mix(${vector(silver.flank)}, ${vector(silver.belly)}, 1.0 - smoothstep(-0.8, -0.3, up));
  diffuseColor.rgb = mix(scales, ${vector(silver.back)}, smoothstep(0.35, 0.72, up)) * (0.75 + 0.4 * vOwn.x);
  if (vFish.y > 1.5) diffuseColor.rgb = vec3(0.13, 0.15, 0.15);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), 1.0 - smoothstep(0.012, 0.02, length(vec2(vOwn.y - 0.018, vOwn.z - 0.42))));`;

const GOLD = `
  float up = vFish.y > 1.5 ? 0.0 : vFish.y, lane = vOwn.y * ${number(gold.lines * 2.6)} + 0.25, line = abs(fract(lane) - 0.5) * 2.0;
  float gilt = mix(smoothstep(${gold.lane.map(number).join(', ')}, line), ${number(gold.share)}, clamp(fwidth(lane) * 1.4 - 0.2, 0.0, 1.0));
  vec3 speck = mottle(vOwn.yz * 2.7 + vOwn.x * 5.0);
  diffuseColor.rgb = mix(mix(${vector(gold.belly)}, ${vector(gold.flank)}, smoothstep(-0.85, -0.1, up)), ${vector(gold.back)}, smoothstep(0.3, 0.85, up + (speck.g - 0.5) * 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb, ${vector(gold.stripe)}, gilt * (vFish.y > 1.5 ? 0.3 : 0.94) * (1.0 - smoothstep(0.32, 0.4, vOwn.z)));
  diffuseColor.rgb *= mix(0.72, 1.12, speck.b) * (1.0 - 0.45 * (1.0 - smoothstep(0.0, 0.012, abs(vOwn.z - 0.3 + 1.6 * vOwn.y * vOwn.y))));
  if (vFish.y > 1.5) diffuseColor.rgb = mix(${vector(gold.stripe)}, ${vector(gold.back)}, 0.45);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02), 1.0 - smoothstep(0.02, 0.032, length(vec2(vOwn.y - 0.03, vOwn.z - 0.4))));`;

export interface School {
  readonly mesh: THREE.Mesh;
  update(v: number): void;
}

type Species = 'ball' | 'stripes' | 'sunrise' | 'sunset';
type SchoolPlan = (typeof FISH)[Species];

export function schoolHomes({ seed, count, reach, hollow, size, turns }: Pick<SchoolPlan, 'seed' | 'reach' | 'hollow' | 'size' | 'turns'> & { readonly count: number }): { readonly homes: Float32Array; readonly owns: Float32Array } {
  const random = seededRandom(seed), homes = new Float32Array(count * 4), owns = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const turn = random() * Math.PI * 2, rise = random() * 2 - 1, share = (hollow ** 3 + (1 - hollow ** 3) * random()) ** (1 / 3), ring = Math.sqrt(Math.max(0, 1 - rise * rise)) * share;
    if (turns > 0) homes.set([ring * reach[0] * (0.88 + 0.24 * Math.sin(turn * 2 + 1)), rise * share * reach[1], 0, turn], i * 4);
    else homes.set([Math.cos(turn) * ring * reach[0], rise * share * reach[1], Math.sin(turn) * ring * reach[0] * 0.6, 0], i * 4);
    owns.set([between(random, size[0], size[1]), between(random, 0.15, 0.7), random(), between(random, 0.75, 1.25)], i * 4);
  }
  return { homes, owns };
}

type Crossing = [kind: 'ball' | 'stripes'] | [kind: 'sunrise', photo: THREE.Texture] | [kind: 'sunset', photo: THREE.Texture, whales: THREE.InstancedMesh];

export function buildSchool({ path }: Pick<RealmTools, 'path'>, sea: Sea, ...[kind, photo, whales]: Crossing): School {
  const plan = FISH[kind], count = sea.light ? plan.light : plan.count, shape = 'sides' in plan ? fishShape(kind === 'ball' ? SARDINE : SALEMA, plan.sides, plan.rows) : lyretail();
  const geometry = new THREE.InstancedBufferGeometry(), basis = basisAt(path, plan.v, 'down', freshBasis()), centre = besidePath(basis, plan.across, plan.high, 0, new THREE.Vector3()), middle = centre.clone(), current = new THREE.Vector3(1, 0, 0);
  const { homes, owns } = schoolHomes({ ...plan, count });
  for (const [name, attribute] of Object.entries(shape.attributes)) geometry.setAttribute(name, attribute);
  geometry.setIndex(shape.getIndex());
  geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(homes, 4));
  geometry.setAttribute('aOwn', new THREE.InstancedBufferAttribute(owns, 4));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(middle, plan.reach[0] * 1.3 + plan.opens + 12);
  if ('swims' in plan) current.set(0, 0, 0).addScaledVector(basis.left, plan.swims[0]).addScaledVector(basis.up, plan.swims[1]).addScaledVector(basis.forward, plan.swims[2]).normalize();
  const taper = count * FISH.taper, visible = { value: count + taper }, living = { value: 1 }, mother = new THREE.Matrix4(), calf = new THREE.Matrix4();
  const material = underWater(new THREE.MeshStandardMaterial({ map: photo ?? null, roughness: kind === 'ball' ? 0.28 : 0.42, metalness: kind === 'ball' ? 0.46 : 0.06, side: THREE.DoubleSide }), sea, {
    key: `fish-${kind}`, vertexPars: whales ? `#define REEF_POD\n${PARS}` : PARS, vertex: VERTEX, fragmentPars: COMMON,
    ...(photo ? { colour: LYRE_COLOUR, rough: LYRE_ROUGHNESS, last: LYRE_THROUGH } : { colour: kind === 'ball' ? SILVER : GOLD }),
    uniforms: { uSchool: { value: middle }, uCurrent: { value: current }, uTurns: { value: plan.turns }, uOpens: { value: plan.opens }, uWave: { value: plan.wave }, uVisible: visible, uTaper: { value: taper }, ...(whales ? { uWhale: { value: mother }, uCalf: { value: calf }, uPodLive: living } : {}) },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = photo ? 'Lyretail anthias' : kind === 'ball' ? 'Silver bait ball' : 'Yellow-striped school';
  return {
    mesh,
    update(v) {
      visible.value = (count + taper) * linearAt(plan.thins, Math.abs(v - plan.v)) * THREE.MathUtils.smoothstep(plan.shown[1] - v, 0, 28);
      geometry.instanceCount = Math.min(count, Math.ceil(visible.value));
      mesh.visible = geometry.instanceCount > 0 && v > plan.shown[0] && v < plan.shown[1];
      if (whales) living.value = whales.visible ? 1 : 0;
      if (whales && mesh.visible) {
        whales.getMatrixAt(0, mother);
        whales.getMatrixAt(1, calf);
      }
      if ('pace' in plan) middle.copy(centre).addScaledVector(current, (v - plan.v) * plan.pace);
    },
  };
}
