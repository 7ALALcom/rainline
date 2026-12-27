import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../sim/math.ts';
import { glslNumber as n, glslVector as v } from '../mirage/glsl.ts';
import { COMMON_GLSL, THROUGH_AIR, type EarthUniforms } from './earth-glsl.ts';
import { LAKE, lumps, ROOMS, sowing } from './earth-plan.ts';
import { ROCK_GLSL, type RockPictures } from './earth-strata.ts';
import { basisAt, besidePath, freshBasis, type RealmTools } from './realm.ts';
import { litByVoyage } from './voyage-light.ts';

export const PILLARS = {
  seed: 2207,
  pitch: 3.9,
  from: 42,
  to: 91,
  size: [0.5, 0.56],
  terrace: { foot: [44, 66], tall: 262, curve: 0.62, step: 15, wobble: 0.055 },
  hung: { from: 13.5, share: 0.62, long: [5, 46], sunk: 6 },
  bevel: 0.13,
  crown: 0.16,
  spans: 6,
} as const;

export interface Pillar {
  readonly x: number;
  readonly y: number;
  readonly from: number;
  readonly to: number;
  readonly size: number;
  readonly turn: number;
  readonly tone: number;
  readonly hung: boolean;
}

const roofAt = (radius: number): number => {
  const { from, wide, roof } = ROOMS.magma, share = clamp(radius / wide, 0, 1);
  return from + roof * (1 - Math.sqrt(Math.max(0, 1 - share * share)));
};

export function plantPillars(share: number): Pillar[] {
  const { seed, pitch, from, to, size, terrace, hung } = PILLARS, roll = sowing(seed), made: Pillar[] = [], wide = pitch / Math.sqrt(share), rows = Math.ceil(to / (wide * 0.866));
  for (let row = -rows; row <= rows; row++) {
    for (let column = -rows; column <= rows; column++) {
      const x = (column + (row & 1) * 0.5) * wide + (roll() - 0.5) * 0.24 * wide, y = row * wide * 0.866 + (roll() - 0.5) * 0.24 * wide, radius = Math.hypot(x, y), angle = Math.atan2(y, x), tone = roll(), fat = lerp(size[0], size[1], roll()) * wide * 1.12, turn = Math.PI / 6 + (roll() - 0.5) * 0.16;
      if (radius > to) continue;
      const foot = lerp(terrace.foot[0], terrace.foot[1], lumps(Math.cos(angle) * 1.7 + 5, Math.sin(angle) * 1.7 + 5, 2)), uneven = (lumps(x * terrace.wobble + 40, y * terrace.wobble + 40, 7) - 0.5) * 90 + (roll() - 0.5) * terrace.step;
      if (radius > from && radius > foot) {
        const rise = clamp((radius - foot) / (to - foot), 0, 1) ** terrace.curve * terrace.tall + uneven * smoothstep(foot, foot + 10, radius) + 6, top = Math.max(roofAt(radius) + 2, LAKE - Math.max(4, rise));
        made.push({ x, y, from: top, to: LAKE + 3, size: fat, turn, tone, hung: false });
      }
      if (radius > hung.from && radius < ROOMS.magma.wide - 6 && roll() < hung.share) {
        const roof = roofAt(radius), long = lerp(hung.long[0], hung.long[1], lumps(x * 0.07 + 70, y * 0.07 + 70, 4) ** 1.7) * lerp(0.7, 1.25, roll());
        made.push({ x, y, from: roof - hung.sunk - 8, to: roof + long, size: fat, turn, tone, hung: true });
      }
    }
  }
  return made;
}

export function pillarGeometry(): THREE.BufferGeometry {
  const { bevel, crown } = PILLARS, corners: [number, number][] = [], places: number[] = [], normals: number[] = [], index: number[] = [];
  for (let i = 0; i < 6; i++) for (const side of [-1, 1]) corners.push([Math.cos((i + 0.5 * side * (1 - bevel)) / 6 * Math.PI * 2 + Math.PI / 6), Math.sin((i + 0.5 * side * (1 - bevel)) / 6 * Math.PI * 2 + Math.PI / 6)]);
  const add = (x: number, y: number, z: number, nx: number, ny: number, nz: number): number => {
    places.push(x, y, z);
    normals.push(nx, ny, nz);
    return places.length / 3 - 1;
  };
  corners.forEach(([x, y], i) => {
    const [px, py] = corners[(i + 1) % corners.length] ?? [x, y], size = Math.hypot(py - y, x - px) || 1, nx = (py - y) / size, ny = (x - px) / size;
    const a = add(x, y, 0, nx, ny, 0), b = add(px, py, 0, nx, ny, 0), c = add(x, y, 1, nx, ny, 0), d = add(px, py, 1, nx, ny, 0);
    index.push(a, b, c, b, d, c);
  });
  for (const end of [0, 1]) {
    const face = end === 0 ? -1 : 1, middle = add(0, 0, end, 0, 0, face), ring = corners.map(([x, y]) => add(x, y, end, x * crown, y * crown, face));
    ring.forEach((a, i) => {
      const b = ring[(i + 1) % ring.length] ?? a;
      index.push(...(end === 0 ? [middle, b, a] : [middle, a, b]));
    });
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

export const PILLAR_LOOK = {
  tile: [9.5, 9.5],
  dark: [0.007, 0.0074, 0.0084],
  light: [0.052, 0.05, 0.052],
  relief: 0.9,
  joint: { every: [2.6, 5.4], thin: 0.035, dark: 0.35 },
  rough: [0.34, 0.62],
  shade: { gap: 0.55 },
  hot: { reach: 30, heat: 0.56, low: 8, lowHeat: 0.8 },
} as const;

const { tile, dark, light, relief, joint, rough, shade, hot } = PILLAR_LOOK;

const VERTEX_PARS = 'attribute vec3 aPillar;\nvarying vec3 vPillar, vPillarKind;';
const VERTEX = `vec3 pillarWay = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
vPillar = position * pillarWay + vec3(0.0, 0.0, aPillar.y);
vPillarKind = vec3(aPillar.x, length(position.xy), abs(normal.z));`;

const COLOUR = `vec2 pillarAt = vPillarKind.z > 0.6 ? vPillar.xy : vec2(atan(vPillar.y, vPillar.x) * length(vPillar.xy), vPillar.z);
vec2 pillarTile = vec2(${tile.map(n).join(', ')}), pillarX = dFdx(vPillar.xy), pillarY = dFdy(vPillar.xy), sideX = vec2(length(pillarX), dFdx(vPillar.z)), sideY = vec2(length(pillarY), dFdy(vPillar.z));
if (vPillarKind.z > 0.6) { sideX = pillarX; sideY = pillarY; }
vec3 pillarTone, pillarRelief;
readRock(0, (pillarAt + vPillarKind.x * 37.0) / pillarTile, sideX / pillarTile, sideY / pillarTile, pillarTone, pillarRelief);
float every = mix(${n(joint.every[0])}, ${n(joint.every[1])}, fract(vPillarKind.x * 7.7)), jointed = vPillarKind.z > 0.6 ? 1.0 : smoothstep(0.0, ${n(joint.thin)}, abs(fract((vPillar.z + pillarRelief.z * 0.35) / every + vPillarKind.x * 5.0) - 0.5));
float pillarLuma = dot(pillarTone, LUMA);
diffuseColor.rgb = mix(${v(dark)}, ${v(light)}, smoothstep(0.1, 0.42, pillarLuma)) * mix(0.62, 1.25, vPillarKind.x) * mix(${n(joint.dark)}, 1.0, jointed);`;

export function pillarMaterial(uniforms: EarthUniforms, rocks: RockPictures): THREE.MeshStandardMaterial {
  return litByVoyage(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0, fog: false }), uniforms, {
    key: 'earth-pillar',
    uniforms: { ...uniforms, ...rocks, uLamps: uniforms.uRockLamps },
    vertexPars: VERTEX_PARS,
    vertex: VERTEX,
    fragmentPars: `varying vec3 vPillar, vPillarKind;\n${COMMON_GLSL}\n${ROCK_GLSL}`,
    colour: COLOUR,
    rough: `roughnessFactor = mix(${n(rough[0])}, ${n(rough[1])}, pillarRelief.z);`,
    normal: `normal = normalize(surfaceFrame(-vViewPosition, normal, pillarAt) * vec3((pillarRelief.x * 2.0 - 1.0) * ${n(relief)}, (1.0 - pillarRelief.y * 2.0) * ${n(relief)}, 1.0));`,
    glow: `float pillarLow = ${n(LAKE)} - vPillar.z;
totalEmissiveRadiance += ember(max((1.0 - smoothstep(0.0, ${n(hot.reach)}, pillarLow)) * ${n(hot.heat)} * (1.0 - jointed * 0.75) * (0.6 + pillarLuma), (1.0 - smoothstep(0.0, ${n(hot.low)}, pillarLow)) * ${n(hot.lowHeat)} * (0.5 + pillarLuma))) * 2.0;`,
    last: `gl_FragColor.rgb *= mix(${n(shade.gap)}, 1.0, smoothstep(0.8, 1.0, vPillarKind.y + vPillarKind.z));\n${THROUGH_AIR}`,
  });
}

const PER_STEP = 240;

export function* buildPillars(tools: RealmTools, uniforms: EarthUniforms, rocks: RockPictures): Generator<void, THREE.Group> {
  const pillars = plantPillars(tools.light ? 0.55 : 1), material = pillarMaterial(uniforms, rocks), group = new THREE.Group(), { spans } = PILLARS;
  group.name = 'Basalt columns';
  yield;
  const basis = basisAt(tools.path, LAKE, 'down', freshBasis()), turn = new THREE.Matrix4(), spin = new THREE.Matrix4(), size = new THREE.Vector3(), at = new THREE.Vector3(), frame = new THREE.Matrix4().makeBasis(basis.left, basis.up, basis.forward);
  for (let span = 0; span < spans; span++) {
    const own = pillars.filter(({ x, y }) => Math.floor((Math.atan2(y, x) / (Math.PI * 2) + 0.5) * spans) % spans === span), mesh = new THREE.InstancedMesh(pillarGeometry(), material, own.length), kinds = new Float32Array(own.length * 3);
    for (const [i, { x, y, from, to, size: fat, turn: angle, tone }] of own.entries()) {
      besidePath(basis, x, y, from - LAKE, at);
      turn.copy(frame).multiply(spin.makeRotationZ(angle)).scale(size.set(fat, fat, to - from)).setPosition(at);
      mesh.setMatrixAt(i, turn);
      kinds.set([tone, from, 0], i * 3);
      if (i % PER_STEP === PER_STEP - 1) yield;
    }
    mesh.geometry.setAttribute('aPillar', new THREE.InstancedBufferAttribute(kinds, 3));
    mesh.name = `Basalt columns ${span}`;
    mesh.computeBoundingSphere();
    group.add(mesh);
    yield;
  }
  return group;
}
