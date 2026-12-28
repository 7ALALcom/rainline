import * as THREE from 'three';
import { lerp } from '../../../sim/math.ts';
import { gradientNoise } from '../mirage/field-noise.ts';
import { glslNumber as number } from '../mirage/glsl.ts';
import { between, seededRandom } from '../random.ts';
import { THREE_WAY_GLSL } from './sea-glsl.ts';
import type { Triple } from './sea-light.ts';
import { bentLine, drawBall, drawTube, freshPen, penGeometry } from './sea-pen.ts';
import { underWater, type Sea } from './sea-water.ts';

export type Species = 'brain' | 'branch' | 'plate' | 'tubes' | 'barrel' | 'fan' | 'feather' | 'grass';

export const GROWTH = {
  picture: 'voyage/sea/growth.webp', brain: 'voyage/sea/brain.webp', cups: 'voyage/sea/cups.webp',
  seed: 3301,
  tints: {
    brain: [[0.42, 0.29, 0.085], [0.27, 0.29, 0.12], [0.5, 0.25, 0.08], [0.34, 0.27, 0.15], [0.29, 0.33, 0.11]],
    branch: [[0.56, 0.32, 0.13], [0.29, 0.46, 0.26], [0.51, 0.25, 0.4], [0.68, 0.22, 0.13], [0.34, 0.3, 0.12]],
    plate: [[0.5, 0.25, 0.11], [0.22, 0.39, 0.23], [0.53, 0.38, 0.13], [0.54, 0.19, 0.16]],
    tubes: [[0.78, 0.42, 0.035], [0.72, 0.2, 0.025], [0.62, 0.5, 0.09], [0.5, 0.05, 0.028]],
    barrel: [[0.42, 0.14, 0.055], [0.5, 0.29, 0.09], [0.36, 0.1, 0.05]],
    fan: [[0.62, 0.055, 0.028], [0.86, 0.32, 0.035], [0.82, 0.58, 0.09], [0.5, 0.04, 0.03], [0.72, 0.16, 0.04]],
    feather: [[1, 1, 1], [1.2, 0.85, 0.6], [0.8, 1, 0.7]],
    grass: [[0.62, 0.6, 0.42], [0.82, 0.7, 0.42], [0.5, 0.56, 0.4]],
  } satisfies Record<Species, readonly Triple[]>,
  lump: 2,
  branches: { arms: 11, long: [0.52, 0.92], twigs: 0.55, sides: 3, thick: [0.075, 0.066, 0.05, 0.016] },
  tubes: { count: 5, tall: [0.55, 1.25], wide: 0.13, sides: 6, swells: [0.66, 0.98, 1.16, 1.1] },
  plate: { rings: 3, around: 18 },
  barrel: { sides: 14, swells: [0.27, 0.42, 0.5, 0.49, 0.43, 0.35] },
  cards: { fan: { planes: 1, steps: 3, bow: 0.16, cells: [0, 4] }, feather: { planes: 2, steps: 2, bow: 0.1, cells: [6, 2] }, grass: { planes: 3, steps: 1, bow: 0.12, cells: [4, 2] } },
  cut: [0.36, 0.16],
  sway: { fan: 0.045, feather: 0.12, grass: 0.2, pace: 1.15 },
  through: 0.75,
} as const;

export const SPECIES: readonly Species[] = ['brain', 'branch', 'plate', 'tubes', 'barrel', 'fan', 'feather', 'grass'];
export const CARDS = ['fan', 'feather', 'grass'] as const;
export type Card = (typeof CARDS)[number];
export const isCard = (kind: Species): kind is Card => CARDS.some((card) => card === kind);

function brainShape(): THREE.BufferGeometry {
  const pen = freshPen(), noise = gradientNoise(GROWTH.seed);
  drawBall(pen, GROWTH.lump, ({ x, y, z }) => 1 + 0.16 * noise(x * 1.7 + 2 + y, z * 1.7 - y) + 0.06 * noise(x * 4.1, z * 4.1 + y * 3), ({ y }) => y, new THREE.Matrix4().makeScale(0.62, 0.5, 0.62).setPosition(0, 0.1, 0));
  return penGeometry(pen);
}

function branchShape(): THREE.BufferGeometry {
  const { arms, long, twigs, sides, thick } = GROWTH.branches, pen = freshPen(), random = seededRandom(GROWTH.seed + 1), way = new THREE.Vector3();
  for (let i = 0; i < arms; i++) {
    const turn = i * 2.4 + random() * 0.7, out = lerp(0.12, 1.2, ((i + 0.5) / arms) ** 0.75);
    way.set(Math.cos(turn) * Math.sin(out), Math.cos(out) + 0.1, Math.sin(turn) * Math.sin(out)).normalize();
    const line = bentLine(way.clone().setY(0).multiplyScalar(0.12), way, between(random, long[0], long[1]), 3, 0.42, random, 0.1);
    drawTube(pen, { points: line, radii: thick, sides, capped: false });
    for (const k of [1, 2]) {
      const from = line[k];
      if (!from || random() > twigs) continue;
      way.set(Math.cos(turn + (random() - 0.5) * 3), 0.9, Math.sin(turn + (random() - 0.5) * 3)).normalize();
      drawTube(pen, { points: bentLine(from, way, between(random, 0.2, 0.36), 2, 0.4, random, 0.1), radii: [0.046, 0.036, 0.012], sides, tips: [0.5, 1], capped: false });
    }
  }
  return penGeometry(pen);
}

function tubesShape(): THREE.BufferGeometry {
  const { count, tall, wide, sides, swells } = GROWTH.tubes, pen = freshPen(), random = seededRandom(GROWTH.seed + 2);
  for (let i = 0; i < count; i++) {
    const turn = i * 2.4, out = i === 0 ? 0.03 : between(random, 0.16, 0.3), high = between(random, tall[0], tall[1]) * (i === 0 ? 1 : 0.8), from = new THREE.Vector3(Math.cos(turn) * out, -0.06, Math.sin(turn) * out), size = between(random, 0.8, 1.2) * wide;
    drawTube(pen, { points: bentLine(from, new THREE.Vector3(Math.cos(turn) * out * 1.3, 1, Math.sin(turn) * out * 1.3), high, swells.length - 1, 0.12, random), radii: swells.map((share) => share * size), sides, capped: false, dents: (at, step) => 1 + 0.07 * Math.sin(at * 3 + i + step) });
  }
  return penGeometry(pen);
}

function barrelShape(): THREE.BufferGeometry {
  const pen = freshPen(), random = seededRandom(GROWTH.seed + 3), { sides, swells } = GROWTH.barrel;
  drawTube(pen, { points: bentLine(new THREE.Vector3(0, -0.08, 0), new THREE.Vector3(0.06, 1, 0.03), 1.1, swells.length - 1, 0.05, random), radii: swells, sides, capped: false, dents: (at, step) => 1 + 0.075 * Math.cos(at * 9) * Math.min(1, step / 2) + 0.05 * Math.sin(at * 2 + step * 0.7) });
  return penGeometry(pen);
}

function plateShape(): THREE.BufferGeometry {
  const { rings, around } = GROWTH.plate, pen = freshPen(), noise = gradientNoise(GROWTH.seed + 4);
  drawTube(pen, { points: [new THREE.Vector3(0, -0.12, 0), new THREE.Vector3(0.02, 0.16, 0), new THREE.Vector3(0, 0.34, 0)], radii: [0.2, 0.13, 0.26], sides: 7, capped: false, tips: [0, 0.1] });
  const centre = pen.places.length / 3, first = centre + 1;
  pen.places.push(0, 0.3, 0);
  pen.tips.push(0);
  for (let ring = 1; ring <= rings; ring++) for (let i = 0; i < around; i++) {
    const turn = i / around * Math.PI * 2, share = ring / rings, edge = 1 + 0.24 * noise(Math.cos(turn) * 1.3 + 4, Math.sin(turn) * 1.3) + 0.08 * Math.sin(turn * 7), reach = share * edge;
    const curl = 0.14 + 0.09 * Math.sin(3 * turn + share) + 0.045 * Math.cos(5 * turn);
    pen.places.push(Math.cos(turn) * reach, 0.3 + curl * share * share + 0.05 * noise(Math.cos(turn) * reach * 3, Math.sin(turn) * reach * 3 + 7), Math.sin(turn) * reach);
    pen.tips.push(share);
    if (ring === 1) pen.index.push(centre, first + (i + 1) % around, first + i);
    if (ring === rings) continue;
    const a = first + (ring - 1) * around + i, b = first + (ring - 1) * around + (i + 1) % around;
    pen.index.push(a, b, a + around, b, b + around, a + around);
  }
  return penGeometry(pen);
}

export function cardShape(kind: Card): THREE.BufferGeometry {
  const { planes, steps, bow } = GROWTH.cards[kind], places: number[] = [], sheet: number[] = [], index: number[] = [], normals: number[] = [];
  for (let plane = 0; plane < planes; plane++) {
    const turn = plane / planes * Math.PI, c = Math.cos(turn), s = Math.sin(turn), first = places.length / 3;
    for (let row = 0; row <= steps; row++) for (let column = 0; column <= 2; column++) {
      const x = column / 2 - 0.5, y = row / steps, out = bow * (4 * x * x - 0.4 + y * y * (plane % 2 === 0 ? 1 : -1) * 0.8);
      places.push(x * c - out * s, y, x * s + out * c);
      normals.push(-s * 0.8 + x * c * 0.6, 0.35, c * 0.8 + x * s * 0.6);
      sheet.push(column / 2, 1 - y);
      if (row === steps || column === 2) continue;
      const a = first + row * 3 + column;
      index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(places), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(sheet), 2));
  geometry.setIndex(index);
  return geometry;
}

const SHAPES: Record<Exclude<Species, Card>, () => THREE.BufferGeometry> = { brain: brainShape, branch: branchShape, plate: plateShape, tubes: tubesShape, barrel: barrelShape };

export const shapeFor = (kind: Species): THREE.BufferGeometry => (isCard(kind) ? cardShape(kind) : SHAPES[kind]());

const SOLID_PARS = `varying float vTip;
uniform sampler2D tCups, tBrain;
${THREE_WAY_GLSL}
vec3 lifeFacing, lifeBump = vec3(0.0);
float lifeRough = 0.85;`;
const FACE = `
  lifeFacing = facingWorld(normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0));
  vec3 share = threeShares(lifeFacing, 4.0), spots = mottled(vVoyage / 1.9), wide = mottled(vVoyage.zyx / 7.3);
  float skyward = smoothstep(-0.29, 0.75, lifeFacing.y);
  vec3 dye = mix(vec3(0.71, 0.53, 0.68), vec3(1.31, 1.27, 1.05), smoothstep(0.29, 0.71, spots.r));
  diffuseColor.rgb *= dye * mix(0.72, 1.24, wide.g) * mix(0.78, 1.18, skyward);
  lifeRough = mix(0.51, 0.89, 0.64 * spots.b + 0.36 * wide.r);`;

const SOLID: Record<Exclude<Species, Card>, string> = {
  brain: `vec4 maze = threeWay(tBrain, vVoyage / 0.92, share);
  lifeBump = threeBump(tBrain, vVoyage / 0.92, share, 1.0);
  diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.36, 0.42, 0.36), diffuseColor.rgb * 1.3, smoothstep(0.15, 0.75, maze.b)) * (0.55 + 0.45 * smoothstep(-0.7, 0.4, vTip));`,
  branch: `float polyps = threeWay(tCups, vVoyage / 0.5, share).b;
  lifeBump = threeBump(tCups, vVoyage / 0.5, share, 0.7);
  float tip = smoothstep(0.48, 0.97, vTip + 0.216 * (spots.b - 0.52) + 0.168 * (polyps - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.45 + 0.75 * polyps) * (0.35 + 0.65 * smoothstep(0.0, 0.45, vTip)), diffuseColor.rgb * 0.35 + vec3(0.52, 0.47, 0.36), tip * 0.85);
  lifeRough -= 0.13 * tip;`,
  plate: `float polyps = threeWay(tCups, vVoyage / 0.62, share).b, rings = 0.86 + 0.14 * sin(vTip * 34.0 + spots.g * 7.0);
  lifeBump = threeBump(tCups, vVoyage / 0.62, share, 0.8);
  float rim = smoothstep(0.83, 1.0, vTip + 0.083 * (spots.b - 0.5));
  diffuseColor.rgb = mix(diffuseColor.rgb * (0.54 + 0.85 * polyps) * rings, vec3(0.65, 0.56, 0.42), rim * 0.7) * mix(0.53, 1.0, skyward);
  lifeRough -= 0.08 * rim;`,
  tubes: `float pores = threeWay(tCups, vVoyage / 0.33, share).b;
  lifeBump = threeBump(tCups, vVoyage / 0.33, share, 0.55);
  diffuseColor.rgb *= (0.6 + 0.5 * pores) * mix(0.7, 1.1, smoothstep(0.0, 0.6, vTip)) * (gl_FrontFacing ? 1.0 : 0.16);`,
  barrel: `float pores = threeWay(tCups, vVoyage / 0.6, share).b;
  lifeBump = threeBump(tCups, vVoyage / 0.6, share, 1.0);
  diffuseColor.rgb *= (0.45 + 0.7 * pores) * mix(0.6, 1.1, smoothstep(0.0, 0.5, vTip)) * (gl_FrontFacing ? 1.0 : 0.12);`,
};

const CARD_PARS = 'varying vec2 vCard; varying float vRise;\nuniform sampler2D tGrowth;\nfloat lifeRough = 0.8;';
const cardVertex = (kind: Card): string => `
  float cell = aCell, sways = uVoyageTime * ${number(GROWTH.sway.pace)} + dot(instanceMatrix[3].xz, vec2(0.21, 0.17));
  transformed.xz += vec2(sin(sways + position.y), 0.6 * cos(sways * 0.83)) * position.y * position.y * ${number(GROWTH.sway[kind])};
  vCard = (vec2(mod(cell, 4.0), floor(cell * 0.25 + 0.01)) + mix(vec2(0.004), vec2(0.996), uv)) * vec2(0.25, 0.5);
  vRise = position.y;`;
const cardColour = (kind: Card): string => `
  vec4 leaf = texture2D(tGrowth, vCard);
  vec2 texels = fwidth(vCard) * vec2(2048.0, 1024.0);
  float finer = clamp(log2(max(max(texels.x, texels.y), 1.0)), 0.0, 5.0);
  if (leaf.a < ${number(GROWTH.cut[0])} / (1.0 + finer * ${number(GROWTH.cut[1])})) discard;
  diffuseColor.rgb *= leaf.rgb * ${kind === 'fan' ? '1.0' : 'mix(0.62, 1.0, smoothstep(0.0, 0.6, vRise))'};`;
const CARD_LAST = `
  gl_FragColor.rgb += diffuseColor.rgb * directLight.color * (${number(GROWTH.through)} * RECIPROCAL_PI * max(0.0, -dot(normal, directLight.direction)));`;

export interface GrowthPictures {
  readonly growth: THREE.Texture;
  readonly brain: THREE.Texture;
  readonly cups: THREE.Texture;
}

export function growthFinish(sea: Sea, kind: Species, { growth, brain, cups }: GrowthPictures): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  if (isCard(kind)) return underWater(material, sea, { key: `growth-${kind}`, uniforms: { tGrowth: { value: growth } }, vertexPars: 'attribute float aCell; varying vec2 vCard; varying float vRise;', vertex: cardVertex(kind), fragmentPars: CARD_PARS, colour: cardColour(kind), rough: 'roughnessFactor = lifeRough;', last: CARD_LAST });
  return underWater(material, sea, { key: `growth-${kind}`, uniforms: { tCups: { value: cups }, tBrain: { value: brain } }, vertexPars: 'attribute float aTip; varying float vTip;', vertex: 'vTip = aTip;', fragmentPars: SOLID_PARS, colour: `${FACE}\n  ${SOLID[kind]}`, normal: 'normal = facingView(lifeFacing + lifeBump);', rough: 'roughnessFactor = lifeRough;' });
}

export const tintOf = (kind: Species, pick: number): Triple => GROWTH.tints[kind][Math.floor(pick * GROWTH.tints[kind].length)] ?? [0.4, 0.3, 0.1];

export function cellOf(kind: Card, pick: number): number {
  const [first, count] = GROWTH.cards[kind].cells;
  return first + Math.min(count - 1, Math.floor(pick * count));
}
