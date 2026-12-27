import * as THREE from 'three';
import { linearAt, type Keys } from '../../../sim/mirage/voyage.ts';
import { glslNumber as number, glslVector as vector } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import { underWater, type Sea } from './sea-water.ts';

const SARDINE: Keys = [[0, 0.02], [0.08, 0.07], [0.22, 0.105], [0.42, 0.12], [0.64, 0.09], [0.82, 0.04], [0.9, 0.028]];
const SALEMA: Keys = [[0, 0.03], [0.08, 0.115], [0.2, 0.175], [0.4, 0.21], [0.62, 0.17], [0.82, 0.065], [0.9, 0.045]];

export const FISH = {
  ball: { seed: 6011, count: 2500, light: 900, v: 304, across: 1.5, high: 2.2, reach: [13.5, 9.6], hollow: 0.34, size: [0.34, 0.5], turns: 0.34, wave: 0.9, opens: 6.4, shown: [170, 372], sides: 4, rows: [0, 0.14, 0.45, 0.9], thins: [[20, 1], [84, 0.4]] as Keys },
  stripes: { seed: 6029, count: 240, light: 110, v: 176, across: 4, high: 1.8, reach: [15, 4.2], hollow: 0, size: [0.42, 0.66], turns: 0, wave: 1.1, opens: 5.6, shown: [60, 262], sides: 6, rows: [0, 0.07, 0.2, 0.42, 0.66, 0.84, 0.9], thins: [[40, 1], [120, 0.7]] as Keys, swims: [-0.52, 0.02, 0.24], pace: 0.3 },
  swim: { beat: 11, bend: 0.085, waves: 5.2 },
  flees: { ahead: [30, 6], behind: [-60, -34], turn: 0.85 },
  thin: 0.46,
  tail: { long: 0.17, high: 0.15 },
  silver: { back: [0.045, 0.075, 0.085], flank: [0.74, 0.78, 0.8], belly: [0.82, 0.83, 0.8] },
  gold: { back: [0.085, 0.105, 0.075], flank: [0.56, 0.58, 0.5], belly: [0.3, 0.33, 0.31], stripe: [0.84, 0.49, 0.04], lines: 9, lane: [0.5, 0.72], share: 0.42 },
} as const;

export function fishShape(outline: Keys, sides: number, steps: readonly number[]): THREE.BufferGeometry {
  const places: number[] = [], notes: number[] = [], index: number[] = [], { thin, tail } = FISH;
  steps.forEach((s, row) => {
    const high = linearAt(outline, s);
    for (let i = 0; i < sides; i++) {
      const turn = i / sides * Math.PI * 2;
      places.push(Math.sin(turn) * high * thin, Math.cos(turn) * high, 0.5 - s);
      notes.push(s, Math.cos(turn));
      if (row === steps.length - 1) continue;
      const a = row * sides + i, b = row * sides + (i + 1) % sides;
      index.push(a, b, a + sides, b, b + sides, a + sides);
    }
  });
  const fin = (points: readonly (readonly [number, number])[]): void => {
    const first = places.length / 3;
    for (const [y, z] of points) { places.push(0, y, z); notes.push(0.5 - z, 2); }
    for (let i = 1; i < points.length - 1; i++) index.push(first, first + i, first + i + 1);
  };
  const end = 0.5 - 0.88, high = linearAt(outline, 0.42);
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

const { swim, flees, silver, gold } = FISH;

const PARS = `attribute vec2 aFish; attribute vec4 aHome; attribute vec4 aOwn;
uniform vec3 uCraft, uCraftAhead, uSchool, uCurrent; uniform float uTurns, uOpens;
varying vec2 vFish; varying vec3 vOwn;`;

const VERTEX = `
  float spin = aHome.w + uVoyageTime * uTurns * aOwn.w, wander = uVoyageTime * 0.7 + aOwn.z * 6.2831853;
  vec3 home = uTurns > 0.0 ? uSchool + vec3(cos(spin) * aHome.x, aHome.y + sin(wander + spin * 2.0) * aOwn.y, sin(spin) * aHome.x) : uSchool + vec3(aHome.x, aHome.y + sin(wander) * 0.25, aHome.z);
  vec3 going = uTurns > 0.0 ? vec3(-sin(spin), 0.22 * cos(wander + spin * 2.0), cos(spin)) : normalize(uCurrent + vec3(0.12 * sin(wander), 0.08 * cos(wander * 1.3), 0.0));
  vec3 off = home - uCraft;
  float ahead = dot(off, uCraftAhead);
  vec3 aside = off - uCraftAhead * ahead;
  float away = max(length(aside), 0.05), opened = uOpens * smoothstep(${number(-flees.ahead[0])}, ${number(-flees.ahead[1])}, -ahead) * smoothstep(${flees.behind.map(number).join(', ')}, ahead) * (0.86 + 0.3 * aOwn.z), pushed = pow(max(away * away * away + opened * opened * opened, 0.0), 0.33333);
  vec3 out_ = aside / away, spot = home + out_ * (pushed - away);
  float alarm = clamp((pushed - away) / max(uOpens, 0.01), 0.0, 1.0);
  going = normalize(mix(going, out_ * 0.8 + uCraftAhead * 0.6, alarm * ${number(flees.turn)}));
  vec3 flank = normalize(cross(vec3(0.0, 1.0, 0.0), going) + vec3(0.00001, 0.0, 0.0)), top = cross(going, flank);
  float roll = (aOwn.z - 0.5) * 0.7 + 0.3 * sin(wander * 1.7);
  vec3 rolled = flank * cos(roll) + top * sin(roll);
  top = top * cos(roll) - flank * sin(roll);
  float bend = ${number(swim.bend)} * sin(uVoyageTime * ${number(swim.beat)} * (0.8 + 0.5 * aOwn.z) * (1.0 + alarm) + aOwn.z * 40.0 - transformed.z * ${number(swim.waves)}) * (0.35 + aFish.x);
  transformed = spot + (rolled * (transformed.x + bend) + top * transformed.y + going * transformed.z) * aOwn.x;
  vFish = aFish;
  vOwn = vec3(aOwn.z, position.y, position.z);
  vNormal = normalize(mat3(viewMatrix) * (rolled * objectNormal.x + top * objectNormal.y + going * objectNormal.z));`;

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

type SchoolPlan = (typeof FISH)['ball'] | (typeof FISH)['stripes'];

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

export function buildSchool({ path }: Pick<RealmTools, 'path'>, sea: Sea, kind: 'ball' | 'stripes'): School {
  const plan = FISH[kind], count = sea.light ? plan.light : plan.count, shape = fishShape(kind === 'ball' ? SARDINE : SALEMA, plan.sides, plan.rows), geometry = new THREE.InstancedBufferGeometry(), basis = basisAt(path, plan.v, 'down', freshBasis()), centre = besidePath(basis, plan.across, plan.high, 0, new THREE.Vector3()), middle = centre.clone(), current = new THREE.Vector3(1, 0, 0);
  const { homes, owns } = schoolHomes({ ...plan, count });
  for (const name of ['position', 'normal', 'aFish']) geometry.setAttribute(name, shape.getAttribute(name));
  geometry.setIndex(shape.getIndex());
  geometry.setAttribute('aHome', new THREE.InstancedBufferAttribute(homes, 4));
  geometry.setAttribute('aOwn', new THREE.InstancedBufferAttribute(owns, 4));
  geometry.instanceCount = count;
  geometry.boundingSphere = new THREE.Sphere(middle, plan.reach[0] * 1.3 + plan.opens + 12);
  if ('swims' in plan) current.set(0, 0, 0).addScaledVector(basis.left, plan.swims[0]).addScaledVector(basis.up, plan.swims[1]).addScaledVector(basis.forward, plan.swims[2]).normalize();
  const material = underWater(new THREE.MeshStandardMaterial({ roughness: kind === 'ball' ? 0.3 : 0.42, metalness: kind === 'ball' ? 0.72 : 0.12, side: THREE.DoubleSide }), sea, {
    key: `fish-${kind}`, vertexPars: PARS, vertex: VERTEX, fragmentPars: COMMON, colour: kind === 'ball' ? SILVER : GOLD, uniforms: { uSchool: { value: middle }, uCurrent: { value: current }, uTurns: { value: plan.turns }, uOpens: { value: plan.opens } },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = kind === 'ball' ? 'Silver bait ball' : 'Yellow-striped school';
  return {
    mesh,
    update(v) {
      mesh.visible = v > plan.shown[0] && v < plan.shown[1];
      geometry.instanceCount = Math.round(count * linearAt(plan.thins, Math.abs(v - plan.v)));
      if ('pace' in plan) middle.copy(centre).addScaledVector(current, (v - plan.v) * plan.pace);
    },
  };
}
